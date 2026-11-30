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
    buf: list[str] = []
    buf_len = 0

    for raw_piece in pieces:
        piece = raw_piece.strip()
        if not piece:
            continue
        added_len = len(piece) + (1 if buf else 0)
        if buf_len + added_len <= chunk_size:
            buf.append(piece)
            buf_len += added_len
            continue

        if buf:
            finished = " ".join(buf)
            chunks.append(finished)
            tail = finished[-chunk_overlap:].lstrip() if chunk_overlap > 0 else ""
            if tail and len(tail) + 1 + len(piece) <= chunk_size:
                buf = [tail, piece]
                buf_len = len(tail) + 1 + len(piece)
                continue

        buf = [piece]
        buf_len = len(piece)

    if buf:
        chunks.append(" ".join(buf))
    return chunks


def calculate_percentage(score: int | float, max_score: int | float) -> float:
    """Convert raw `score / max_score` to a rounded percentage without zero-division."""
    if max_score <= 0:
        return 0.0
    return round((float(score) / float(max_score)) * 100.0, 1)
