"""Domain ports for federation services — HTTP Signatures and IPFS.

Application layer depends on these interfaces, not on concrete infrastructure
implementations. This keeps the domain free of I/O concerns.
"""

from typing import Protocol


class IPFSPort(Protocol):
    async def add(self, content: bytes, filename: str) -> str: ...

    async def pin_add(self, cid: str) -> None: ...

    async def pin_ls(self, cid: str) -> bool: ...

    def gateway_url_for(self, cid: str) -> str: ...

    def ipfs_uri(self, cid: str) -> str: ...


class SignatureService(Protocol):
    async def sign_request(
        self,
        method: str,
        url: str,
        headers: dict[str, str],
        body: bytes | None,
        private_key_pem: str,
        key_id: str,
    ) -> dict[str, str]: ...

    async def verify_request(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        body: bytes | None,
        public_key_pem: str,
    ) -> bool: ...

    def generate_keypair(self) -> tuple[str, str]: ...
