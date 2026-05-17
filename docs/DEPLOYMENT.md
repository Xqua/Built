# Deploying Built

## Requirements

- Docker Engine 24+ and Docker Compose v2 (`docker compose` — note: no hyphen)
- A domain name pointing to your server, or local hostnames for testing
- 2 GB RAM minimum, 4 GB recommended
- 20 GB disk for IPFS storage (kubo grows over time; provision accordingly)
- Ports 8000, 4001, and 8080 open in your firewall / NAT

---

## Quick start (5 minutes)

1. Clone the repo:

   ```sh
   git clone https://github.com/your-org/built.git
   cd built
   ```

2. Copy the example env file and fill in the required values:

   ```sh
   cp .env.example .env
   $EDITOR .env
   ```

3. Start all services:

   ```sh
   docker compose up -d
   ```

4. Wait for all health checks to pass (usually 20–30 s):

   ```sh
   docker compose ps
   # Every service should show "(healthy)"
   ```

5. On first boot the `api` container automatically runs `alembic upgrade head`
   before starting uvicorn. You can verify with:

   ```sh
   docker compose logs api | grep "Running upgrade"
   ```

6. Create your first account:

   ```sh
   curl -X POST http://localhost:8000/auth/signup \
     -H 'Content-Type: application/json' \
     -d '{"username":"admin","display_name":"Admin","password":"changeme123!"}'
   ```

   Change the password immediately after the first login.

---

## Configuration

All configuration is read from the `.env` file at startup. Required variables:

| Variable | Example | Notes |
|---|---|---|
| `INSTANCE_DOMAIN` | `built.xqua.org` | The public hostname of this instance. Used in actor URIs, signatures, and federation. Must be reachable by remote instances. |
| `DATABASE_URL` | `postgresql+asyncpg://built:built@postgres:5432/built` | Full asyncpg DSN. Use the service name `postgres` (not `localhost`) inside compose. |
| `REDIS_URL` | `redis://redis:6379/0` | ARQ delivery queue. Use the service name `redis` inside compose. |
| `KUBO_API_URL` | `http://kubo:5001` | Internal RPC address for the kubo node. Use the service name `kubo`. |
| `KUBO_GATEWAY_URL` | `http://kubo:8080` | Used to build public IPFS gateway URLs returned in API responses. |
| `SECRET_KEY` | *(generated)* | At least 32 hex chars. Generate: `python -c "import secrets; print(secrets.token_hex(32))"` |

Optional variables:

| Variable | Default | Notes |
|---|---|---|
| `DEBUG` | `false` | Enables debug-level logging and reload mode. Never set `true` in production. |
| `LOG_LEVEL` | `INFO` | One of `DEBUG`, `INFO`, `WARNING`, `ERROR`. |
| `PAGE_SIZE_DEFAULT` | `20` | Default page size for list endpoints. |
| `PAGE_SIZE_MAX` | `100` | Hard cap on page size. |

---

## Two-instance local demo setup

This setup runs `a.built.local` and `b.built.local` on the same machine for
federation testing, as described in `playbook/00-meta.md`.

### 1. Add hostnames to `/etc/hosts`

```
127.0.0.1  a.built.local
127.0.0.1  b.built.local
```

### 2. Create two env files

```sh
# Instance A
cp .env.example .env.a
sed -i 's/INSTANCE_DOMAIN=.*/INSTANCE_DOMAIN=a.built.local/' .env.a
sed -i 's|DATABASE_URL=.*|DATABASE_URL=postgresql+asyncpg://built:built@postgres:5432/built|' .env.a

# Instance B
cp .env.example .env.b
sed -i 's/INSTANCE_DOMAIN=.*/INSTANCE_DOMAIN=b.built.local/' .env.b
sed -i 's|DATABASE_URL=.*|DATABASE_URL=postgresql+asyncpg://built:built@postgres:5432/built|' .env.b
```

Set a distinct `SECRET_KEY` in each file.

### 3. Start instance A (ports 8001, 4002, 8081)

```sh
docker compose --project-name built-a \
  --env-file .env.a \
  -f docker-compose.yml \
  up -d
```

Add an override file (`docker-compose.a.yml`) to remap ports if you're running
both stacks simultaneously:

```yaml
# docker-compose.a.yml
services:
  api:
    ports: ["8001:8000"]
  kubo:
    ports: ["4002:4001", "8081:8080"]
```

```sh
docker compose --project-name built-a \
  --env-file .env.a \
  -f docker-compose.yml -f docker-compose.a.yml \
  up -d
```

### 4. Start instance B (ports 8002, 4003, 8082)

```yaml
# docker-compose.b.yml
services:
  api:
    ports: ["8002:8000"]
  kubo:
    ports: ["4003:4001", "8082:8080"]
```

```sh
docker compose --project-name built-b \
  --env-file .env.b \
  -f docker-compose.yml -f docker-compose.b.yml \
  up -d
```

### 5. Test federation

```sh
# Create a user on A
curl -X POST http://a.built.local:8001/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"username":"alice","display_name":"Alice","password":"test123!"}'

# Fetch Alice's actor from B
curl http://b.built.local:8002/users/alice@a.built.local
```

---

## Troubleshooting

### kubo not starting

- Check logs: `docker compose logs kubo`
- kubo initialises its repo on first start. If `kubo_data` volume is corrupted,
  delete it (`docker volume rm built_kubo_data`) and restart.
- Port 4001 must be reachable from the internet for content routing to work.
  NAT-only setups will function but peering may be slow.

### Postgres migrations failing

- Check logs: `docker compose logs api | head -40`
- Ensure `DATABASE_URL` uses the compose service name (`postgres`) not
  `localhost`.
- If the database volume is fresh and you see `relation already exists`, the
  Alembic state table may be out of sync. Connect and inspect:
  ```sh
  docker compose exec postgres psql -U built -d built \
    -c "SELECT version_num FROM alembic_version;"
  ```
- Force a specific migration: `docker compose exec api alembic upgrade <rev>`

### Signature verification errors during federation

- Verify `INSTANCE_DOMAIN` matches the hostname remote instances use to reach
  your API. If behind a reverse proxy, ensure the proxy passes `Host` headers
  correctly.
- Confirm system clocks are in sync (NTP). HTTP Signatures have a narrow
  tolerance for clock skew (±30 s).
- Use `docker compose exec api alembic current` to confirm migrations are
  current (stale migrations can leave the key table empty).

### API returns 500 on startup

The `api` service runs migrations synchronously before starting uvicorn. A slow
Postgres init can cause a brief failure. Wait for the healthcheck to turn green
and check: `docker compose logs --tail=50 api`.

---

## Updating

```sh
git pull
docker compose build
docker compose up -d
```

Migrations are applied automatically on startup. To roll back a migration:

```sh
docker compose exec api alembic downgrade -1
```
