"""Idempotent database seed script safe to re-run on every container boot.

Ensures `student` and `admin` roles exist, optionally creates demo accounts
when `ENABLE_DEMO_ACCOUNTS=true`, commits starter guides, quizzes, and essay
prompts in one transaction, then runs best-effort vector chunk embedding.
"""

import asyncio

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.security import hash_password
from app.modules.auth.models import Role, User
from app.modules.essays.models import EssayPrompt
from app.modules.materials.models import KnowledgeChunk, StudyMaterial
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.services import MaterialService
from app.modules.quizzes.models import Quiz
from scripts.data import MATERIALS_DATA, build_seed_prompts, build_seed_quizzes


async def _ensure_user(session: AsyncSession, email: str, password: str, full_name: str, role_id: int) -> User:
    """Create a seed account only if the email is missing."""
    user = (await session.execute(select(User).where(User.email == email))).scalars().first()
    if user:
        return user
    user = User(email=email, password_hash=hash_password(password), full_name=full_name, role_id=role_id)
    session.add(user)
    return user


async def _seed_roles_and_users(session: AsyncSession) -> int | None:
    """Ensure `student` and `admin` roles exist and optionally seed demo accounts."""
    existing_roles = {role.name: role for role in (await session.execute(select(Role))).scalars().all()}
    for r_name in ("student", "admin"):
        if r_name not in existing_roles:
            role = Role(name=r_name, description=f"{r_name.capitalize()} account role")
            session.add(role)
            existing_roles[r_name] = role
    await session.flush()
    print("  [ok] Roles ready: student, admin")

    if not settings.ENABLE_DEMO_ACCOUNTS:
        print("  [skip] Demo accounts disabled (ENABLE_DEMO_ACCOUNTS=false)")
        return None

    admin_user = await _ensure_user(
        session, "admin@omnitest.com", "AdminPass123!", "OmniTest Administrator", existing_roles["admin"].id
    )
    await _ensure_user(
        session, "student@omnitest.com", "StudentPass123!", "GED SAT Student", existing_roles["student"].id
    )
    await session.flush()
    print("  [ok] Demo users ready: admin@omnitest.com, student@omnitest.com")
    return admin_user.id


async def _seed_materials(session: AsyncSession, admin_id: int | None) -> list[tuple[int, str]]:
    """Insert missing starter guides and return `(id, content)` pairs for any needing chunks."""
    titles = [item["title"] for item in MATERIALS_DATA]
    existing_rows = (
        await session.execute(select(StudyMaterial.id, StudyMaterial.title, StudyMaterial.content).where(StudyMaterial.title.in_(titles)))
    ).all()
    existing_titles = {title for _, title, _ in existing_rows}
    added: list[StudyMaterial] = []
    for item in MATERIALS_DATA:
        if item["title"] not in existing_titles:
            mat = StudyMaterial(**item, created_by=admin_id)
            session.add(mat)
            added.append(mat)
    if added:
        await session.flush()

    existing_ids = [mid for mid, _, _ in existing_rows]
    chunked_ids: set[int] = set()
    if existing_ids:
        chunked_ids = set(
            (await session.execute(select(KnowledgeChunk.material_id).where(KnowledgeChunk.material_id.in_(existing_ids)).group_by(KnowledgeChunk.material_id)))
            .scalars()
            .all()
        )
    print(f"  [ok] Seeded {len(added)} new study material(s) ({len(MATERIALS_DATA)} total checked)")
    unembedded = [(mid, text) for mid, _, text in existing_rows if mid not in chunked_ids]
    return [(mat.id, mat.content) for mat in added] + unembedded


async def _seed_quizzes(session: AsyncSession, admin_id: int | None) -> None:
    """Insert missing starter practice quizzes in one batch."""
    candidates = build_seed_quizzes(admin_id)
    titles = [quiz.title for quiz in candidates]
    existing_titles = set((await session.execute(select(Quiz.title).where(Quiz.title.in_(titles)))).scalars().all())
    to_add = [quiz for quiz in candidates if quiz.title not in existing_titles]
    session.add_all(to_add)
    print(f"  [ok] Seeded {len(to_add)} new quiz(zes) ({len(candidates)} total checked)")


async def _seed_essay_prompts(session: AsyncSession, admin_id: int | None) -> None:
    """Insert missing starter essay prompts in one batch."""
    candidates = build_seed_prompts(admin_id)
    texts = [prompt.prompt_text for prompt in candidates]
    existing_texts = set(
        (await session.execute(select(EssayPrompt.prompt_text).where(EssayPrompt.prompt_text.in_(texts))))
        .scalars()
        .all()
    )
    to_add = [prompt for prompt in candidates if prompt.prompt_text not in existing_texts]
    session.add_all(to_add)
    print(f"  [ok] Seeded {len(to_add)} new essay prompt(s) ({len(candidates)} total checked)")


async def seed() -> None:
    """Commit starter relational data atomically, then embed newly added study materials."""
    print("Starting OmniTest database seeding...")
    try:
        async with AsyncSessionLocal() as session:
            admin_id = await _seed_roles_and_users(session)
            to_embed = await _seed_materials(session, admin_id)
            await _seed_quizzes(session, admin_id)
            await _seed_essay_prompts(session, admin_id)
            await session.commit()

            material_service = MaterialService(MaterialRepository(session))
            for material_id, content in to_embed:
                await material_service.try_ingest_chunks(material_id, content)
    finally:
        await engine.dispose()
    print("OmniTest database seeding completed successfully.")


if __name__ == "__main__":
    asyncio.run(seed())
