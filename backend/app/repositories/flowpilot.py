"""Domain repositories and Unit of Work for Aqivo Automate (FlowPilot)."""
from __future__ import annotations

import uuid
from collections.abc import Generator
from typing import Any

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.flowpilot import (
    FpAiExecutionLog,
    FpApproval,
    FpCustomerCase,
    FpCustomerOrder,
    FpIntegrationConnection,
    FpOutboxEvent,
    FpPurchaseOrder,
    FpRefundPolicy,
    FpSupplier,
    FpSupplierInvoice,
    FpWorkflowDefinition,
    FpWorkflowExecution,
)
from app.repositories.base import TenantRepository


class FpOrderRepository(TenantRepository[FpCustomerOrder]):
    model = FpCustomerOrder


class FpPolicyRepository(TenantRepository[FpRefundPolicy]):
    model = FpRefundPolicy


class FpCaseRepository(TenantRepository[FpCustomerCase]):
    model = FpCustomerCase


class FpSupplierRepository(TenantRepository[FpSupplier]):
    model = FpSupplier


class FpPurchaseOrderRepository(TenantRepository[FpPurchaseOrder]):
    model = FpPurchaseOrder


class FpInvoiceRepository(TenantRepository[FpSupplierInvoice]):
    model = FpSupplierInvoice


class FpApprovalRepository(TenantRepository[FpApproval]):
    model = FpApproval


class FpWorkflowRepository(TenantRepository[FpWorkflowDefinition]):
    model = FpWorkflowDefinition


class FpWorkflowExecutionRepository(TenantRepository[FpWorkflowExecution]):
    model = FpWorkflowExecution


class FpIntegrationRepository(TenantRepository[FpIntegrationConnection]):
    model = FpIntegrationConnection


class FpOutboxRepository(TenantRepository[FpOutboxEvent]):
    model = FpOutboxEvent


class FpAiLogRepository(TenantRepository[FpAiExecutionLog]):
    model = FpAiExecutionLog


class FlowPilotUnitOfWork:
    """Coordinates tenant-scoped FlowPilot repositories under a single SQLAlchemy transaction boundary."""

    def __init__(self, db: Session, business_id: uuid.UUID, user_id: uuid.UUID) -> None:
        self.db = db
        self.business_id = business_id
        self.user_id = user_id
        self.orders = FpOrderRepository(db, business_id)
        self.policies = FpPolicyRepository(db, business_id)
        self.cases = FpCaseRepository(db, business_id)
        self.suppliers = FpSupplierRepository(db, business_id)
        self.purchase_orders = FpPurchaseOrderRepository(db, business_id)
        self.invoices = FpInvoiceRepository(db, business_id)
        self.approvals = FpApprovalRepository(db, business_id)
        self.workflows = FpWorkflowRepository(db, business_id)
        self.executions = FpWorkflowExecutionRepository(db, business_id)
        self.integrations = FpIntegrationRepository(db, business_id)
        self.outbox = FpOutboxRepository(db, business_id)
        self.ai_logs = FpAiLogRepository(db, business_id)

    def flush(self) -> None:
        self.db.flush()

    def commit(self) -> None:
        self.db.commit()

    def rollback(self) -> None:
        self.db.rollback()

    def __enter__(self) -> FlowPilotUnitOfWork:
        return self

    def __exit__(self, exc_type: Any, _exc: Any, _tb: Any) -> None:
        if exc_type is not None:
            self.rollback()


def get_flowpilot_uow(permission: str):
    """FastAPI dependency factory enforcing RBAC permission and providing a FlowPilotUnitOfWork."""

    def _dep(
        ctx: TenantContext = Depends(require(permission)),
        db: Session = Depends(get_db),
    ) -> Generator[FlowPilotUnitOfWork, None, None]:
        uow = FlowPilotUnitOfWork(db, ctx.business_id, ctx.user.id)
        try:
            yield uow
        except Exception:
            uow.rollback()
            raise

    return _dep
