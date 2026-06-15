import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "../../services/api";

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

function renderQuestionPrompt(question) {
  const options = question.options;
  const meta = options && !Array.isArray(options) ? options : {};

  if (question.question_type === "fill_blank") {
    return `${meta.beforeText || ""} _____ ${meta.afterText || ""}`.trim();
  }

  if (question.question_type === "logic_scenario") {
    return meta.question || question.question_text;
  }

  if (question.question_type === "code_analysis" || question.question_type === "debugging") {
    return meta.prompt || question.question_text;
  }

  return question.question_text;
}

function TrainerExamReviewDetailsPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const [payload, setPayload] = useState({ attempt: null, manualQuestions: [] });
  const [reviewDraft, setReviewDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAttempt() {
      setError("");

      try {
        const response = await api.get(`/trainers/reviewable-exams/${attemptId}`);
        if (!active) return;

        const manualQuestions = response.data.manualQuestions || [];
        setPayload({
          attempt: response.data.attempt || null,
          manualQuestions,
        });

        const nextDraft = {};
        manualQuestions.forEach((question) => {
          nextDraft[question.id] = {
            awardedPoints:
              question.review?.awarded_points !== undefined && question.review?.awarded_points !== null
                ? String(question.review.awarded_points)
                : "",
            feedback: question.review?.feedback || "",
          };
        });
        setReviewDraft(nextDraft);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load exam review details.");
        if ([403, 404].includes(err.response?.status)) {
          navigate("/trainer-reviews", { replace: true });
        }
      }
    }

    loadAttempt();
    return () => {
      active = false;
    };
  }, [attemptId, navigate]);

  const stats = useMemo(() => {
    const attempt = payload.attempt;
    if (!attempt) return null;

    const autoEarned = Number(attempt.auto_earned_points || 0);
    const autoTotal = Number(attempt.auto_total_points || 0);
    const manualTotal = Number(attempt.manual_total_points || 0);

    return {
      autoEarned,
      autoTotal,
      manualTotal,
    };
  }, [payload.attempt]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving || !payload.manualQuestions.length) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const reviews = payload.manualQuestions.map((question) => ({
        questionId: question.id,
        awardedPoints: Number(reviewDraft[question.id]?.awardedPoints || 0),
        feedback: reviewDraft[question.id]?.feedback || "",
      }));

      await api.post(`/trainers/reviewable-exams/${attemptId}/review`, { reviews });
      navigate("/trainer-reviews", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Failed to submit review.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div className="row-between">
        <div>
          <h2>Review Exam Attempt</h2>
          <p>Score the manual-review questions and finalize the attempt.</p>
        </div>
        <Link to="/trainer-reviews">Back to review queue</Link>
      </div>

      {error ? <p className="error-text">{error}</p> : null}

      {payload.attempt ? (
        <article className="panel">
          <h3>{payload.attempt.exam_title}</h3>
          <p>Trainee: {payload.attempt.trainee_name} ({payload.attempt.trainee_email})</p>
          <p>Submitted: {formatDate(payload.attempt.submitted_at)}</p>
          <p>
            Auto score: {stats?.autoEarned ?? 0} / {stats?.autoTotal ?? 0} | Manual points: {stats?.manualTotal ?? 0}
          </p>
          <p>Pass score: {Number(payload.attempt.pass_score || 0)}%</p>
        </article>
      ) : null}

      <form className="auth-form" onSubmit={handleSubmit}>
        {payload.manualQuestions.map((question) => {
          const draft = reviewDraft[question.id] || { awardedPoints: "", feedback: "" };
          return (
            <article className="panel" key={question.id}>
              <div className="row-between">
                <strong>{question.question_type.replaceAll("_", " ")}</strong>
                <strong>Max: {Number(question.points || 1)} point(s)</strong>
              </div>

              <p>{renderQuestionPrompt(question)}</p>

              {question.options && !Array.isArray(question.options) && question.options.context ? (
                <pre className="exam-code-block">{question.options.context}</pre>
              ) : null}

              {question.options && !Array.isArray(question.options) && question.options.code ? (
                <pre className="exam-code-block">{question.options.code}</pre>
              ) : null}

              <label className="auth-field">
                <span>Trainee Answer</span>
                <textarea className="text-area" value={question.answer || ""} readOnly />
              </label>

              <label className="auth-field">
                <span>Awarded Points</span>
                <input
                  type="number"
                  min="0"
                  max={Number(question.points || 1)}
                  step="0.5"
                  value={draft.awardedPoints}
                  onChange={(e) =>
                    setReviewDraft((current) => ({
                      ...current,
                      [question.id]: {
                        ...current[question.id],
                        awardedPoints: e.target.value,
                      },
                    }))
                  }
                  required
                />
              </label>

              <label className="auth-field">
                <span>Feedback</span>
                <textarea
                  className="text-area"
                  value={draft.feedback}
                  onChange={(e) =>
                    setReviewDraft((current) => ({
                      ...current,
                      [question.id]: {
                        ...current[question.id],
                        feedback: e.target.value,
                      },
                    }))
                  }
                  placeholder="Optional trainer feedback"
                />
              </label>
            </article>
          );
        })}

        {payload.manualQuestions.length ? (
          <button type="submit" disabled={saving}>
            {saving ? "Submitting..." : "Submit Review"}
          </button>
        ) : (
          <article className="panel">
            <p>No manual-review questions were found for this attempt.</p>
          </article>
        )}
      </form>
    </section>
  );
}

export default TrainerExamReviewDetailsPage;
