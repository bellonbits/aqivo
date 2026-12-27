use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CircuitState {
    Closed,
    Open,
    HalfOpen,
}

#[derive(Debug)]
struct Inner {
    state: CircuitState,
    failures: u32,
    opened_at: Option<Instant>,
}

/// Principle: Resilience — Circuit Breaker (Closed -> Open -> HalfOpen) for external LLM, ERP & email APIs.
#[derive(Clone)]
pub struct CircuitBreaker {
    name: String,
    failure_threshold: u32,
    recovery_timeout: Duration,
    inner: Arc<Mutex<Inner>>,
}

impl CircuitBreaker {
    pub fn new(name: impl Into<String>, failure_threshold: u32, recovery_timeout: Duration) -> Self {
        Self {
            name: name.into(),
            failure_threshold,
            recovery_timeout,
            inner: Arc::new(Mutex::new(Inner {
                state: CircuitState::Closed,
                failures: 0,
                opened_at: None,
            })),
        }
    }

    pub async fn state(&self) -> CircuitState {
        let mut guard = self.inner.lock().await;
        if guard.state == CircuitState::Open {
            if let Some(opened) = guard.opened_at {
                if opened.elapsed() >= self.recovery_timeout {
                    guard.state = CircuitState::HalfOpen;
                }
            }
        }
        guard.state
    }

    pub async fn call<F, Fut, T, E>(&self, op: F) -> Result<T, AppError>
    where
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = Result<T, E>>,
        E: std::fmt::Display,
    {
        let current = self.state().await;
        if current == CircuitState::Open {
            return Err(AppError::CircuitOpen(self.name.clone()));
        }

        match op().await {
            Ok(val) => {
                let mut guard = self.inner.lock().await;
                guard.state = CircuitState::Closed;
                guard.failures = 0;
                guard.opened_at = None;
                Ok(val)
            }
            Err(err) => {
                let mut guard = self.inner.lock().await;
                guard.failures += 1;
                if guard.state == CircuitState::HalfOpen || guard.failures >= self.failure_threshold {
                    guard.state = CircuitState::Open;
                    guard.opened_at = Some(Instant::now());
                    tracing::warn!(circuit = %self.name, failures = guard.failures, error = %err, "circuit breaker opened");
                }
                Err(AppError::Internal(format!("{}: {}", self.name, err)))
            }
        }
    }
}
