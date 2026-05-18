#!/usr/bin/env python3
"""HTTP-signed ActivityPub POST helper for demo-verify.sh.

Usage:
  python3 scripts/demo-sign-post.py <inbox_url> <private_key_pem_file> <key_id> <activity_json>

Builds a Date + Digest + HTTP Signature, then POSTs the activity to the inbox.
Exits 0 on 2xx response, non-zero otherwise.
"""

import asyncio
import json
import sys
from pathlib import Path


async def main() -> int:
    if len(sys.argv) != 5:
        print(
            "Usage: demo-sign-post.py <inbox_url> <key_pem_file> <key_id> <activity_json>",
            file=sys.stderr,
        )
        return 1

    inbox_url, key_pem_file, key_id, activity_json = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]

    try:
        private_key_pem = Path(key_pem_file).read_text()
    except OSError as e:
        print(f"Cannot read key file: {e}", file=sys.stderr)
        return 1

    try:
        _ = json.loads(activity_json)
    except json.JSONDecodeError as e:
        print(f"Invalid JSON: {e}", file=sys.stderr)
        return 1

    body = activity_json.encode()

    # Import from the built package (must be on PYTHONPATH).
    from built.infrastructure.federation.signatures import sign_request  # noqa: PLC0415

    import httpx  # noqa: PLC0415

    from urllib.parse import urlparse  # noqa: PLC0415

    parsed = urlparse(inbox_url)
    host = parsed.netloc

    headers = {
        "Content-Type": "application/activity+json",
        "Host": host,
    }

    signed_headers = await sign_request(
        method="POST",
        url=inbox_url,
        headers=headers,
        body=body,
        private_key_pem=private_key_pem,
        key_id=key_id,
    )

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            inbox_url,
            content=body,
            headers=signed_headers,
        )

    print(f"Response: {resp.status_code} {resp.text[:200]}")

    if resp.status_code in (200, 201, 202):
        return 0
    else:
        print(f"HTTP error: {resp.status_code}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
