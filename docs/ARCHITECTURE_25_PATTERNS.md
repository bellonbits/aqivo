# Aqivo — 25 Software Architecture & Design Patterns Report

This document maps all 25 implemented software architecture and design patterns to their exact locations, workflows, and verification tests in the Aqivo modular monolith.

| # | Pattern | Implementation Location | Business Problem Solved | Verification Test |
|---|---|---|---|---|
| 1 | **Repository** | `backend/app/repositories/base.py`, `product.py`, `infrastructure/database/uow.py` | Enforces `business_id` tenant isolation and standardized CRUD | `test_25_patterns.py`, `test_org_and_ingestion.py` |
| 2 | **Unit of Work** | `backend/app/infrastructure/database/uow.py` (`UnitOfWork`) | Atomic multi-repository commit/rollback boundaries | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 3 | **Service Layer** | `backend/app/services/*` (`financial_engine.py`, `flowpilot_customer.py`, etc.) | Keeps FastAPI routers thin and centralizes domain rules | `test_phase4_to_6.py`, `test_flowpilot.py` |
| 4 | **DTO (Pydantic)** | `backend/app/schemas/*` and `backend/app/api/v1/*.py` | Strict input/output validation decoupled from ORM models | All API integration tests |
| 5 | **Dependency Injection** | `backend/app/api/deps.py` (`get_db`, `get_tenant`, `require`, `require_feature`) | Standardizes session, auth, and RBAC injection | All API integration tests |
| 6 | **Factory** | `backend/app/core/factory.py`, `backend/app/adapters/providers.py` (`ProviderFactory`) | Dynamically creates SMS, payment, and storage providers | `test_singleton_factory_strategy_adapter_builder_and_decorator` |
| 7 | **Singleton** | `backend/app/core/singleton.py` (`SingletonMeta`, `SystemMetricsCollector`) | Thread-safe shared runtime registry & metrics collector | `test_singleton_factory_strategy_adapter_builder_and_decorator` |
| 8 | **Strategy** | `backend/app/strategies/commerce.py` (`PricingStrategy`, `ShippingStrategy`) | Swappable pricing discounts and shipping fee rules | `test_singleton_factory_strategy_adapter_builder_and_decorator` |
| 9 | **Adapter** | `backend/app/adapters/providers.py` (`PaymentGatewayAdapter`, `StorageAdapter`) | Normalizes Stripe/Manual payments and Local/S3 storage | `test_singleton_factory_strategy_adapter_builder_and_decorator` |
| 10 | **Observer** | `backend/app/domain/events/bus.py` (`DomainEventBus`) | Decoupled subscribers notified on domain events | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 11 | **Decorator** | `backend/app/core/decorators.py` (`time_execution`, `cached_result`) | Cross-cutting timing, caching, and repository decoration | `test_singleton_factory_strategy_adapter_builder_and_decorator` |
| 12 | **Builder** | `backend/app/domain/builders.py` (`NotificationBuilder`, `ExecutiveReportBuilder`) | Fluent, validated construction of complex payloads/reports | `test_singleton_factory_strategy_adapter_builder_and_decorator` |
| 13 | **Circuit Breaker** | `backend/app/core/circuit_breaker.py` (`CircuitBreaker`) | Closed/Open/Half-Open protection for external services | `test_circuit_breaker_retry_bulkhead_and_cache_aside` |
| 14 | **Retry** | `backend/app/infrastructure/resilience/resilience.py` (`retry_with_backoff`) | Exponential backoff + jitter; guards against blind financial retries | `test_circuit_breaker_retry_bulkhead_and_cache_aside` |
| 15 | **Bulkhead** | `backend/app/infrastructure/resilience/resilience.py` (`Bulkhead`) | Semaphore-bounded concurrency pools per external integration | `test_circuit_breaker_retry_bulkhead_and_cache_aside` |
| 16 | **Rate Limiting** | `backend/app/core/rate_limit.py` (`rate_limit`) | Redis-backed (with memory fallback) per-IP/tenant limits | Existing auth/public tests + `aqivo-core` |
| 17 | **Idempotency** | `backend/app/workflows/sagas/order_saga.py` (`FpIdempotencyRecord`) | Prevents duplicate order/payment side effects on retries | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 18 | **CQRS** | `backend/app/workflows/sagas/order_saga.py` (`CreateOrderCommand`, `OrderReadQuery`) | Separates write commands from read-only projections | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 19 | **Event-Driven** | `backend/app/domain/events/bus.py` (`OrderCreatedEvent`, `OrderCompensatedEvent`) | Typed immutable domain events published across workflows | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 20 | **Saga** | `backend/app/workflows/sagas/order_saga.py` (`CheckoutOrderSaga`) | Multi-step checkout with automatic rollback/compensation | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 21 | **Transactional Outbox** | `backend/app/infrastructure/messaging/outbox.py` (`OutboxProcessor`) | Persists outgoing events in same DB transaction as state | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 22 | **Message Queue** | `backend/app/infrastructure/messaging/outbox.py` (`MessageQueue`) | Redis/memory async queue with retries and Dead-Letter Queue | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 23 | **API Gateway** | `Caddyfile` + `backend/app/api/v1/__init__.py` | Centralized TLS, routing, and versioned `/api/v1` gateway | `docker-compose.yml` / `Caddyfile` |
| 24 | **Middleware** | `backend/app/middleware/security.py`, `host_router.py`, `main.py` | Request IDs, JSON logging, security headers, GZip, `/metrics` | `test_uow_saga_compensation_cqrs_outbox_events_and_metrics` |
| 25 | **Cache-Aside / BFF / Strangler** | `backend/app/core/cache.py`, `main.py`, `analytics-suite` / `flowpilot` | Redis Cache-Aside + BFF `/overview` endpoints + gradual modernization | `test_circuit_breaker_retry_bulkhead_and_cache_aside` |
