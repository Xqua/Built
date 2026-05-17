"""Unit tests for HTTP Signatures (Cavage draft-12) implementation.

All tests are async and exercise only the cryptographic logic — no network I/O.
"""

import time
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from built.infrastructure.federation.digest import compute_digest, verify_digest
from built.infrastructure.federation.signatures import (
    generate_rsa_keypair,
    sign_request,
    validate_date_header,
    verify_request,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _make_post_headers(host: str = "remote.example") -> dict[str, str]:
    return {
        "Host": host,
        "Content-Type": "application/activity+json",
        "Date": format_datetime(datetime.now(tz=timezone.utc), usegmt=True),
    }


def _make_get_headers(host: str = "remote.example") -> dict[str, str]:
    return {
        "Host": host,
        "Date": format_datetime(datetime.now(tz=timezone.utc), usegmt=True),
    }


# ---------------------------------------------------------------------------
# 1. Key generation
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_generate_rsa_keypair_returns_pem_strings() -> None:
    private_pem, public_pem = generate_rsa_keypair()
    assert isinstance(private_pem, str)
    assert isinstance(public_pem, str)
    assert private_pem.startswith("-----BEGIN PRIVATE KEY-----")
    assert public_pem.startswith("-----BEGIN PUBLIC KEY-----")


@pytest.mark.asyncio
async def test_generate_rsa_keypair_private_key_loads() -> None:
    private_pem, _ = generate_rsa_keypair()
    key = serialization.load_pem_private_key(private_pem.encode(), password=None)
    assert isinstance(key, rsa.RSAPrivateKey)
    # Must be at least 2048 bits.
    assert key.key_size >= 2048


@pytest.mark.asyncio
async def test_generate_rsa_keypair_public_key_loads() -> None:
    _, public_pem = generate_rsa_keypair()
    key = serialization.load_pem_public_key(public_pem.encode())
    assert isinstance(key, rsa.RSAPublicKey)


# ---------------------------------------------------------------------------
# 2. Sign + verify roundtrip (POST)
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_sign_verify_post_roundtrip() -> None:
    private_pem, public_pem = generate_rsa_keypair()
    url = "https://remote.example/users/bob/inbox"
    headers = _make_post_headers()
    body = b'{"type":"Follow","actor":"https://built.example/users/alice"}'

    signed = await sign_request(
        method="POST",
        url=url,
        headers=headers,
        body=body,
        private_key_pem=private_pem,
        key_id="https://built.example/users/alice#main-key",
    )

    # Verify using path only (as the inbox handler receives it).
    result = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers=signed,
        body=body,
        public_key_pem=public_pem,
    )
    assert result is True


# ---------------------------------------------------------------------------
# 3. Modified body fails verification
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_modified_body_fails_verification() -> None:
    private_pem, public_pem = generate_rsa_keypair()
    url = "https://remote.example/users/bob/inbox"
    headers = _make_post_headers()
    body = b'{"type":"Follow","actor":"https://built.example/users/alice"}'

    signed = await sign_request(
        method="POST",
        url=url,
        headers=headers,
        body=body,
        private_key_pem=private_pem,
        key_id="https://built.example/users/alice#main-key",
    )

    tampered_body = b'{"type":"Follow","actor":"https://attacker.example/users/evil"}'
    # Overwrite Digest with tampered value so the digest check would pass,
    # but the signature over the original digest header value must still fail.
    signed["Digest"] = compute_digest(tampered_body)

    result = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers=signed,
        body=tampered_body,
        public_key_pem=public_pem,
    )
    assert result is False


# ---------------------------------------------------------------------------
# 4. Wrong key fails verification
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_wrong_key_fails_verification() -> None:
    private_pem, _ = generate_rsa_keypair()
    _, wrong_public_pem = generate_rsa_keypair()  # Different keypair.

    url = "https://remote.example/users/bob/inbox"
    headers = _make_post_headers()
    body = b'{"type":"Follow"}'

    signed = await sign_request(
        method="POST",
        url=url,
        headers=headers,
        body=body,
        private_key_pem=private_pem,
        key_id="https://built.example/users/alice#main-key",
    )

    result = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers=signed,
        body=body,
        public_key_pem=wrong_public_pem,
    )
    assert result is False


# ---------------------------------------------------------------------------
# 5. Date header validation
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_validate_date_header_fresh_date_passes() -> None:
    now = datetime.now(tz=timezone.utc)
    date_str = format_datetime(now, usegmt=True)
    assert validate_date_header(date_str) is True


@pytest.mark.asyncio
async def test_validate_date_header_six_minutes_old_fails() -> None:
    old = datetime.now(tz=timezone.utc) - timedelta(seconds=360)
    date_str = format_datetime(old, usegmt=True)
    assert validate_date_header(date_str) is False


@pytest.mark.asyncio
async def test_validate_date_header_future_date_fails() -> None:
    future = datetime.now(tz=timezone.utc) + timedelta(seconds=360)
    date_str = format_datetime(future, usegmt=True)
    assert validate_date_header(date_str) is False


@pytest.mark.asyncio
async def test_validate_date_header_within_skew_passes() -> None:
    # 4 minutes 59 seconds old — just inside the 5-minute window.
    slightly_old = datetime.now(tz=timezone.utc) - timedelta(seconds=299)
    date_str = format_datetime(slightly_old, usegmt=True)
    assert validate_date_header(date_str) is True


@pytest.mark.asyncio
async def test_validate_date_header_malformed_returns_false() -> None:
    assert validate_date_header("not-a-date") is False
    assert validate_date_header("") is False


# ---------------------------------------------------------------------------
# 6. Digest roundtrip
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_compute_and_verify_digest_roundtrip() -> None:
    body = b"Hello, federation!"
    digest = compute_digest(body)
    assert digest.startswith("SHA-256=")
    assert verify_digest(body, digest) is True


@pytest.mark.asyncio
async def test_compute_digest_empty_body() -> None:
    # Digest of empty body must be the SHA-256 of b"" — not omitted.
    digest = compute_digest(b"")
    assert digest.startswith("SHA-256=")
    assert verify_digest(b"", digest) is True


# ---------------------------------------------------------------------------
# 7. Tampered digest fails
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_tampered_digest_fails() -> None:
    body = b"Original content"
    digest = compute_digest(body)
    tampered_body = b"Tampered content"
    assert verify_digest(tampered_body, digest) is False


@pytest.mark.asyncio
async def test_verify_digest_wrong_value_fails() -> None:
    body = b"Some content"
    assert verify_digest(body, "SHA-256=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=") is False
