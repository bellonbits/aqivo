use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OutboxEvent {
    pub id: Uuid,
    pub org_id: Uuid,
    pub event_type: String,
    pub payload: serde_json::Value,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

/// Principle: Transactional Outbox & Idempotency Store.
#[derive(Clone, Default)]
pub struct OutboxAndIdempotencyStore {
    outbox: Arc<RwLock<Vec<OutboxEvent>>>,
    idempotency: Arc<RwLock<HashMap<(Uuid, String), serde_json::Value>>>,
}

impl OutboxAndIdempotencyStore {
    pub async fn get_idempotent(&self, org_id: Uuid, key: &str) -> Option<serde_json::Value> {
        let guard = self.idempotency.read().await;
        guard.get(&(org_id, key.to_string())).cloned()
    }

    pub async fn save_idempotent(&self, org_id: Uuid, key: String, response: serde_json::Value) {
        let mut guard = self.idempotency.write().await;
        guard.insert((org_id, key), response);
    }

    pub async fn enqueue_event(&self, org_id: Uuid, event_type: impl Into<String>, payload: serde_json::Value) -> OutboxEvent {
        let evt = OutboxEvent {
            id: Uuid::new_v4(),
            org_id,
            event_type: event_type.into(),
            payload,
            status: "PENDING".into(),
            created_at: Utc::now(),
        };
        let mut guard = self.outbox.write().await;
        guard.push(evt.clone());
        evt
    }

    pub async fn list_events(&self, org_id: Uuid) -> Vec<OutboxEvent> {
        let guard = self.outbox.read().await;
        guard.iter().filter(|e| e.org_id == org_id).cloned().collect()
    }
}
