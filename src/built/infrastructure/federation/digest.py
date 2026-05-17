"""SHA-256 Digest header helpers for HTTP Signatures (Cavage draft-12)."""

import base64
import hashlib


def compute_digest(body: bytes) -> str:
    """Returns 'SHA-256=<base64>' digest header value."""
    digest_bytes = hashlib.sha256(body).digest()
    return "SHA-256=" + base64.b64encode(digest_bytes).decode()


def verify_digest(body: bytes, digest_header: str) -> bool:
    """Verify Digest header against actual body content."""
    expected = compute_digest(body)
    return digest_header == expected
