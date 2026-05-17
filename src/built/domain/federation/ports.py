"""Domain ports for federation services — HTTP Signatures, IPFS, and delivery queue.

Application layer depends on these interfaces, not on concrete infrastructure
implementations. This keeps the domain free of I/O concerns.
"""

from typing import Protocol


class IPFSPort(Protocol):
    async def add(
        self, content: bytes, filename: str
    ) -> str: ...  # pragma: no cover — unreachable: Protocol stub

    async def pin_add(self, cid: str) -> None: ...  # pragma: no cover — unreachable: Protocol stub

    async def pin_ls(self, cid: str) -> bool: ...  # pragma: no cover — unreachable: Protocol stub

    def gateway_url_for(self, cid: str) -> str: ...  # pragma: no cover — unreachable: Protocol stub

    def ipfs_uri(self, cid: str) -> str: ...  # pragma: no cover — unreachable: Protocol stub


class SignatureService(Protocol):
    async def sign_request(
        self,
        method: str,
        url: str,
        headers: dict[str, str],
        body: bytes | None,
        private_key_pem: str,
        key_id: str,
    ) -> dict[str, str]: ...  # pragma: no cover — unreachable: Protocol stub

    async def verify_request(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        body: bytes | None,
        public_key_pem: str,
    ) -> bool: ...  # pragma: no cover — unreachable: Protocol stub

    def generate_keypair(
        self,
    ) -> tuple[str, str]: ...  # pragma: no cover — unreachable: Protocol stub


class DeliveryQueuePort(Protocol):
    """Abstract delivery queue — application layer enqueues activities here."""

    async def enqueue(
        self,
        session: object,
        activity_json: str,
        target_inbox: str,
        actor_id: str,
        private_key_pem: str,
        key_id: str,
    ) -> object: ...  # pragma: no cover — unreachable: Protocol stub
