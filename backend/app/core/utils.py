"""Shared pure utility helpers for vector normalization, text chunking, and score math."""

import math
from collections.abc import Sequence

from app.core.constants import CHUNK_OVERLAP, CHUNK_SIZE, EMBEDDING_DIM


def normalize_vector(raw_values: Sequence[float]) -> list[float]:
    """L2-normalize an embedding vector in O(d) time and check `EMBEDDING_DIM`."""
    if len(raw_values) != EMBEDDING_DIM:
        raise ValueError(f"Expected {EMBEDDING_DIM}-dimensional embedding vector, got {len(raw_values)}")
    norm = math.hypot(*raw_values)
    inv = 1.0 / norm if norm else 1.0
    return [x * inv for x in raw_values]


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, chunk_overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Split text into overlapping chunks along spaces or newlines in O(n) time."""
    text = text.strip()
    if not text:
        return []
    overlap = min(chunk_overlap, chunk_size - 1) if chunk_size > 1 else 0
    chunks: list[str] = []
    start, n = 0, len(text)
    while start < n:
        end = min(start + chunk_size, n)
        if end < n:
            sp = text.rfind(" ", start, end)
            split_at = max(sp, text.rfind("\n", max(sp, start), end))
            if split_at > start + overlap:
                end = split_at
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= n:
            break
        start = max(start + 1, end - overlap)
    return chunks


def calculate_percentage(score: int | float, max_score: int | float) -> float:
    """Convert raw `score / max_score` to a rounded percentage without zero-division."""
    if max_score <= 0:
        return 0.0
    return round((float(score) / float(max_score)) * 100.0, 1)
