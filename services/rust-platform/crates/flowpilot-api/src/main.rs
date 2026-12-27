use axum::{
    extract::{Path, State},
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

const PRODUCT_AUD: &str = "flowpilot";

#[derive(Clone, Serialize, Deserialize)]
pub struct FlowPilotCase {
    pub id: Uuid,
    pub org_id: Uuid,
    pub subject: String,
    pub category: String,
    pub status: String,
    pub refund_amount: Decimal,
}

impl TenantEntity for FlowPilotCase {
    fn id(&self) -> Uuid { self.id }
    fn org_id(&self) -> Uuid { self.org_id }
}

#[derive(Clone)]
pub struct AppState {
    pub jwt_secret: Vec<u8>,
    pub cases: InMemoryTenantRepository<FlowPilotCase>,
    pub outbox: OutboxAndIdempotencyStore,
    pub ai_breaker: CircuitBreaker,
    pub rate_limiter: RateLimiter,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            jwt_secret: std::env::var("FLOWPILOT_JWT_SECRET")
                .unwrap_or_else(|_| "flowpilot-dev-secret-change-in-prod".into())
                .into_bytes(),
            cases: InMemoryTenantRepository::default(),
            outbox: OutboxAndIdempotencyStore::default(),
            ai_breaker: CircuitBreaker::new("flowpilot_llm", 3, Duration::from_secs(30)),
            rate_limiter: RateLimiter::new(120, 10.0),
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

async fn issue_session(State(st): State<AppState>, Json(req): Json<SessionReq>) -> Result<Json<SessionRes>, AppError> {
    let session_id = Uuid::new_v4();
    let token = mint_product_token(req.user_id, req.org_id, session_id, PRODUCT_AUD, req.role, &st.jwt_secret, 30)?;
    Ok(Json(SessionRes {
        access_token: token,
        product: PRODUCT_AUD,
        session_id,
    }))
}

#[derive(Deserialize)]
struct CreateCaseReq {
    subject: String,
    refund_amount: Decimal,
}

async fn create_case(
    State(st): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateCaseReq>,
) -> Result<Json<FlowPilotCase>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "case:write")?;
    st.rate_limiter.check(&claims.org_id.to_string()).await?;

    if let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
        if let Some(cached) = st.outbox.get_idempotent(claims.org_id, key).await {
            if let Ok(case) = serde_json::from_value::<FlowPilotCase>(cached) {
                return Ok(Json(case));
            }
        }
    }

    let category = st
        .ai_breaker
        .call(|| async {
            let low = req.subject.to_lowercase();
            let cat = if low.contains("refund") { "REFUND_REQUEST" } else { "DAMAGED_PRODUCT" };
            Ok::<String, AppError>(cat.to_string())
        })
        .await?;

    let case = FlowPilotCase {
        id: Uuid::new_v4(),
        org_id: claims.org_id,
        subject: req.subject,
        category,
        status: "AWAITING_APPROVAL".into(),
        refund_amount: req.refund_amount,
    };
    let saved = st.cases.insert(case).await?;
    if let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
        st.outbox
            .save_idempotent(claims.org_id, key.to_string(), serde_json::to_value(&saved).unwrap_or_default())
            .await;
    }
    Ok(Json(saved))
}

async fn list_cases(State(st): State<AppState>, headers: HeaderMap) -> Result<Json<Vec<FlowPilotCase>>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "case:read")?;
    Ok(Json(st.cases.list(claims.org_id).await?))
}

async fn approve_case(
    State(st): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<FlowPilotCase>, AppError> {
    let claims = extract_claims(&headers, &st.jwt_secret)?;
    require_permission(&claims, "case:approve")?;

    let mut case = st
        .cases
        .get(claims.org_id, id)
        .await?
        .ok_or_else(|| AppError::NotFound("Case not found".into()))?;
    if case.status == "RESOLVED" {
        return Err(AppError::Conflict("Case already resolved".into()));
    }
    case.status = "RESOLVED".into();
    let updated = st.cases.update(case).await?;
    st.outbox
        .enqueue_event(
            claims.org_id,
            "EMAIL_SEND",
            serde_json::json!({ "case_id": updated.id, "approved_by": claims.sub }),
        )
        .await;
    Ok(Json(updated))
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "healthy", "service": "flowpilot-api", "product_aud": PRODUCT_AUD }))
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/api/v1/flowpilot/auth/session", post(issue_session))
        .route("/api/v1/flowpilot/cases", get(list_cases).post(create_case))
        .route("/api/v1/flowpilot/cases/:id/approve", post(approve_case))
        .with_state(state)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt().json().init();
    let app = router(AppState::default());
    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8003".into());
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind flowpilot-api");
    tracing::info!(%addr, "flowpilot-api listening");
    axum::serve(listener, app).await.expect("serve flowpilot-api");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_flowpilot_independent_session_and_approval() {
        let st = AppState::default();
        let org_id = Uuid::new_v4();
        let user_id = Uuid::new_v4();
        let token = mint_product_token(user_id, org_id, Uuid::new_v4(), PRODUCT_AUD, ProductRole::Agent, &st.jwt_secret, 15).unwrap();

        let mut headers = HeaderMap::new();
        headers.insert("authorization", format!("Bearer {}", token).parse().unwrap());
        headers.insert("idempotency-key", "req-001".parse().unwrap());

        let created = create_case(
            State(st.clone()),
            headers.clone(),
            Json(CreateCaseReq {
                subject: "Refund request ORD-1".into(),
                refund_amount: Decimal::new(4500, 2),
            }),
        )
        .await
        .unwrap()
        .0;
        assert_eq!(created.category, "REFUND_REQUEST");
        assert_eq!(created.status, "AWAITING_APPROVAL");

        // Idempotent replay returns same case ID
        let replayed = create_case(
            State(st.clone()),
            headers.clone(),
            Json(CreateCaseReq {
                subject: "Refund request ORD-1".into(),
                refund_amount: Decimal::new(4500, 2),
            }),
        )
        .await
        .unwrap()
        .0;
        assert_eq!(replayed.id, created.id);

        // Approve enqueues EMAIL_SEND outbox event
        let approved = approve_case(State(st.clone()), headers, Path(created.id)).await.unwrap().0;
        assert_eq!(approved.status, "RESOLVED");
        assert_eq!(st.outbox.list_events(org_id).await.len(), 1);
    }
}
