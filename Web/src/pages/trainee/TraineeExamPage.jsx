import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import ExamExperience from "../../components/ExamExperience";
import api from "../../services/api";
import { exitSecureFullscreen } from "../../services/secureExam";

function getExamSessionStorageKey(examId) {
  return `exam_session_${examId}`;
}

function formatDurationFromSeconds(totalSeconds) {
  const safeSeconds = Math.max(Number(totalSeconds || 0), 0);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function TraineeExamPage() {
  const { examId } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  const [payload, setPayload] = useState({ invitation: null, questions: [], attempt: null });
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [examSessionToken, setExamSessionToken] = useState("");

  useEffect(() => {
    async function loadExam() {
      setError("");
      try {
        const response = await api.get(`/trainees/exams/${examId}/access`, {
          params: {
            ...(token ? { token } : {}),
            ...(sessionStorage.getItem(getExamSessionStorageKey(examId))
              ? { examSessionToken: sessionStorage.getItem(getExamSessionStorageKey(examId)) }
              : {}),
          },
        });

        setPayload(response.data);
        setExamSessionToken(response.data.examSessionToken || "");
        if (response.data.examSessionToken) {
          sessionStorage.setItem(getExamSessionStorageKey(examId), response.data.examSessionToken);
        }
        const initialAnswers = {};
        (response.data.attempt?.answers || []).forEach((item) => {
          initialAnswers[item.questionId] = item.answer;
        });
        setAnswers(initialAnswers);
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load exam");
      }
    }

    loadExam();
  }, [examId, token]);

  async function handleSubmit(event) {
    event?.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const formattedAnswers = payload.questions.map((question) => ({
        questionId: question.id,
        answer: answers[question.id] || "",
      }));

      const response = await api.post(`/trainees/exams/${examId}/attempts`, {
        answers: formattedAnswers,
        examSessionToken,
      });

      setPayload((prev) => ({ ...prev, attempt: response.data.attempt }));
      setSuccess(
        response.data.attempt.status === "under_review"
          ? "Exam submitted and is now under review."
          : `Exam submitted. Score: ${response.data.attempt.score}`
      );
      sessionStorage.removeItem(getExamSessionStorageKey(examId));
      await exitSecureFullscreen();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to submit exam");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRunCodeTests(question, sourceCode) {
    const response = await api.post(`/trainees/exams/${examId}/questions/${question.id}/run-tests`, {
      sourceCode,
      examSessionToken,
    });

    return response.data.results;
  }

  const invitation = payload.invitation;
  const attempt = payload.attempt;

  const details = useMemo(() => {
    if (!invitation) return null;

    return (
      <>
        <p>Scheduled: {new Date(invitation.scheduled_at).toLocaleString()}</p>
        <p>Duration: {invitation.duration_minutes} minutes</p>
        <p>Passing score: {invitation.pass_score}</p>
        <p>Sections: {(invitation.topics || []).join(", ") || "-"}</p>
      </>
    );
  }, [invitation]);

  const resultDetails = useMemo(() => {
    if (!attempt?.submitted_at || !invitation?.exam_started_at) return null;

    const startedAt = new Date(invitation.exam_started_at).getTime();
    const submittedAt = new Date(attempt.submitted_at).getTime();
    const spentSeconds = Math.max(Math.floor((submittedAt - startedAt) / 1000), 0);

    return <p>Time spent: {formatDurationFromSeconds(spentSeconds)}</p>;
  }, [attempt, invitation]);

  return (
    <ExamExperience
      key={`${examId}-${invitation?.duration_minutes || 0}-${attempt?.id || "pending"}`}
      title={invitation?.exam_title || "Exam"}
      subtitle={invitation ? `${invitation.company_name || "-"} | HR: ${invitation.hr_name || "-"}` : ""}
      details={details}
      durationMinutes={invitation?.duration_minutes || 0}
      questions={payload.questions}
      answers={answers}
      setAnswers={setAnswers}
      attempt={attempt}
      resultDetails={resultDetails}
      onSubmit={handleSubmit}
      onRunCodeTests={handleRunCodeTests}
      submitting={submitting}
      success={success}
      error={error}
      backTo="/my-exams"
      backLabel="Back to exams"
      allowBackNavigation={invitation?.allow_back_navigation !== false}
      showExitButton={false}
    />
  );
}

export default TraineeExamPage;
