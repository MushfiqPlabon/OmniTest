"""Starter curriculum data builders and markdown guide loader for `scripts/bootstrap.py`."""

from pathlib import Path

from scripts.data.materials import MATERIALS_DATA
from scripts.data.prompts import build_seed_prompts
from scripts.data.quizzes import build_seed_quizzes

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "materials"


def _infer_subject(stem: str) -> str:
    """Guess a subject slug from a markdown filename like `ged_math_fractions.md`."""
    if "math" in stem:
        return "math"
    if "grammar" in stem or "writing" in stem:
        return "writing"
    return "general"


def load_markdown_materials() -> list[dict[str, str]]:
    """Load starter `.md` study files from `data/materials/` if present."""
    if not DATA_DIR.exists():
        return []
    docs: list[dict[str, str]] = []
    for file_path in sorted(DATA_DIR.glob("*.md")):
        content = file_path.read_text(encoding="utf-8").strip()
        if not content:
            continue
        title = content.partition("\n")[0].replace("#", "").strip() or file_path.stem
        docs.append(
            {
                "title": title,
                "subject": _infer_subject(file_path.stem),
                "topic": file_path.stem.replace("_", " "),
                "difficulty": "medium",
                "content": content,
                "source": file_path.name,
            }
        )
    return docs


__all__ = ["MATERIALS_DATA", "build_seed_prompts", "build_seed_quizzes", "load_markdown_materials"]
