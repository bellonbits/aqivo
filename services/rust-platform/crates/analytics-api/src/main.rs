use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use aqivo_core::{
    auth::{mint_product_token, require_permission, verify_product_token, ProductClaims, ProductRole},
    error::AppError,
    repository::{InMemoryTenantRepository, TenantEntity, TenantRepository},
};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const PRODUCT_AUD: &str = "analytics";

#[derive(Clone, Serialize, Deserialize)]
pub struct LedgerEntry {
    pub id: Uuid,
    pub org_id: Uuid,
    pub description: String,
    pub revenue: Decimal,
    pub expense: Decimal,
}

impl TenantEntity for LedgerEntry {
    fn id(&self) -> Uuid { self.id }
    fn org_id(&self) -> Uuid { self.org_id }
}

#[derive(Clone)]
pub struct AnalyticsState {
    pub jwt_secret: Vec<u8>,
    pub ledger: InMemoryTenantRepository<LedgerEntry>,
}

impl Default for AnalyticsState {
    fn default() -> Self {
        Self {
            jwt_secret: std::env::var("ANALYTICS_JWT_SECRET")
                .unwrap_or_else(|_| "analytics-dev-secret-change-in-prod".into())
                .into_bytes(),
            ledger: InMemoryTenantRepository::default(),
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
}

async fn issue_session(State(st): State<AnalyticsState>, Json(req): Json<SessionReq>) -> Result<Json<SessionRes>, AppError> {
    let token = mint_product_token(req.user_id, req.org_id, Uuid::new_v4(), PRODUCT_AUD, req.role, &st.jwt_secret, 30)?;
    Ok(Json(SessionRes {
        access_token: token,
        product: PRODUCT_AUD,
    }))
}

#[derive(Deserialize)]
struct PostEntryReq {
    description: String,
    revenue: Decimal,
    expense: Decimal,
}

async fn post_entry(
    State(st): State<AnalyticsState>,
    headers: HeaderMap,
    Json(req): Json<PostEntryReq>,
) -> Result<Json<LedgerEntry>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "finance:write")?;
    if req.revenue < Decimal::ZERO || req.expense < Decimal::ZERO {
        return Err(AppError::BadRequest("Amounts must be non-negative".into()));
    }
    let entry = LedgerEntry {
        id: Uuid::new_v4(),
        org_id: claims.org_id,
        description: req.description,
        revenue: req.revenue,
        expense: req.expense,
    };
    Ok(Json(st.ledger.insert(entry).await?))
}

#[derive(Serialize)]
struct StatementsRes {
    total_revenue: Decimal,
    total_expenses: Decimal,
    net_profit: Decimal,
}

async fn get_statements(
    State(st): State<AnalyticsState>,
    headers: HeaderMap,
) -> Result<Json<StatementsRes>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "finance:read")?;
    let rows = st.ledger.list(claims.org_id).await?;
    let total_revenue: Decimal = rows.iter().map(|r| r.revenue).sum();
    let total_expenses: Decimal = rows.iter().map(|r| r.expense).sum();
    Ok(Json(StatementsRes {
        total_revenue,
        total_expenses,
        net_profit: total_revenue - total_expenses,
    }))
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "healthy", "service": "analytics-api", "product_aud": PRODUCT_AUD }))
}

pub fn router(state: AnalyticsState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/api/v1/analytics/auth/session", post(issue_session))
        .route("/api/v1/analytics/ledger", post(post_entry))
        .route("/api/v1/analytics/statements", get(get_statements))
        .with_state(state)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt().json().init();
    let app = router(AnalyticsState::default());
    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8002".into());
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind analytics-api");
    tracing::info!(%addr, "analytics-api listening");
    axum::serve(listener, app).await.expect("serve analytics-api");
}
