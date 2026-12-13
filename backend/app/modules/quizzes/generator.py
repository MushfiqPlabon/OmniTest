"""AI practice quiz generation helper backed by Gemini structured JSON output."""

from app.integrations.llm.structured import generate_structured
from app.integrations.llm.tools import GenerateQuizArgs
from app.modules.quizzes.grading import normalize_mcq_answer
from app.modules.quizzes.schemas import QuestionCreate


async def generate_quiz_questions(args: GenerateQuizArgs) -> list[QuestionCreate]:
    """Generate and normalize a validated list of practice questions via Gemini."""
    prompt = (
        f"Generate {args.num_questions} {args.difficulty} {args.question_type} questions "
        f"about {args.topic} ({args.subject}).\n"
        "Return ONLY a JSON array of question objects. Each object must have: "
        "type (mcq|fill_blank|short_answer), prompt (string), options (array|null), "
        "correct_answer (string), explanation (string), order_num (int). "
        "For mcq, provide 4 options labeled A-D and set correct_answer to a single letter A-D."
    )
    questions = await generate_structured(prompt, list[QuestionCreate])
    if not questions:
        raise ValueError("Gemini generated no practice questions")
    for item in questions:
        if item.type == "mcq":
            item.correct_answer = normalize_mcq_answer(item.correct_answer)
    return questions
