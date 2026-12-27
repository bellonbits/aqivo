use async_trait::async_trait;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::error::AppError;

pub trait TenantEntity: Clone + Send + Sync + 'static {
    fn id(&self) -> Uuid;
    fn org_id(&self) -> Uuid;
}

/// Principle: Repository Pattern — all data access is abstracted behind tenant-scoped Repositories.
#[async_trait]
pub trait TenantRepository<T: TenantEntity>: Send + Sync {
    async fn insert(&self, entity: T) -> Result<T, AppError>;
    async fn get(&self, org_id: Uuid, id: Uuid) -> Result<Option<T>, AppError>;
    async fn list(&self, org_id: Uuid) -> Result<Vec<T>, AppError>;
    async fn update(&self, entity: T) -> Result<T, AppError>;
}

/// Default thread-safe repository implementation (drop-in swappable with `PgRepository` / `sqlx`).
#[derive(Clone)]
pub struct InMemoryTenantRepository<T: TenantEntity> {
    store: Arc<RwLock<HashMap<Uuid, T>>>,
}

impl<T: TenantEntity> Default for InMemoryTenantRepository<T> {
    fn default() -> Self {
        Self {
            store: Arc::new(RwLock::new(HashMap::new())),
        }
    }
}

#[async_trait]
impl<T: TenantEntity> TenantRepository<T> for InMemoryTenantRepository<T> {
    async fn insert(&self, entity: T) -> Result<T, AppError> {
        let mut guard = self.store.write().await;
        guard.insert(entity.id(), entity.clone());
        Ok(entity)
    }

    async fn get(&self, org_id: Uuid, id: Uuid) -> Result<Option<T>, AppError> {
        let guard = self.store.read().await;
        Ok(guard.get(&id).filter(|e| e.org_id() == org_id).cloned())
    }

    async fn list(&self, org_id: Uuid) -> Result<Vec<T>, AppError> {
        let guard = self.store.read().await;
        Ok(guard.values().filter(|e| e.org_id() == org_id).cloned().collect())
    }

    async fn update(&self, entity: T) -> Result<T, AppError> {
        let mut guard = self.store.write().await;
        match guard.get(&entity.id()) {
            Some(existing) if existing.org_id() == entity.org_id() => {
                guard.insert(entity.id(), entity.clone());
                Ok(entity)
            }
            _ => Err(AppError::NotFound("Entity not found in tenant scope".into())),
        }
    }
}
