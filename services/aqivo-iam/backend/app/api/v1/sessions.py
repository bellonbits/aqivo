"""Phase 2 Session & Device Management API (/api/v1/sessions/*)."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_auth
from app.core.database import get_db
from app.services.session_service import (
    list_auth_history,
    list_user_devices,
    list_user_sessions,
    revoke_other_sessions,
    revoke_single_session,
    serialize_session,
)

router = APIRouter(prefix="/sessions", tags=["Sessions & Devices"])


@router.get("")
async def get_sessions(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    return {"items": await list_user_sessions(db, auth.user, auth.session.id)}


@router.get("/current")
async def get_current_session(auth: AuthContext = Depends(get_current_auth)):
    return serialize_session(auth.session, auth.session.id)


@router.get("/devices")
async def get_devices(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    return {"items": await list_user_devices(db, auth.user)}


@router.get("/history")
async def get_session_history(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    return {"items": await list_auth_history(db, auth.user)}


@router.delete("/others")
async def delete_other_sessions(auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    count = await revoke_other_sessions(db, auth.user, auth.session.id)
    return {"revoked_count": count}


@router.delete("/{session_id}", status_code=status.HTTP_200_OK)
async def delete_session(session_id: uuid.UUID, auth: AuthContext = Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    sess = await revoke_single_session(db, session_id, auth.user)
    return {"id": str(sess.id), "status": sess.status}
