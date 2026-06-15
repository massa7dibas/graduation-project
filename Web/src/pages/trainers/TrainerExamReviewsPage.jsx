import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api";

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

function TrainerExamReviewsPage() {
  const navigate = useNavigate();
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAttempts() {
      setLoading(true);
      setError("");

      try {
        const response = await api.get("/trainers/reviewable-exams");
        if (!active) return;
        setAttempts(response.data.attempts || []);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load reviewable exams.");
        if (err.response?.status === 403) {
          navigate("/", { replace: true });
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadAttempts();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <section>
      <div className="row-between">
        <div>
          <h2>Exam Reviews</h2>
          <p>Manual-review attempts waiting for trainer evaluation.</p>
        </div>
      </div>

      {error ? <p className="error-text">{error}</p> : null}

      <article className="panel">
        {loading ? (
          <p>Loading review queue...</p>
        ) : attempts.length === 0 ? (
          <p>No exam attempts are waiting for manual review.</p>
        ) : (
          <div className="table">
            <div className="table-head six-cols">
              <span>Exam</span>
              <span>Trainee</span>
              <span>Submitted</span>
              <span>Auto Points</span>
              <span>Pass Score</span>
              <span>Action</span>
            </div>
            {attempts.map((attempt) => (
              <div className="table-row six-cols" key={attempt.id}>
                <span>{attempt.exam_title}</span>
                <span>
                  {attempt.trainee_name}
                  <br />
                  {attempt.trainee_email}
                </span>
                <span>{formatDate(attempt.submitted_at)}</span>
                <span>
                  {Number(attempt.auto_earned_points || 0)} / {Number(attempt.auto_total_points || 0)}
                </span>
                <span>{Number(attempt.pass_score || 0)}%</span>
                <span>
                  <Link to={`/trainer-reviews/${attempt.id}`}>Open review</Link>
                </span>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}

export default TrainerExamReviewsPage;
