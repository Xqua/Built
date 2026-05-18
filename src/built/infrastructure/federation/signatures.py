"""HTTP Signatures (Cavage draft-cavage-http-signatures-12) for ActivityPub federation.

RSA-SHA256 sign/verify using the `cryptography` library. This is the de-facto standard
used by Mastodon and the wider Fediverse.
"""

import base64
import re
import time
from datetime import UTC, datetime
from email.utils import format_datetime, parsedate_to_datetime
from urllib.parse import urlparse

import httpx
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPrivateKey, RSAPublicKey

from built.infrastructure.federation.digest import compute_digest, verify_digest


def generate_rsa_keypair() -> tuple[str, str]:
    """Generate RSA-2048 keypair. Returns (private_key_pem, public_key_pem)."""
    private_key = rsa.generate_private_key(
        public_exponent=65537,
        key_size=2048,
    )
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    public_pem = (
        private_key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode()
    )
    return private_pem, public_pem


def _build_signing_string(headers_to_sign: list[str], header_map: dict[str, str]) -> str:
    """Construct the canonical signing string from the list of header names and their values."""
    parts: list[str] = []
    for name in headers_to_sign:
        value = header_map.get(name)
        if value is None:
            raise ValueError(f"Required header '{name}' is missing from request")
        parts.append(f"{name}: {value}")
    return "\n".join(parts)


async def sign_request(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes | None,
    private_key_pem: str,
    key_id: str,
) -> dict[str, str]:
    """Sign an HTTP request. Returns headers dict with Signature and Digest added.

    Signs (request-target), host, date, and digest (for POST with body).
    Date is set to the current time if not already present in headers.
    """
    parsed = urlparse(url)
    method_lower = method.lower()
    path = parsed.path
    if parsed.query:
        path = f"{path}?{parsed.query}"

    result_headers = dict(headers)

    # Date must be set at signing time, not activity creation time.
    if "date" not in {k.lower(): v for k, v in result_headers.items()}:
        result_headers["Date"] = format_datetime(datetime.now(tz=UTC), usegmt=True)

    # ActivityPub requires Digest for POST even when body is empty.
    headers_to_sign = ["(request-target)", "host", "date"]
    if method_lower == "post":
        body_bytes = body or b""
        result_headers["Digest"] = compute_digest(body_bytes)
        headers_to_sign.append("digest")

    # Ensure Host header is present and matches the target URL netloc.
    # parsed.netloc includes the port (e.g. "example.com:8000"), matching what the
    # server sees in the incoming Host header.  parsed.hostname strips the port and
    # would cause verification failures on non-standard ports.
    host_value = parsed.netloc
    result_headers["Host"] = host_value

    # Build a lowercased lookup map for header values.
    lowered: dict[str, str] = {k.lower(): v for k, v in result_headers.items()}
    lowered["(request-target)"] = f"{method_lower} {path}"
    lowered["host"] = host_value

    signing_string = _build_signing_string(headers_to_sign, lowered)

    private_key: RSAPrivateKey = serialization.load_pem_private_key(
        private_key_pem.encode(),
        password=None,
    )  # type: ignore[assignment]

    signature_bytes = private_key.sign(
        signing_string.encode(),
        padding.PKCS1v15(),
        hashes.SHA256(),
    )
    signature_b64 = base64.b64encode(signature_bytes).decode()
    headers_list = " ".join(headers_to_sign)

    result_headers["Signature"] = (
        f'keyId="{key_id}",'
        f'algorithm="rsa-sha256",'
        f'headers="{headers_list}",'
        f'signature="{signature_b64}"'
    )

    return result_headers


async def verify_request(
    method: str,
    path: str,
    headers: dict[str, str],
    body: bytes | None,
    public_key_pem: str,
) -> bool:
    """Verify HTTP Signature on an incoming request. Returns True if valid.

    Returns False (never raises) on any verification failure — the caller raises 401.
    """
    try:
        lowered: dict[str, str] = {k.lower(): v for k, v in headers.items()}

        signature_header = lowered.get("signature")
        if not signature_header:
            return False

        # Parse the Signature header into its component fields.
        sig_params = _parse_signature_header(signature_header)
        if not sig_params:
            return False

        signed_headers_str = sig_params.get("headers", "date")
        headers_to_verify = signed_headers_str.split()
        signature_b64 = sig_params.get("signature", "")

        # Reconstruct the signing string from the actual request headers.
        method_lower = method.lower()
        lowered["(request-target)"] = f"{method_lower} {path}"

        signing_string = _build_signing_string(headers_to_verify, lowered)

        signature_bytes = base64.b64decode(signature_b64)

        public_key: RSAPublicKey = serialization.load_pem_public_key(public_key_pem.encode())  # type: ignore[assignment]

        public_key.verify(
            signature_bytes,
            signing_string.encode(),
            padding.PKCS1v15(),
            hashes.SHA256(),
        )

        # If a Digest header was signed, verify it matches the actual body.
        # This catches body tampering even when the signature itself is valid
        # (the attacker replaced the body but kept the original Digest header).
        if "digest" in headers_to_verify:
            digest_header = lowered.get("digest", "")
            body_bytes = body or b""
            if not verify_digest(body_bytes, digest_header):
                return False

        return True

    except (InvalidSignature, ValueError, KeyError, Exception):
        return False


def _parse_signature_header(header: str) -> dict[str, str]:
    """Parse a Signature header into a dict of key→value pairs."""
    result: dict[str, str] = {}
    # Match key="value" or key=value pairs, handling escaped quotes inside values.
    for match in re.finditer(r'(\w+)="([^"]*)"', header):
        result[match.group(1)] = match.group(2)
    return result


async def fetch_public_key(
    key_id: str,
    http_client: httpx.AsyncClient,
    cache: dict[str, tuple[str, float]],
) -> str | None:
    """Fetch and cache an actor's public key PEM. Returns None if unreachable.

    Cache TTL: 300 seconds (5 minutes per playbook §5).
    The key_id URL is fetched directly; for #fragment key IDs the actor document
    lives at the base URL.
    """
    now = time.monotonic()
    cached = cache.get(key_id)
    if cached is not None:
        pem, fetched_at = cached
        if now - fetched_at < 300:
            return pem

    # Strip fragment — the actor document is at the base URL.
    actor_url = key_id.split("#")[0]

    try:
        response = await http_client.get(
            actor_url,
            headers={"Accept": "application/activity+json"},
        )
        response.raise_for_status()
        data = response.json()
        public_key_obj = data.get("publicKey")
        if not isinstance(public_key_obj, dict):
            return None
        pem_raw = public_key_obj.get("publicKeyPem")
        if not isinstance(pem_raw, str):
            return None
        cache[key_id] = (pem_raw, now)
        return pem_raw
    except Exception:
        return None


def validate_date_header(date_str: str, max_skew_seconds: int = 300) -> bool:
    """Reject requests with Date more than 5 minutes old or in the future."""
    try:
        request_dt = parsedate_to_datetime(date_str)
        # Ensure offset-aware for comparison.
        if request_dt.tzinfo is None:
            request_dt = request_dt.replace(tzinfo=UTC)
        now = datetime.now(tz=UTC)
        skew = abs((now - request_dt).total_seconds())
        return skew <= max_skew_seconds
    except Exception:
        return False
