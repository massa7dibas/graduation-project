import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ExamExperience from "../../components/ExamExperience";
import api from "../../services/api";

function parseJsonValue(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "object") return value;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function buildPreviewQuestion(question) {
  const parsedOptions = parseJsonValue(question.options_json, []);

  return {
    id: question.id,
    question_type: question.question_type,
    question_text: question.question_text,
    points: Number(question.points || 1),
    options: parsedOptions,
    explanation: question.explanation || "",
    visible_test_cases: parseJsonValue(question.visible_test_cases_json, []),
  };
}

function TrainerExamPreviewPage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadPreview() {
      setError("");

      try {
        const examsResponse = await api.get("/trainers/company-exams");
        const matchedExam = (examsResponse.data.exams || []).find((item) => Number(item.id) === Number(examId));

        if (!matchedExam) {
          setError("Exam not found");
          return;
        }

        setExam(matchedExam);

        const questionsResponse = await api.get(`/trainers/company-exams/${examId}/questions`);
        setQuestions((questionsResponse.data.questions || []).map(buildPreviewQuestion));
      } catch (err) {
        if (err.response?.status === 403) {
          navigate("/trainers", { replace: true });
          return;
        }

        setError(err.response?.data?.message || "Failed to load exam preview");
      }
    }

    loadPreview();
  }, [examId, navigate]);

  const details = useMemo(() => {
    if (!exam) return null;

    return (
      <>
        <p>Scheduled: {exam.scheduled_at ? new Date(exam.scheduled_at).toLocaleString() : "-"}</p>
        <p>Duration: {exam.duration_minutes || "-"} minutes</p>
        <p>Passing score: {exam.pass_score || "-"}</p>
        <p>Overview: {exam.overview_text || "-"}</p>
        <p>Sections: {(exam.topics || []).join(", ") || "-"}</p>
      </>
    );
  }, [exam]);

  return (
    <ExamExperience
      key={`preview-${examId}-${exam?.duration_minutes || 0}-${questions.length}`}
      title={exam?.title || "Exam Preview"}
      subtitle="Trainer preview using the same exam experience as the trainee"
      details={details}
      durationMinutes={exam?.duration_minutes || 0}
      questions={questions}
      answers={answers}
      setAnswers={setAnswers}
      attempt={null}
      onSubmit={(event) => event.preventDefault()}
      error={error}
      backTo="/trainer-exams"
      backLabel="Exit preview"
      previewMode
      allowBackNavigation={exam?.allow_back_navigation !== false}
    />
  );
}

export default TrainerExamPreviewPage;
