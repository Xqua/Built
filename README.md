# Built

A federated commons for parametric design. ActivityPub + IPFS, FreeCAD-first.

## Structure

- `backend/` — Python/FastAPI backend, federation protocol, IPFS integration
- `frontend/` — Next.js frontend (coming soon)

## Quick start (backend)

```bash
cd backend
docker compose -f docker-compose.demo.yml up -d
bash scripts/demo-verify.sh
```

## SDK demo

```bash
cd backend/sdk/typescript
npm install && npm run demo
```
