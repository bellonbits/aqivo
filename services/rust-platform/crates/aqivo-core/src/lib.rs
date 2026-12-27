pub mod auth;
pub mod circuit_breaker;
pub mod error;
pub mod outbox;
pub mod rate_limit;
pub mod repository;

#[cfg(test)]
mod tests {
    use super::auth::{hash_password, mint_product_token, require_permission, verify_password, verify_product_token, ProductRole};
    use super::circuit_breaker::{CircuitBreaker, CircuitState};
    use super::error::AppError;
    use super::rate_limit::RateLimiter;
    use super::repository::{InMemoryTenantRepository, TenantEntity, TenantRepository};
    use std::time::Duration;
    use uuid::Uuid;

    #[derive(Clone)]
    struct DummyRecord {
        id: Uuid,
        org_id: Uuid,
    }
    impl TenantEntity for DummyRecord {
        fn id(&self) -> Uuid { self.id }
        fn org_id(&self) -> Uuid { self.org_id }
    }

    #[tokio::test]
    async fn test_product_scoped_auth_and_rbac() {
        let hash = hash_password("StrongPass!123").unwrap();
        assert!(verify_password("StrongPass!123", &hash));
        assert!(!verify_password("Wrong", &hash));

        let secret = b"flowpilot-super-secret-signing-key";
        let token = mint_product_token(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            "flowpilot",
            ProductRole::Agent,
            secret,
            15,
        )
        .unwrap();

        // Valid for flowpilot
        let claims = verify_product_token(&token, "flowpilot", secret).unwrap();
        assert!(require_permission(&claims, "case:approve").is_ok());
        // Agent cannot approve supplier invoices
        assert!(matches!(require_permission(&claims, "invoice:approve"), Err(AppError::Forbidden(_))));
        // Cross-product replay rejected!
        assert!(matches!(verify_product_token(&token, "analytics", secret), Err(AppError::Unauthorized(_))));
    }

    #[tokio::test]
    async fn test_circuit_breaker_opens_and_recovers() {
        let cb = CircuitBreaker::new("openai", 2, Duration::from_millis(50));
        assert_eq!(cb.state().await, CircuitState::Closed);

        let _: Result<(), _> = cb.call(|| async { Err::<(), &str>("timeout") }).await;
        let _: Result<(), _> = cb.call(|| async { Err::<(), &str>("timeout") }).await;
        assert_eq!(cb.state().await, CircuitState::Open);

        // Fails fast while Open
        let fast_fail = cb.call(|| async { Ok::<i32, &str>(42) }).await;
        assert!(matches!(fast_fail, Err(AppError::CircuitOpen(_))));

        // Transitions to HalfOpen after recovery timeout and closes on success
        tokio::time::sleep(Duration::from_millis(60)).await;
        let ok = cb.call(|| async { Ok::<i32, &str>(42) }).await.unwrap();
        assert_eq!(ok, 42);
        assert_eq!(cb.state().await, CircuitState::Closed);
    }

    #[tokio::test]
    async fn test_repository_tenant_isolation_and_rate_limiter() {
        let repo = InMemoryTenantRepository::default();
        let org_a = Uuid::new_v4();
        let org_b = Uuid::new_v4();
        let rec = DummyRecord { id: Uuid::new_v4(), org_id: org_a };
        repo.insert(rec.clone()).await.unwrap();

        assert!(repo.get(org_a, rec.id).await.unwrap().is_some());
        assert!(repo.get(org_b, rec.id).await.unwrap().is_none());
        assert_eq!(repo.list(org_b).await.unwrap().len(), 0);

        let rl = RateLimiter::new(2, 0.1);
        assert!(rl.check("tenant-1").await.is_ok());
        assert!(rl.check("tenant-1").await.is_ok());
        assert!(matches!(rl.check("tenant-1").await, Err(AppError::RateLimited)));
    }
}
