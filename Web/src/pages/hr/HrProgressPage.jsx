import { useEffect, useState } from "react";
import api from "../../services/api";
import "./hr-modern.css";

function HrProgressPage() {
  const [progress, setProgress] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/hr/trainee-progress").then((res) => {
      setProgress(res.data.progress || []);
      setLoading(false);
    });
  }, []);

  const maxHours = Math.max(...progress.map((p) => Number(p.training_hours) || 0), 1);

  function evalBadge(val) {
    if (!val) return "hr-badge-slate";
    const v = val.toLowerCase();
    if (v.includes("excellent") || v.includes("good")) return "hr-badge-green";
    if (v.includes("average")) return "hr-badge-amber";
    if (v.includes("poor") || v.includes("fail")) return "hr-badge-red";
    return "hr-badge-slate";
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>Trainee Progress</h2>
        <p>Track training hours completed and trainer evaluations for every active trainee.</p>
      </div>

      {/* Stats */}
      <div className="hr-stats-row hr-s1">
        <div className="hr-stat">
          <span className="hr-stat-value">{progress.length}</span>
          <span className="hr-stat-label">Active Trainees</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{progress.reduce((s, p) => s + (Number(p.training_hours) || 0), 0)}</span>
          <span className="hr-stat-label">Total Hours</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">
            {progress.filter((p) => p.trainer_evaluation).length}
          </span>
          <span className="hr-stat-label">Evaluated</span>
        </div>
      </div>

      <div className="hr-card hr-s2">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Progress Overview</h3>
          <span className="hr-badge hr-badge-sky">{progress.length} trainees</span>
        </div>
        {loading ? (
          <div className="hr-empty">Loading…</div>
        ) : progress.length === 0 ? (
          <div className="hr-empty">No progress data available.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr>
                  <th>Trainee</th>
                  <th>Email</th>
                  <th>Trainer</th>
                  <th>Hours</th>
                  <th>Progress</th>
                  <th>Evaluation</th>
                </tr>
              </thead>
              <tbody>
                {progress.map((item) => {
                  const hours = Number(item.training_hours) || 0;
                  const pct = Math.min(100, Math.round((hours / maxHours) * 100));
                  return (
                    <tr key={item.id}>
                      <td><span className="hr-cell-name">{item.trainee_name}</span></td>
                      <td><span className="hr-cell-sub">{item.trainee_email}</span></td>
                      <td>{item.trainer_name}</td>
                      <td><span className="hr-badge hr-badge-sky">{hours}h</span></td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: ".8rem" }}>
                          <div className="hr-progress-bar-wrap">
                            <div className="hr-progress-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <span style={{ fontSize: ".8rem", color: "var(--hr-sl-400)" }}>{pct}%</span>
                        </div>
                      </td>
                      <td>
                        <span className={`hr-badge ${evalBadge(item.trainer_evaluation)}`}>
                          {item.trainer_evaluation || "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default HrProgressPage;
