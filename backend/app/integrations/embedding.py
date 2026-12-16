"""Provider-agnostic OpenAI-compatible embedding helper backed by `pydantic-ai` `Embedder`."""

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
    """Embed text chunks in stdlib `batched()` slices into normalized `EMBEDDING_DIM`-d vectors."""
    if not texts:
        return []
    embedder = get_embedder()
    results: list[list[float]] = []
    for chunk_slice in batched(texts, EMBEDDING_BATCH_SIZE):
        batch = list(chunk_slice)
        resp = await (embedder.embed_query(batch) if is_query else embedder.embed_documents(batch))
        results.extend(normalize_vector(list(vec)) for vec in resp.embeddings)
    return results


async def embed_query(query: str) -> list[float]:
    """Embed a single search query string into a normalized `EMBEDDING_DIM`-d unit vector."""
    vectors = await embed_texts([query], is_query=True)
    if not vectors:
        raise ValueError("Embedding provider returned no vector for query")
    return vectors[0]
