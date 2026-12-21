"""Unit tests for quiz grading logic, anti-cheating checks, and hidden explanations."""

import pytest
from pydantic import ValidationError

from app.modules.quizzes.grading import grade_quiz_attempt, normalize_mcq_answer
from app.modules.quizzes.models import Question, Quiz
from app.modules.quizzes.schemas import AttemptCreate, QuestionCreate, QuestionResponse, QuizCreate


def _sample_quiz() -> Quiz:
    q1 = Question(
        id=1,
        quiz_id=10,
        type="mcq",
        prompt="What is 2 + 2?",
        options=["A. 3", "B. 4", "C. 5", "D. 6"],
        correct_answer="B",
        explanation="2 + 2 = 4",
        order_num=1,
    )
    q2 = Question(
        id=2,
        quiz_id=10,
        type="short_answer",
        prompt="Capital of France?",
        options=None,
        correct_answer="Paris",
        explanation="Paris is the capital of France.",
        order_num=2,
    )
    return Quiz(id=10, title="Sample", subject="math", topic="basics", difficulty="easy", questions=[q1, q2])


def test_question_response_hides_correct_answer_and_explanation():
    fields = set(QuestionResponse.model_fields.keys())
    assert "correct_answer" not in fields
    assert "explanation" not in fields


def test_attempt_create_and_quiz_create_validation():
    with pytest.raises(ValidationError, match="integer string"):
        AttemptCreate(answers={"abc": "A"})
    with pytest.raises(ValidationError, match="Duplicate"):
        AttemptCreate(answers={"1": "A", " 1 ": "B"})
    normalized = AttemptCreate(answers={" 01 ": "B"})
    assert normalized.answers == {"1": "B"}
    with pytest.raises(ValidationError):
        QuizCreate(title="Empty Quiz", subject="math", topic="algebra", questions=[])


def test_duplicate_question_keys_cannot_inflate_score():
    quiz = _sample_quiz()
    score, max_score, pct, fb, details = grade_quiz_attempt(quiz, {"1": "B", "01": "B", " 1 ": "B"})
    assert score == 1
    assert max_score == 2
    assert pct == 50.0
    assert "Review missed" in fb
    # Unanswered question 2 still appears in details
    assert len(details) == 2
    assert details[1].question_id == 2
    assert details[1].student_answer == ""
    assert details[1].is_correct is False


def test_short_answer_whitespace_punctuation_and_full_score_feedback():
    quiz = _sample_quiz()
    score, max_score, pct, fb, _ = grade_quiz_attempt(quiz, {"1": "B", "2": "  paris. "})
    assert score == 2
    assert max_score == 2
    assert pct == 100.0
    assert "Excellent" in fb


def test_mcq_number_normalization():
    assert normalize_mcq_answer("2") == "B"
    assert normalize_mcq_answer(" c ") == "C"
    assert normalize_mcq_answer("A. 2") == "A"
    assert normalize_mcq_answer("B) four") == "B"

    q = QuestionCreate(prompt="What is 1+1?", correct_answer="2")
    assert q.order_num is None
