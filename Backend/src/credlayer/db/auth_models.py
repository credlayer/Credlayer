from __future__ import annotations

from sqlalchemy import Column, DateTime, Index, String
from sqlalchemy.dialects.postgresql import UUID as PGUUID

from credlayer.db.base import Base


class AuthNonceDB(Base):
    __tablename__ = "auth_nonces"
    __table_args__ = (
        Index("ix_auth_nonces_wallet_issued", "wallet_address", "issued_at"),
    )

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    wallet_address = Column(String(44), nullable=False)
    nonce = Column(String(64), nullable=False, unique=True)
    origin = Column(String(512), nullable=False)
    issued_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True), nullable=True)


class AuthSessionDB(Base):
    __tablename__ = "auth_sessions"
    __table_args__ = (
        Index("ix_auth_sessions_wallet", "wallet_address"),
        Index("ix_auth_sessions_expires_at", "expires_at"),
    )

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    wallet_address = Column(String(44), nullable=False)
    token_hash = Column(String(64), nullable=False, unique=True)
    origin = Column(String(512), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
