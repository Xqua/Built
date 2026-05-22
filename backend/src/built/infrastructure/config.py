from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=False,
        extra="ignore",
    )

    # Required — raises ValidationError at boot if absent
    instance_domain: str = Field(
        ..., description="Public domain for this instance (e.g. a.built.local)"
    )
    database_url: str = Field(..., description="Async SQLAlchemy DSN (postgresql+asyncpg://...)")
    redis_url: str = Field(..., description="Redis URL used by ARQ for the delivery queue")
    kubo_api_url: str = Field(..., description="Kubo RPC API endpoint (e.g. http://localhost:5001)")
    kubo_gateway_url: str = Field(
        ..., description="Kubo HTTP gateway URL (e.g. http://localhost:8080)"
    )
    secret_key: str = Field(
        ..., description="App secret key for session signing and HMAC operations"
    )

    # Admin token — required for admin endpoints such as POST /admin/relay/subscribe.
    # Must be set via ADMIN_TOKEN environment variable. Raise at startup if absent.
    admin_token: str = Field(..., description="Static admin token for admin-only endpoints")

    # Optional with safe defaults
    debug: bool = Field(default=False)
    log_level: str = Field(default="INFO")
    page_size_default: int = Field(default=20)
    page_size_max: int = Field(default=100)
    frontend_url: str | None = Field(default=None)

    @property
    def base_url(self) -> str:
        scheme = "http" if self.debug else "https"
        return f"{scheme}://{self.instance_domain}"


settings = Settings()
