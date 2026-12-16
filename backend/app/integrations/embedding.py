"""Provider-agnostic OpenAI-compatible embedding helper backed by `pydantic-ai` `Embedder`."""

import asyncio
from collections.abc import Sequence
from itertools import batched

from pydantic_ai import Embedder
from pydantic_ai.embeddings.openai import OpenAIEmbeddingModel
from pydantic_ai.providers.openai import OpenAIProvider

from app.core.config import settings
from app.core.constants import EMBEDDING_BATCH_SIZE, EMBEDDING_DIM
from app.core.utils import normalize_vector
from app.integrations.ai import loop_cached


@loop_cached
def get_embedder() -> Embedder:
    """Return a cached `Embedder` pointing at the configured OpenAI-compatible endpoint."""
    base_url = settings.EMBEDDING_BASE_URL or settings.LLM_BASE_URL
    api_key = settings.EMBEDDING_API_KEY or settings.LLM_API_KEY
    model = OpenAIEmbeddingModel(
        settings.EMBEDDING_MODEL,
        provider=OpenAIProvider(base_url=base_url or None, api_key=api_key),
    )
    return Embedder(model, settings={"dimensions": EMBEDDING_DIM})


async def embed_texts(texts: Sequence[str], *, is_query: bool = False) -> list[list[float]]:
    """Embed text chunks in concurrent `batched()` slices into normalized `EMBEDDING_DIM`-d vectors."""
    if not texts:
        return []
    embedder = get_embedder()
    batches = [list(chunk_slice) for chunk_slice in batched(texts, EMBEDDING_BATCH_SIZE)]
    sem = asyncio.Semaphore(4)

    async def _embed_one(batch: list[str]) -> list[list[float]]:
        async with sem:
            resp = await (embedder.embed_query(batch) if is_query else embedder.embed_documents(batch))
            return [normalize_vector(vec) for vec in resp.embeddings]

    if len(batches) == 1:
        return await _embed_one(batches[0])
    groups = await asyncio.gather(*(_embed_one(b) for b in batches))
    return [vec for group in groups for vec in group]


async def embed_query(query: str) -> list[float]:
    """Embed a single search query string into a normalized `EMBEDDING_DIM`-d unit vector."""
    vectors = await embed_texts([query], is_query=True)
    if not vectors:
        raise ValueError("Embedding provider returned no vector for query")
    return vectors[0]
