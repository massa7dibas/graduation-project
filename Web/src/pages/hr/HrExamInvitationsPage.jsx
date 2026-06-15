import { useEffect, useMemo, useState } from "react";
import api from "../../services/api";
import "./hr-modern.css";

function HrExamInvitationsPage() {
  const [data, setData] = useState({ trainees: [], exams: [], applications: [] });
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({ traineeId: "", examId: "" });
  const [applicationExamSelections, setApplicationExamSelections] = useState({});
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  async function load() {
    const res = await api.get("/hr/dashboard");
    setData({ trainees: res.data.trainees || [], exams: res.data.exams || [], applications: res.data.applications || [] });
  }
  useEffect(() => { load(); }, []);

  const filteredTrainees = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = data.trainees.filter((t) => t.company_id);
    if (!q) return active;
    return active.filter((t) => t.full_name?.toLowerCase().includes(q) || t.email?.toLowerCase().includes(q));
  }, [data.trainees, query]);

  const selectedExam = useMemo(
    () => data.exams.find((e) => Number(e.id) === Number(form.examId)) || null,
    [data.exams, form.examId]
  );

  function showMsg(msg, err = false) { setMessage(msg); setIsError(err); }

  async function handleSubmit(e) {
    e.preventDefault(); showMsg("");
    try {
      await api.post("/hr/exam-invitations", { traineeId: Number(form.traineeId), examId: Number(form.examId) });
      showMsg("Invitation email sent.");
      setForm((p) => ({ ...p, traineeId: "" }));
    } catch (err) { showMsg(err.response?.data?.message || "Failed to send invitation", true); }
  }

  async function handleApplicantInvite(app) {
    const examId = Number(applicationExamSelections[app.id] || 0);
    if (!examId) { showMsg("Please choose an exam for the applicant.", true); return; }
    showMsg("");
    try {
      await api.post("/hr/exam-invitations", { traineeId: Number(app.trainee_id), examId });
      showMsg("Invitation sent to applicant.");
      setApplicationExamSelections((p) => { const n = { ...p }; delete n[app.id]; return n; });
      await load();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to send invitation", true); }
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>Invite to Exam</h2>
        <p>Send an exam invitation to a company trainee or to someone who applied to your company.</p>
      </div>

      {message && <div className={`hr-alert ${isError ? "hr-alert-error" : "hr-alert-success"}`}>{message}</div>}

      {/* Invite form */}
      <div className="hr-card hr-s2">
        <div className="hr-card-header"><h3 className="hr-card-title">Send Exam Invitation</h3></div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handleSubmit}>
            <div className="hr-invite-grid">
              <div className="hr-form" style={{ gap: ".75rem" }}>
                <div className="hr-field">
                  <span className="hr-field-label">Search Trainee</span>
                  <input placeholder="Search by name or email…" value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
                <div className="hr-field">
                  <span className="hr-field-label">Select Trainee</span>
                  <select value={form.traineeId} onChange={(e) => setForm((p) => ({ ...p, traineeId: e.target.value }))} required>
                    <option value="">Choose trainee…</option>
                    {filteredTrainees.map((t) => <option key={t.id} value={t.id}>{t.full_name} — {t.email}</option>)}
                  </select>
                </div>
                <div className="hr-field">
                  <span className="hr-field-label">Select Exam</span>
                  <select value={form.examId} onChange={(e) => setForm((p) => ({ ...p, examId: e.target.value }))} required>
                    <option value="">Choose exam…</option>
                    {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                  </select>
                </div>
                <div><button type="submit" className="hr-btn hr-btn-primary">Send Invitation</button></div>
              </div>

              <div className="hr-preview-box">
                <h4>{selectedExam?.title || "No exam selected"}</h4>
                <p>{selectedExam?.overview_text || "Choose an exam from the list to see its details."}</p>
                {selectedExam && (
                  <>
                    <p style={{ fontWeight: 600, color: "var(--hr-sl-700)", marginTop: ".7rem" }}>Topics</p>
                    <ul>
                      {(selectedExam.topics || []).length
                        ? selectedExam.topics.map((t) => <li key={t}>{t}</li>)
                        : <li>No topics added yet.</li>}
                    </ul>
                  </>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Applicants */}
      <div className="hr-card hr-s3">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Company Applicants</h3>
          <span className="hr-badge hr-badge-sky">{data.applications.length} total</span>
        </div>
        {data.applications.length === 0 ? (
          <div className="hr-empty">No applicants found for this company.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Applicant</th><th>Status</th><th>GPA</th><th>Exam</th><th>Action</th></tr></thead>
              <tbody>
                {data.applications.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <span className="hr-cell-name">{app.full_name}</span>
                      <span className="hr-cell-sub">{app.trainee_email}</span>
                    </td>
                    <td><span className={`hr-badge ${app.status === "pending" ? "hr-badge-amber" : "hr-badge-green"}`}>{app.status}</span></td>
                    <td>{app.gpa_value} / {app.gpa_scale}</td>
                    <td>
                      <select value={applicationExamSelections[app.id] || ""}
                        onChange={(e) => setApplicationExamSelections((p) => ({ ...p, [app.id]: e.target.value }))}>
                        <option value="">Choose exam…</option>
                        {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                      </select>
                    </td>
                    <td>
                      <button className="hr-table-btn hr-table-btn-action" onClick={() => handleApplicantInvite(app)}>Invite</button>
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

export default HrExamInvitationsPage;
