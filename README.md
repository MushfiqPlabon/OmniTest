# OmniTest (Unified Monorepo — `experiment`)

Full-stack local experimentation setup combining the **FastAPI + pgvector + FastMCP backend** (`backend/`) and **SolidJS 2.0 + Tailwind v4 SPA** (`frontend/`) behind one `docker-compose.yml`.

## Quick Start (Docker Compose)

1. Ensure `.env` exists at the repo root with your `GEMINI_API_KEY` (copy `.env.example` if starting fresh).
2. Build and launch all three services (`postgres`, `backend`, `frontend`):
   ```bash
   docker compose up -d --build
   ```
3. Open:
   - **Web App:** `http://localhost:5173` (Nginx serves the built SPA and proxies `/api/*` + `/mcp` to `backend:8000`)
   - **API Docs (Swagger):** `http://localhost:8000/docs`
   - **Health Check:** `http://localhost:8000/api/v1/health`
   - **MCP HTTP Endpoint:** `http://localhost:8000/mcp`
4. Stop the stack when done:
   ```bash
   docker compose down
   ```

## Optional: Local Frontend HMR Against Docker Backend

Keep `postgres` + `backend` running in Docker (`docker compose up -d postgres backend`) and run Vite with hot-module reload:

```bash
cd frontend
VITE_DEV_PROXY_TARGET=http://localhost:8000 bun run dev
```

## Layout

- `backend/` — FastAPI application, Alembic migrations, `scripts/seed.py`, `scripts/ingest.py`, unit & integration tests
- `frontend/` — SolidJS 2.0 SPA, Nginx config (`nginx.conf`), production `Dockerfile`
- `docker-compose.yml` — Orchestrates `pgvector/pgvector:pg19`, `backend`, and `frontend`
