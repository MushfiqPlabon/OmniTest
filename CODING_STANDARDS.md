# OmniTest Engineering & Defense-Grade Coding Standards

Adapted specifically for **Python 3.15** (FastAPI, SQLAlchemy, Pydantic v2, pydantic-ai) and **TypeScript + SolidJS 2.0** from aerospace, automotive, industrial safety, and DoD application security standards. All rules enforce **SOLID, DRY, KISS, YAGNI**, minimal code volume via vetted libraries, and optimal algorithmic/SQL complexity.

---

## 1. Standards Traceability Matrix

| Rule ID | Policy | OmniTest Threshold / Enforcement | Adapted Source Standard(s) |
| :--- | :--- | :--- | :--- |
| **OMNI-01** | Cyclomatic complexity cap | `<= 10` per function (`ruff C901`, `oxlint complexity`) | JSF AV Rule 3 (20 -> 10 for high-level langs), ISO/IEC 5055 |
| **OMNI-02** | Compact single-purpose functions | `<= 50` logical lines (`<= 90` for `.tsx` views), max `<= 35` statements (`ruff PLR0915`), max `<= 5` params (`PLR0913`) | NASA JPL Power of 10 Rule 4, JSF AV Rule 1, IEC TR 61508-3-3 |
| **OMNI-03** | Shallow control flow & early returns | Nesting depth `<= 3` (`oxlint max-depth`), `max-branches <= 10` (`ruff PLR0912`), guard clauses preferred | MISRA C:2025 (relaxed single-return), JPL Rule 1 |
| **OMNI-04** | File modularity & readability | Every handcrafted source file `<= 150` lines (`oxlint eslint/max-lines`, CI standards gate; excl. `__init__.py`, generated `schema.d.ts`) | SRP / ISO/IEC 25010 Maintainability |
| **OMNI-05** | Static typing & zero warnings | **0** `Any`/`any`, **0** undocumented ignore/cast escape hatches (`ruff ANN401`, `ty check`, `oxlint typescript/ban-ts-comment`, `tsc --noEmit`, CI standards gate) | JPL Rule 10, MISRA C:2025 / C++:2023 TC1:2026 |
| **OMNI-06** | Checked returns & no silent drops | `no-floating-promises`, `no-misused-promises`, `await-thenable`; no silent `except: pass` (`ruff S110`, `B`) | JPL Rule 7, MISRA C:2025 Rule 17.7 |
| **OMNI-07** | Exhaustive discriminated branching | Python `match` + `assert_never` / explicit union handling in TS (`noFallthroughCasesInSwitch`) | MISRA C:2025 / AUTOSAR switch rules |
| **OMNI-08** | Zero dead or deactivated code | Unused imports, vars, params, branches, dead indexes rejected (`ruff F401/F841/ARG`, TS `noUnusedLocals/Parameters`, Alembic=ORM parity) | DO-178C Section 6.4.4.3, YAGNI |
| **OMNI-09** | Bounded I/O & optimal complexity | Explicit connect/read timeouts (`httpx2.Timeout`), upload/page size bounds, 1-RTT SQL analytics & sargable predicates, O(1) reactive selection | JPL Rule 2, ISO/IEC 5055 Performance Efficiency |
| **OMNI-10** | Fail-closed security & headers | Argon2id + dummy-hash timing guard, strict `CSP`/`X-Frame-Options: DENY`/`nosniff`, no PII in JWTs, tamper-proof server history, `DOMPurify` + SAST (`ruff S`) | DISA ASD STIG V6, OWASP ASVS 5.0, CWE mapping |
| **OMNI-11** | Structural branch verification | `pytest --cov=app --cov-branch` enforced in CI alongside integration & browser E2E suites | DO-178C, ISO 26262-6 |
| **OMNI-12** | AI-generated & supply-chain parity | All edits pass identical static gates; frozen lockfiles (`uv.lock`, `bun.lock`), `pip-audit`, `bun audit`, CycloneDX SBOM in CI | MISRA C:2025 (AI code), NIST SSDF SP 800-218r1 (v1.2) |

---

## 2. SOLID, DRY, KISS & YAGNI Architecture Mapping

| Principle | How OmniTest Enforces It | Automated / Structural Check |
| :--- | :--- | :--- |
| **S — Single Responsibility** | Backend splits `models`, `schemas`, `repositories`, `services`, and `controllers`; frontend splits `api/`, `lib/`, `state/` hooks, and view components (`PageHeader`, `AdminStudentRow`, `StudentSubmissionTabs`). | `OMNI-02` (`<= 35` Py stmts, `<= 50` `.ts` / `<= 90` `.tsx` fn lines), `OMNI-04` (`<= 150` lines/file) |
| **O — Open/Closed** | Shared `BaseRepository[ModelT]`, `CurriculumCreate/Update/ResponseBase`, `SearchFilterFields`, dispatch maps (`FRAME_HANDLERS`, `COMPARATORS`), and composable UI (`<TabList>`, `<PageHeader>`, `<GlassDialog>`). | Lookup/table-driven handlers keep `C901` / `complexity <= 10` |
| **L — Liskov Substitution** | Module repositories inherit uniform `BaseRepository` contracts; `AppException` subclasses share one RFC-style error handler; `build_openai_provider` swaps OpenAI, compatible endpoints, and `TestModel`. | `ty check`, `tsc --noEmit`, unit/eval fake substitution tests |
| **I — Interface Segregation** | Minimal schemas/props per consumer (`QuestionResponse` hides answers vs. `AttemptResponse`; `MaterialSummaryResponse` omits body markdown; `StudentSummary` `Pick` on `UserResponse`; narrow hooks like `useAsyncAction`). | Zero `Any`/`any` (`ANN401`, `no-explicit-any`), OpenAPI zero-drift diff |
| **D — Dependency Inversion** | FastAPI `Depends(...)` injects services/repositories into controllers; `configureApiAuth` decouples HTTP client from Auth state; unit tests swap in lightweight fakes. *KISS/YAGNI trade-off:* services type-hint concrete repos directly instead of duplicating mirror `typing.Protocol` files for every repository. | Unit & AI eval tests run completely offline without Postgres/LLM APIs |
| **DRY / KISS / YAGNI** | No dead endpoints or legacy fallbacks (`POST /chat`, `ChatRequest.history`, pre-Baseline JS polyfills removed); stdlib & vetted libs (`ky`, `eventsource-parser`, `expr-eval-fork`, `fastapi-filter`, `pydantic-ai`, `ts-fsrs`) replace custom parsers; 1-RTT SQL analytics. | `ruff F401/F841/ARG`, `noUnusedLocals/Parameters`, `pip-audit`, `bun audit` |

---

## 3. Explicit Adaptations & Deliberate Omissions (KISS/YAGNI)

- **No static-only memory rule (JPL Rule 3 / JSF):** Replaced in GC runtimes by transaction release before slow AI/Argon2 work, bounded chunking/pagination, and LRU caps on IndexedDB offline caches.
- **No 2 runtime `assert`s per function (JPL Rule 5):** Python strips `assert` under `-O`. Enforced instead at trust boundaries via strict Pydantic v2 (`MISSING`, `Annotated` constraints) and static type checkers (`ty`, `tsc`, `oxlint-tsgolint`).
- **No single-exit-point rule (legacy MISRA C:2012):** Explicitly disapplied per **MISRA C:2025**; early returns keep nesting shallow (`<= 3`).
- **AI-output safety:** LLM tool calls execute strictly with server-bound `RunContext[int]` user IDs, clamped rubric bounds, and Pydantic output validation before persistence.

---

## 4. Deviation Register

Every `# noqa` or `oxlint-disable` annotation is prohibited unless documented below with scope, reason, and mitigation:

| ID | File / Scope | Rule | Justification & Mitigation |
| :--- | :--- | :--- | :--- |
| **DEV-01** | `backend/app/modules/**/controllers.py` | `B008` | FastAPI `Depends(...)` markers live in signature defaults (standard FastAPI pattern alongside `Annotated[..., Depends(...)]`). |
| **DEV-02** | `backend/app/core/exceptions.py`, `auth/`, `materials/`, `chat/`, `quizzes/`, `essays/` | `ARG001` (unused `request` in FastAPI exception handlers only if needed, or prefix `_request`) | Where framework callback signatures require `request: Request`, prefix `_request` so zero suppressions are needed. |
| **DEV-03** | `backend/app/modules/analytics/*.py` | `S608` | Cohort vs student SQL builders interpolate only hardcoded internal SQL clauses — zero user input, all user params bound via `:uid`. |
| **DEV-04** | `backend/app/modules/*/schemas.py` | `RUF012` | `fastapi-filter`'s `Filter.Constants.search_model_fields` is typed as `list[str]` upstream, forbidding `ClassVar` without LSP type errors. |
