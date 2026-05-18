"""
Generate openapi.json from the live FastAPI app.

Run via: make generate-openapi
CI runs this after tests pass and commits the result. Developers do not commit
openapi.json directly (it is gitignored locally).
"""

import json
import os
import pathlib
import sys

# Ensure src/ is on the path when running as a script outside an installed package.
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "src"))

# Set dummy env vars so Settings() validates successfully without real secrets.
# These values are never used at runtime — only the schema is extracted.
_DUMMY_VARS: dict[str, str] = {
    "INSTANCE_DOMAIN": "built.test",
    "DATABASE_URL": "postgresql+asyncpg://u:p@localhost/built",
    "REDIS_URL": "redis://localhost",
    "KUBO_API_URL": "http://localhost:5001",
    "KUBO_GATEWAY_URL": "http://localhost:8080",
    "SECRET_KEY": "dummy-secret-key-for-openapi-generation",
}
for _key, _val in _DUMMY_VARS.items():
    os.environ.setdefault(_key, _val)

from built.interface.api.app import create_app

REPO_ROOT = pathlib.Path(__file__).parent.parent
OUTPUT_PATH = REPO_ROOT / "openapi.json"


def main() -> None:
    app = create_app()
    schema = app.openapi()
    OUTPUT_PATH.write_text(json.dumps(schema, indent=2))
    print(f"OpenAPI spec written to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
