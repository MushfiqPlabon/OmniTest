"""Shared pure utility helpers for vector normalization, text chunking, and score math."""

import math
from collections.abc import Sequence

from app.core.constants import CHUNK_OVERLAP, CHUNK_SIZE, EMBEDDING_DIM

_SEPARATORS = ("\n\n", "\n", ". ", " ")


def _l2_norm(values: Sequence[float]) -> float:
    """Compute Euclidean length of a vector, returning 1.0 for zero vectors."""
    sq_sum = 0.0
    for val in values:
        sq_sum += val * val
    return math.sqrt(sq_sum) or 1.0


def normalize_vector(raw_values: Sequence[float]) -> list[float]:
    """L2-normalize an embedding vector and fail fast if its dimension mismatches `EMBEDDING_DIM`."""
    if len(raw_values) != EMBEDDING_DIM:
        raise ValueError(f"Expected {EMBEDDING_DIM}-dimensional embedding vector, got {len(raw_values)}")
    norm = _l2_norm(raw_values)
    return [float(x) / norm for x in raw_values]


def _split_segment(text: str, chunk_size: int, separators: tuple[str, ...]) -> list[str]:
    """Break one oversized segment along natural boundaries without cutting words mid-token."""
    if len(text) <= chunk_size:
        return [text]
    if not separators:
        return [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]

    sep, rest = separators[0], separators[1:]
    parts = [p for p in text.split(sep) if p]
    if len(parts) == 1:
        return _split_segment(text, chunk_size, rest)

    pieces: list[str] = []
    for part in parts:
        pieces.extend(_split_segment(part, chunk_size, rest))
    return pieces


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, chunk_overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Split study material text into overlapping chunks without external splitter libraries.

    Why this exists: Keeps math formulas and sentences intact near boundaries (`overlap` chars
    carried into the next chunk) using plain Python string splitting.
    """
    cleaned = text.strip()
    if not cleaned:
        return []

    pieces = _split_segment(cleaned, chunk_size, _SEPARATORS)
    chunks: list[str] = []
    current = ""

    for piece in pieces:
        candidate = f"{current} {piece}".strip() if current else piece
        if len(candidate) <= chunk_size:
            current = candidate
            continue
        if current:
            chunks.append(current)
            tail = current[-chunk_overlap:].lstrip() if chunk_overlap > 0 else ""
            current = f"{tail} {piece}".strip() if tail and len(tail) + 1 + len(piece) <= chunk_size else piece
        else:
            current = piece

    if current:
        chunks.append(current)
    return chunks


def calculate_percentage(score: int | float, max_score: int | float) -> float:
    """Convert raw `score / max_score` to a rounded percentage without zero-division."""
    if max_score <= 0:
        return 0.0
    return round((float(score) / float(max_score)) * 100.0, 1)


def average_percentage(pairs: Sequence[tuple[int | float, int | float]]) -> float:
    """Compute the mean percentage across `(score, max_score)` pairs."""
    if not pairs:
        return 0.0
    total = 0.0
    for score, max_score in pairs:
        total += calculate_percentage(score, max_score)
    return round(total / len(pairs), 1)
