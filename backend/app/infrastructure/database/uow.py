"""Pattern #2: Unit of Work — coordinates SQLAlchemy transaction boundaries, commit/rollback, and repositories."""
from __future__ import annotations

import uuid
from contextlib import AbstractContextManager
from typing import Generator

from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models.commerce import Order
from app.models.crm import Customer
from app.repositories.base import TenantRepository


class OrderRepository(TenantRepository[Order]):
    model = Order


class CustomerRepository(TenantRepository[Customer]):
    model = Customer


class UnitOfWork(AbstractContextManager["UnitOfWork"]):
    """Coordinates atomic multi-repository database operations with explicit commit/rollback."""

    def __init__(self, db: Session, business_id: uuid.UUID):
        self.db = db
        self.business_id = business_id
        self.orders = OrderRepository(db, business_id)
        self.customers = CustomerRepository(db, business_id)
        self._committed = False

    def __enter__(self) -> "UnitOfWork":
        return self

    def commit(self) -> None:
        self.db.commit()
        self._committed = True

    def rollback(self) -> None:
        self.db.rollback()

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        if exc_type is not None or not self._committed:
            self.rollback()


def get_uow_factory(db: Session):
    def _make(business_id: uuid.UUID) -> UnitOfWork:
        return UnitOfWork(db, business_id)
    return _make


def iter_uow(business_id: uuid.UUID) -> Generator[UnitOfWork, None, None]:
    gen = get_db()
    db = next(gen)
    try:
        with UnitOfWork(db, business_id) as uow:
            yield uow
    finally:
        gen.close()
