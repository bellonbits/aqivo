use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use aqivo_core::{
    auth::{mint_product_token, require_permission, verify_product_token, ProductClaims, ProductRole},
    circuit_breaker::CircuitBreaker,
    error::AppError,
    outbox::OutboxAndIdempotencyStore,
    rate_limit::RateLimiter,
    repository::{InMemoryTenantRepository, TenantEntity, TenantRepository},
};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use uuid::Uuid;

const PRODUCT_AUD: &str = "store";

#[derive(Clone, Serialize, Deserialize)]
pub struct StoreProduct {
    pub id: Uuid,
    pub org_id: Uuid,
    pub name: String,
    pub price: Decimal,
    pub stock_qty: i32,
}

impl TenantEntity for StoreProduct {
    fn id(&self) -> Uuid { self.id }
    fn org_id(&self) -> Uuid { self.org_id }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct StoreOrder {
    pub id: Uuid,
    pub org_id: Uuid,
    pub customer_name: String,
    pub total: Decimal,
    pub currency: String,
    pub status: String,
}

impl TenantEntity for StoreOrder {
    fn id(&self) -> Uuid { self.id }
    fn org_id(&self) -> Uuid { self.org_id }
}

#[derive(Clone)]
pub struct StoreState {
    pub jwt_secret: Vec<u8>,
    pub products: InMemoryTenantRepository<StoreProduct>,
    pub orders: InMemoryTenantRepository<StoreOrder>,
    pub outbox: OutboxAndIdempotencyStore,
    pub payment_breaker: CircuitBreaker,
    pub rate_limiter: RateLimiter,
}

impl Default for StoreState {
    fn default() -> Self {
        Self {
            jwt_secret: std::env::var("STORE_JWT_SECRET")
                .unwrap_or_else(|_| "store-dev-secret-change-in-prod".into())
                .into_bytes(),
            products: InMemoryTenantRepository::default(),
            orders: InMemoryTenantRepository::default(),
            outbox: OutboxAndIdempotencyStore::default(),
            payment_breaker: CircuitBreaker::new("store_payment_gateway", 3, Duration::from_secs(30)),
            rate_limiter: RateLimiter::new(150, 15.0),
        }
    }
}

fn extract_claims(headers: &HeaderMap, secret: &[u8]) -> Result<ProductClaims, AppError> {
    let raw = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .ok_or_else(|| AppError::Unauthorized("Missing Bearer token".into()))?;
    verify_product_token(raw, PRODUCT_AUD, secret)
}

#[derive(Deserialize)]
struct SessionReq {
    user_id: Uuid,
    org_id: Uuid,
    role: ProductRole,
}

#[derive(Serialize)]
struct SessionRes {
    access_token: String,
    product: &'static str,
    session_id: Uuid,
}

async fn issue_session(State(st): State<StoreState>, Json(req): Json<SessionReq>) -> Result<Json<SessionRes>, AppError> {
    let session_id = Uuid::new_v4();
    let token = mint_product_token(req.user_id, req.org_id, session_id, PRODUCT_AUD, req.role, &st.jwt_secret, 30)?;
    Ok(Json(SessionRes {
        access_token: token,
        product: PRODUCT_AUD,
        session_id,
    }))
}

#[derive(Deserialize)]
struct CreateProductReq {
    name: String,
    price: Decimal,
    stock_qty: i32,
}

async fn create_product(
    State(st): State<StoreState>,
    headers: HeaderMap,
    Json(req): Json<CreateProductReq>,
) -> Result<Json<StoreProduct>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "finance:write")?;
    if req.price < Decimal::ZERO {
        return Err(AppError::BadRequest("Price must be non-negative".into()));
    }
    let prod = StoreProduct {
        id: Uuid::new_v4(),
        org_id: claims.org_id,
        name: req.name,
        price: req.price,
        stock_qty: req.stock_qty,
    };
    Ok(Json(st.products.insert(prod).await?))
}

async fn list_products(State(st): State<StoreState>, headers: HeaderMap) -> Result<Json<Vec<StoreProduct>>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "finance:read")?;
    Ok(Json(st.products.list(claims.org_id).await?))
}

#[derive(Deserialize)]
struct CheckoutReq {
    customer_name: String,
    total: Decimal,
    currency: String,
}

async fn checkout_order(
    State(st): State<StoreState>,
    headers: HeaderMap,
    Json(req): Json<CheckoutReq>,
) -> Result<Json<StoreOrder>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "finance:write")?;
    st.rate_limiter.check(&claims.org_id.to_string()).await?;

    if let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
        if let Some(cached) = st.outbox.get_idempotent(claims.org_id, key).await {
            if let Ok(ord) = serde_json::from_value::<StoreOrder>(cached) {
                return Ok(Json(ord));
            }
        }
    }

    let _auth_ref = st
        .payment_breaker
        .call(|| async { Ok::<String, AppError>("AUTHORIZED".into()) })
        .await?;

    let order = StoreOrder {
        id: Uuid::new_v4(),
        org_id: claims.org_id,
        customer_name: req.customer_name,
        total: req.total,
        currency: req.currency.to_uppercase(),
        status: "CONFIRMED".into(),
    };
    let saved = st.orders.insert(order).await?;
    st.outbox
        .enqueue_event(
            claims.org_id,
            "ORDER_PLACED",
            serde_json::json!({ "order_id": saved.id, "total": saved.total }),
        )
        .await;

    if let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
        st.outbox
            .save_idempotent(claims.org_id, key.to_string(), serde_json::to_value(&saved).unwrap_or_default())
            .await;
    }
    Ok(Json(saved))
}

async fn list_orders(State(st): State<StoreState>, headers: HeaderMap) -> Result<Json<Vec<StoreOrder>>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "finance:read")?;
    Ok(Json(st.orders.list(claims.org_id).await?))
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "healthy", "service": "store-api", "product_aud": PRODUCT_AUD }))
}

pub fn router(state: StoreState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/api/v1/store/auth/session", post(issue_session))
        .route("/api/v1/store/products", get(list_products).post(create_product))
        .route("/api/v1/store/orders", get(list_orders).post(checkout_order))
        .with_state(state)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt().json().init();
    let app = router(StoreState::default());
    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8001".into());
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind store-api");
    tracing::info!(%addr, "store-api listening");
    axum::serve(listener, app).await.expect("serve store-api");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_store_independent_session_catalog_and_idempotent_checkout() {
        let st = StoreState::default();
        let org_a = Uuid::new_v4();
        let org_b = Uuid::new_v4();

        let store_token = mint_product_token(Uuid::new_v4(), org_a, Uuid::new_v4(), "store", ProductRole::Owner, &st.jwt_secret, 15).unwrap();
        let flowpilot_token = mint_product_token(Uuid::new_v4(), org_a, Uuid::new_v4(), "flowpilot", ProductRole::Owner, &st.jwt_secret, 15).unwrap();

        let mut fp_headers = HeaderMap::new();
        fp_headers.insert("authorization", format!("Bearer {}", flowpilot_token).parse().unwrap());
        assert!(matches!(list_products(State(st.clone()), fp_headers).await, Err(AppError::Unauthorized(_))));

        let mut headers = HeaderMap::new();
        headers.insert("authorization", format!("Bearer {}", store_token).parse().unwrap());
        headers.insert("idempotency-key", "chk-001".parse().unwrap());

        let prod = create_product(
            State(st.clone()),
            headers.clone(),
            Json(CreateProductReq { name: "Espresso Beans".into(), price: Decimal::new(1500, 2), stock_qty: 20 }),
        )
        .await
        .unwrap()
        .0;
        assert_eq!(prod.name, "Espresso Beans");

        // Tenant isolation
        let org_b_token = mint_product_token(Uuid::new_v4(), org_b, Uuid::new_v4(), "store", ProductRole::Owner, &st.jwt_secret, 15).unwrap();
        let mut b_headers = HeaderMap::new();
        b_headers.insert("authorization", format!("Bearer {}", org_b_token).parse().unwrap());
        assert_eq!(list_products(State(st.clone()), b_headers).await.unwrap().0.len(), 0);

        // Idempotent checkout
        let o1 = checkout_order(
            State(st.clone()),
            headers.clone(),
            Json(CheckoutReq { customer_name: "Alice".into(), total: Decimal::new(1500, 2), currency: "KES".into() }),
        )
        .await
        .unwrap()
        .0;
        let o2 = checkout_order(
            State(st.clone()),
            headers,
            Json(CheckoutReq { customer_name: "Alice".into(), total: Decimal::new(1500, 2), currency: "KES".into() }),
        )
        .await
        .unwrap()
        .0;
        assert_eq!(o1.id, o2.id);
        assert_eq!(st.outbox.list_events(org_a).await.len(), 1);
    }
}
