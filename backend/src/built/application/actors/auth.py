"""AuthService — credential verification and JWT issuance."""

from datetime import UTC, datetime, timedelta
from typing import Protocol

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from built.domain.actors.ports import ActorRepositoryPort

_ph = PasswordHasher()

_JWT_ALGORITHM = "HS256"
_TOKEN_LIFETIME_DAYS = 7


class _SettingsProtocol(Protocol):
    @property
    def secret_key(self) -> str: ...  # pragma: no cover — unreachable: Protocol stub


class AuthService:
    def __init__(self, actor_repo: ActorRepositoryPort, settings: _SettingsProtocol) -> None:
        self._repo = actor_repo
        self._settings = settings

    async def login(self, username: str, password: str) -> str:
        """Verify credentials. Returns a signed JWT token. Raises ValueError if invalid."""
        actor = await self._repo.get_local_by_username(username)
        if actor is None or actor.password_hash is None:
            import contextlib

            # Constant-time path: dummy verify prevents timing oracle.
            with contextlib.suppress(Exception):
                _ph.verify("$argon2id$v=19$m=65536,t=3,p=4$deadbeef$deadbeef", "dummy")
            raise ValueError("invalid username or password")

        try:
            _ph.verify(actor.password_hash, password)
        except VerifyMismatchError:
            raise ValueError("invalid username or password") from None

        now = datetime.now(UTC)
        payload = {
            "sub": actor.id,
            "exp": now + timedelta(days=_TOKEN_LIFETIME_DAYS),
            "iat": now,
        }
        return jwt.encode(payload, self._settings.secret_key, algorithm=_JWT_ALGORITHM)

    async def verify_token(self, token: str) -> str:
        """Verify JWT. Returns actor_id. Raises ValueError if invalid or expired."""
        try:
            payload = jwt.decode(
                token,
                self._settings.secret_key,
                algorithms=[_JWT_ALGORITHM],
            )
        except jwt.PyJWTError as exc:
            raise ValueError("invalid or expired token") from exc

        actor_id: str | None = payload.get("sub")
        if not actor_id:
            raise ValueError("token missing subject claim")
        return actor_id
