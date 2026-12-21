# OmniTest

Full-stack GED & Digital SAT AI preparation platform powered by **FastAPI**, **PostgreSQL 19** (`pgvector` HNSW + `pg_trgm` GIN + full-text RRF), **Pydantic AI** (provider-agnostic OpenAI-compatible chat, SSE streaming, structured outputs, fallback models, and embeddings), **FastMCP**, and a **SolidJS 2.0 + Tailwind v4 PWA** frontend.

## Live Deployment

- **Frontend (Netlify):** https://omnitest-ai.netlify.app/
- **Backend API (Vercel):** https://omnitest-api.vercel.app/
- **API Docs (Swagger):** https://omnitest-api.vercel.app/docs
- **Health Check:** https://omnitest-api.vercel.app/api/v1/health
- **MCP Endpoint:** https://omnitest-api.vercel.app/mcp

### Demo Accounts

Seeded when `ENABLE_DEMO_ACCOUNTS=true` (see [bootstrap.py](backend/scripts/bootstrap.py)):

| Role | Plan | Email | Password |
| :--- | :--- | :--- | :--- |
| `admin` | `unlimited` | `admin@omnitest.com` | `AdminPass123!` |
| `student` | `free` | `student@omnitest.com` | `StudentPass123!` |

## Architecture Highlights

- **Provider-Agnostic AI Gateway ([ai.py](backend/app/integrations/ai.py), [embedding.py](backend/app/integrations/embedding.py)):** Uses `pydantic-ai` (`OpenAIChatModel`, `OpenAIEmbeddingModel`, `FallbackModel`) so any OpenAI-compatible provider (OpenAI, Gemini OpenAI compat, OpenRouter, Ollama, vLLM) works via env vars without code changes.
- **Real-Time SSE Tutor Streaming ([controllers.py](backend/app/modules/chat/controllers.py), [chatStream.ts](frontend/src/lib/chatStream.ts)):** Streams token deltas, active tool-call telemetry, source citations, and persisted session metadata over `POST /api/v1/chat/stream`.
- **Hybrid RAG ([repositories.py](backend/app/modules/materials/repositories.py)):** Combines `pgvector` HNSW cosine similarity with PostgreSQL `tsvector` lexical ranking via SQL Reciprocal Rank Fusion (RRF) in one query round-trip.
- **SQL-Native Analytics & Keyset Paging ([queries.py](backend/app/modules/analytics/queries.py), [queries_shared.py](backend/app/modules/analytics/queries_shared.py)):** Computes percentiles (`PERCENTILE_CONT`), standard deviation, regression pace forecasts (`REGR_SLOPE`), `width_bucket` histograms, and gaps-and-islands streaks inside PostgreSQL 19 CTEs.
- **End-to-End Enforced Types:** Backend checked with `ty` (`0` `Any`, `0` `# type: ignore`) → OpenAPI → [schema.d.ts](frontend/src/api/schema.d.ts) → TypeScript 7 (`strict`, `noUncheckedIndexedAccess`, `tsc --noEmit`).

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and configure `LLM_API_KEY` (and optional `LLM_BASE_URL` / `LLM_MODEL` / `EMBEDDING_MODEL` / `LLM_FALLBACK_MODEL`).
2. Build and start PostgreSQL 19, FastAPI (`alembic upgrade head && python -m scripts.bootstrap`), and Nginx + SolidJS frontend:
   ```bash
   docker compose up --build -d
   ```
3. Open:
   - **Web App:** `http://localhost:5173`
   - **API Docs (Swagger):** `http://localhost:8000/docs`
   - **Health Check:** `http://localhost:8000/api/v1/health`
   - **MCP Endpoint:** `http://localhost:8000/mcp`

## Local Verification Commands

```bash
# Backend: static types, unit tests, and deterministic AI evals
cd backend
uv run ty check
SECRET_KEY=dev-secret-key-at-least-32-chars-long LLM_API_KEY=test-key uv run pytest -v

# Backend: live integration suite against local Docker stack
HTTP_PROXY="" http_proxy="" LIVE_API_URL=http://localhost:8000 uv run pytest tests/integration -v

# Frontend: strict typecheck + production bundle
cd ../frontend
bun run build
```
