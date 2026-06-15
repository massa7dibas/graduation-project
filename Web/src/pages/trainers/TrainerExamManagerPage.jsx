import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api";
import { requestSecureFullscreen } from "../../services/secureExam";

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

function TrainerExamManagerPage() {
  const navigate = useNavigate();
  const [exams, setExams] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [examForm, setExamForm] = useState({
    title: "",
    examType: "coding",
    scheduledAt: "",
    durationMinutes: 60,
    overviewText: "",
    topics: "",
    allowBackNavigation: true,
  });

  const companyExam = useMemo(() => exams[0] || null, [exams]);

  async function loadExams() {
    try {
      const response = await api.get("/trainers/company-exams");
      setExams(response.data.exams || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load exam");
      if (err.response?.status === 403) {
        navigate("/trainers", { replace: true });
      }
    }
  }

  async function loadQuestions(examId) {
    if (!examId) {
      setQuestions([]);
      return;
    }

    try {
      const response = await api.get(`/trainers/company-exams/${examId}/questions`);
      setQuestions(response.data.questions || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load questions");
    }
  }

  useEffect(() => {
    loadExams();
  }, []);

  useEffect(() => {
    loadQuestions(companyExam?.id);
  }, [companyExam?.id]);

  useEffect(() => {
    if (!companyExam) return;

    const formattedDate = companyExam.scheduled_at
      ? new Date(companyExam.scheduled_at).toISOString().slice(0, 16)
      : "";

    setExamForm({
      title: companyExam.title || "",
      examType: companyExam.exam_type || "coding",
      scheduledAt: formattedDate,
      durationMinutes: companyExam.duration_minutes || 60,
      overviewText: companyExam.overview_text || "",
      topics: (companyExam.topics || []).join("\n"),
      allowBackNavigation: companyExam.allow_back_navigation !== false,
    });
  }, [companyExam]);

  async function handleDeleteQuestion(questionId) {
    try {
      await api.delete(`/trainers/questions/${questionId}`);
      loadQuestions(companyExam?.id);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to delete question");
    }
  }

  async function handleUpdateExam(event) {
    event.preventDefault();
    if (!companyExam?.id) return;

    setError("");
    setMessage("");

    try {
      await api.put(`/trainers/company-exams/${companyExam.id}`, examForm);
      setMessage("Exam details updated");
      loadExams();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update exam");
    }
  }

  return (
    <section>
      <div className="row-between">
        <h2>Company Exam Questions</h2>
        {companyExam ? (
          <div className="auth-links">
            <button
              type="button"
              onClick={async () => {
                await requestSecureFullscreen();
                navigate(`/trainer-exam-preview/${companyExam.id}`);
              }}
            >
              Preview exam
            </button>
            <Link className="plus-link" to={`/trainer-exams/questions/new?examId=${companyExam.id}`}>
              +
            </Link>
          </div>
        ) : null}
      </div>

      {companyExam ? (
        <p>Exam: {companyExam.title} ({companyExam.exam_type}) | Scheduled: {formatDate(companyExam.scheduled_at)}</p>
      ) : (
        <p>Preparing company exam...</p>
      )}

      {companyExam ? (
        <article className="panel">
          <h3>Exam Setup</h3>
          <form className="auth-form" onSubmit={handleUpdateExam}>
            <label className="auth-field">
              <span>Exam Title</span>
              <input
                value={examForm.title}
                onChange={(e) => setExamForm((prev) => ({ ...prev, title: e.target.value }))}
                required
              />
            </label>

            <label className="auth-field">
              <span>Exam Type</span>
              <select
                value={examForm.examType}
                onChange={(e) => setExamForm((prev) => ({ ...prev, examType: e.target.value }))}
              >
                <option value="coding">Coding</option>
                <option value="mcq">MCQ</option>
                <option value="theory">Theory</option>
                <option value="proctored">Proctored</option>
              </select>
            </label>

            <label className="auth-field">
              <span>Scheduled At</span>
              <input
                type="datetime-local"
                value={examForm.scheduledAt}
                onChange={(e) => setExamForm((prev) => ({ ...prev, scheduledAt: e.target.value }))}
                required
              />
            </label>

            <label className="auth-field">
              <span>Duration Minutes</span>
              <input
                type="number"
                min="15"
                value={examForm.durationMinutes}
                onChange={(e) => setExamForm((prev) => ({ ...prev, durationMinutes: e.target.value }))}
                required
              />
            </label>

            <label className="auth-field">
              <span>Simple Exam Details</span>
              <textarea
                className="text-area"
                value={examForm.overviewText}
                onChange={(e) => setExamForm((prev) => ({ ...prev, overviewText: e.target.value }))}
                placeholder="Short description for HR email and trainee page"
              />
            </label>

            <label className="auth-field">
              <span>Exam Sections</span>
              <textarea
                className="text-area"
                value={examForm.topics}
                onChange={(e) => setExamForm((prev) => ({ ...prev, topics: e.target.value }))}
                placeholder={"One section per line\nSQL\nOOP\nData Structure"}
              />
            </label>

            <label className="auth-field">
              <span>Question Navigation</span>
              <select
                value={examForm.allowBackNavigation ? "free" : "forward_only"}
                onChange={(e) =>
                  setExamForm((prev) => ({
                    ...prev,
                    allowBackNavigation: e.target.value === "free",
                  }))
                }
              >
                <option value="free">Allow previous and next</option>
                <option value="forward_only">Next only</option>
              </select>
            </label>

            <button type="submit">Save exam details</button>
          </form>
        </article>
      ) : null}

      {companyExam ? (
        <article className="panel">
          <div className="table">
            <div className="table-head six-cols">
              <span>ID</span>
              <span>Type</span>
              <span>Points</span>
              <span>Question</span>
              <span>Answer</span>
              <span>Action</span>
            </div>
            {questions.map((q) => {
              const meta = `Added by: ${q.created_by_trainer_name || "-"}\nCreated: ${formatDate(
                q.created_at
              )}\nUpdated: ${formatDate(q.updated_at)}`;

              return (
                <div className="table-row six-cols" key={q.id}>
                  <span>{q.id}</span>
                  <span>{q.question_type}</span>
                  <span>{q.points || 1}</span>
                  <span>
                    {q.question_text}{" "}
                    <span className="question-meta-icon" title={meta}>
                      !
                    </span>
                  </span>
                  <span>{q.correct_answer_text || "-"}</span>
                  <span>
                    <Link to={`/trainer-exams/questions/new?examId=${companyExam.id}&questionId=${q.id}`}>
                      Edit
                    </Link>{" "}
                    <button type="button" onClick={() => handleDeleteQuestion(q.id)}>
                      Delete
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </article>
      ) : null}

      {message ? <p className="success-text">{message}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}
    </section>
  );
}

export default TrainerExamManagerPage;
