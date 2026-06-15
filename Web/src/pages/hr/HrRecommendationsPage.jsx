import { useEffect, useState } from "react";
import api from "../../services/api";
import "./hr-modern.css";

function todayValue() { return new Date().toISOString().slice(0, 10); }

function formatSource(item) {
  if (item.source === "trainer") return `Trainer (${item.trainer_name || "—"})`;
  if (item.provider === "openai") return "OpenAI";
  if (item.provider === "heuristic") return "Heuristic";
  return "AI";
}

function formatType(item) {
  if (item.recommendation_type === "exam") return item.exam_title ? `Exam: ${item.exam_title}` : "Exam";
  if (item.recommendation_type === "progress") return "Trainer Progress";
  return "Interview";
}

function buildLines(summary) {
  return String(summary || "").split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
}

function HrRecommendationsPage() {
  const [filters, setFilters] = useState({ startDate: todayValue(), endDate: todayValue() });
  const [results, setResults] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [assignForms, setAssignForms] = useState({});
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  async function loadResults(f = filters) {
    const [rRes, dRes, recRes] = await Promise.all([
      api.get("/hr/exam-results", { params: f }),
      api.get("/hr/dashboard"),
      api.get("/hr/recommendations"),
    ]);
    setResults(rRes.data.results || []);
    setTrainers(dRes.data.trainers || []);
    setRecommendations(recRes.data.recommendations || []);
  }
  useEffect(() => { loadResults(); }, []);

  function showMsg(msg, err = false) { setMessage(msg); setIsError(err); }

  async function handleFilterSubmit(e) {
    e.preventDefault(); showMsg(""); await loadResults(filters);
  }

  async function handleAssign(result) {
    const form = assignForms[result.trainee_id];
    if (!form?.trainerId) return;
    try {
      await api.post("/hr/assignments", {
        traineeId: result.trainee_id,
        trainerId: Number(form.trainerId),
        track: form.track || "backend",
      });
      showMsg("Trainer assigned.");
      loadResults(filters);
    } catch (err) { showMsg(err.response?.data?.message || "Failed to assign trainer", true); }
  }

  function decisionBadge(rec) {
    const r = (rec || "").toLowerCase();
    if (r.includes("pass") || r.includes("hire")) return "hr-badge-green";
    if (r.includes("fail") || r.includes("reject")) return "hr-badge-red";
    return "hr-badge-violet";
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>Recommendations &amp; Results</h2>
        <p>AI and trainer recommendations — review insights and assign trainers to passed trainees.</p>
      </div>

      {message && <div className={`hr-alert ${isError ? "hr-alert-error" : "hr-alert-success"}`}>{message}</div>}

      {/* Recommendations table */}
      <div className="hr-card hr-s2">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Recommendations</h3>
          <span className="hr-badge hr-badge-violet">{recommendations.length} total</span>
        </div>
        {recommendations.length === 0 ? (
          <div className="hr-empty">No recommendations yet.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr><th>Trainee</th><th>Source</th><th>Type</th><th>Summary</th><th>Decision</th></tr>
              </thead>
              <tbody>
                {recommendations.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="hr-cell-name">{item.trainee_name}</span>
                      <span className="hr-cell-sub">{item.trainee_email}</span>
                    </td>
                    <td><span className="hr-badge hr-badge-sky">{formatSource(item)}</span></td>
                    <td><span className="hr-badge hr-badge-slate">{formatType(item)}</span></td>
                    <td style={{ maxWidth: "200px" }}>
                      {buildLines(item.summary).length ? (
                        <div className="hr-rec-summary">
                          {buildLines(item.summary).map((line, i) => <p key={i}>{line}</p>)}
                        </div>
                      ) : "—"}
                    </td>
                    <td><span className={`hr-badge ${decisionBadge(item.recommendation)}`}>{item.recommendation}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Date filter */}
      <div className="hr-card hr-s3">
        <div className="hr-card-header"><h3 className="hr-card-title">Filter Results by Date</h3></div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handleFilterSubmit}>
            <div className="hr-form-row">
              <div className="hr-field">
                <span className="hr-field-label">Start Date</span>
                <input type="date" value={filters.startDate}
                  onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))} />
              </div>
              <div className="hr-field">
                <span className="hr-field-label">End Date</span>
                <input type="date" value={filters.endDate}
                  onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))} />
              </div>
            </div>
            <div><button type="submit" className="hr-btn hr-btn-sky">Apply Filter</button></div>
          </form>
        </div>
      </div>

      {/* Passed results */}
      <div className="hr-card hr-s4">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Passed Exam Results</h3>
          <span className="hr-badge hr-badge-green">{results.length} results</span>
        </div>
        {results.length === 0 ? (
          <div className="hr-empty">No passed trainees found for this period.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr><th>Trainee</th><th>Exam</th><th>Score</th><th>Submitted</th><th>Recommendation</th><th>Assign Trainer</th></tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="hr-cell-name">{item.trainee_name}</span>
                      <span className="hr-cell-sub">{item.trainee_email}</span>
                    </td>
                    <td>{item.exam_title}</td>
                    <td><span className="hr-badge hr-badge-green">{item.score}</span></td>
                    <td><span className="hr-cell-sub">{new Date(item.submitted_at).toLocaleDateString()}</span></td>
                    <td><span className={`hr-badge ${decisionBadge(item.recommendation)}`}>{item.recommendation || "Pass"}</span></td>
                    <td>
                      <div className="hr-inline-actions">
                        <select
                          value={assignForms[item.trainee_id]?.trainerId || item.trainer_id || ""}
                          onChange={(e) =>
                            setAssignForms((p) => ({
                              ...p,
                              [item.trainee_id]: { trainerId: e.target.value, track: p[item.trainee_id]?.track || "backend" },
                            }))
                          }>
                          <option value="">Select trainer…</option>
                          {trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                        </select>
                        <select
                          value={assignForms[item.trainee_id]?.track || "backend"}
                          onChange={(e) =>
                            setAssignForms((p) => ({
                              ...p,
                              [item.trainee_id]: { trainerId: p[item.trainee_id]?.trainerId || "", track: e.target.value },
                            }))
                          }>
                          <option value="frontend">Frontend</option>
                          <option value="backend">Backend</option>
                          <option value="qa">QA</option>
                        </select>
                        <button className="hr-table-btn hr-table-btn-approve" onClick={() => handleAssign(item)}>Assign</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default HrRecommendationsPage;
