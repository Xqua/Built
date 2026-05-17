# Rule: config-secrets

## Rule
Required configuration values must use Pydantic `Field(...)` with no default; missing required config must raise at startup, never silently fall back to an empty string, zero, or a hardcoded placeholder.

## Severity
CRITICAL

## Why
The data-cluster handles client data on their infrastructure. A secret that defaults to `""` or `"changeme"` means the service boots with no encryption key or connects to the wrong backend — and emits no error until data is already corrupted or leaked. Required values that default to falsy values are indistinguishable from a healthy boot to operators and alerting systems.

## Detect in Diff

- `Field(default="")` or `= ""` for any field that holds a password, token, API key, or connection string
- `Field(default=None)` on a field whose type annotation is `str` (not `str | None`) — signals required field given an accidental default
- `os.getenv("SECRET_KEY", "default")` or `os.getenv("SECRET_KEY", "")` — bypasses Pydantic validation
- `settings.db_password or "fallback"` — runtime fallback masks a missing secret
- `= Field(default=0)` for timeout or port values where `0` is an invalid sentinel that silently disables the feature
- Any `Settings` field for a required external service (DB, MinIO, Qdrant, backend URL) that has a non-`None` default

## Forbidden Patterns

```python
# ❌ CRITICAL — required secret with empty default; service boots silently broken
class Settings(BaseSettings):
    db_password: str = Field(default="", description="Database password")
    backend_api_key: str = Field(default="changeme", description="Platform API key")
    secret_key: str = os.getenv("SECRET_KEY", "default-insecure")  # bypasses Pydantic entirely

# ❌ HIGH — meaningless zero default; disables timeout silently
    request_timeout_seconds: int = Field(default=0, description="HTTP timeout")

# ❌ HIGH — runtime fallback hides missing config
api_key = settings.backend_api_key or "fallback-key"

# ❌ HIGH — optional type used for required value
    tenant_id: str | None = Field(default=None, description="Tenant ID")
    # caller must handle None everywhere even though it is always required
```

## Correct Pattern

```python
# ✅ Required fields use Field(...) — KeyError at startup if env var is absent
class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=False,
        extra="ignore",
    )

    # Required — no default, raises ValidationError at boot if missing
    tenant_id: str = Field(..., description="Unique tenant cluster ID")
    db_password: str = Field(..., description="Database password")
    backend_api_key: str = Field(..., description="Platform API key for outbound calls")
    backend_url: str = Field(..., description="Platform backend base URL")

    # Optional — explicit None default, type includes None
    openai_api_key: str | None = Field(default=None, description="OpenAI API key (optional feature)")

    # Typed optional with a valid non-zero default
    request_timeout_seconds: int = Field(default=30, description="HTTP client timeout in seconds")

    # Derived values via property — never Field() for computed values
    @property
    def db_url(self) -> str:
        return f"postgresql+asyncpg://user:{self.db_password}@{self.db_host}/{self.db_name}"

# One global singleton — instantiated at module level so missing vars fail at import time
settings = Settings()
```

## Relation to Other Rules

- `Fail Loud, Log Always` (core principle): startup failures must surface immediately, not at first use
- Optional external services (embedding, keyword search) may have `None` defaults — callers must guard with `if settings.openai_api_key` before use
