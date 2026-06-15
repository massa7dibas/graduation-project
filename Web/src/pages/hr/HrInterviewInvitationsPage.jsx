import { useEffect, useMemo, useState } from "react";
import api from "../../services/api";
import "./hr-modern.css";

function HrInterviewInvitationsPage() {
  const [data, setData] = useState({ trainees: [], trainers: [], pendingApplications: [] });
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({ traineeId: "", trainerId: "", scheduledAt: "", durationMinutes: 45, notes: "" });
  const [applicationForms, setApplicationForms] = useState({});
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  async function load() {
    const res = await api.get("/hr/dashboard");
    setData({
      trainees: (res.data.trainees || []).filter((t) => t.company_id),
      trainers: (res.data.trainers || []).filter((t) => t.can_conduct_interview),
      pendingApplications: res.data.pendingApplications || [],
    });
  }
  useEffect(() => { load(); }, []);

  const filteredTrainees = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.trainees;
    return data.trainees.filter((t) => t.full_name?.toLowerCase().includes(q) || t.email?.toLowerCase().includes(q));
  }, [data.trainees, query]);

  const selectedTrainer = useMemo(
    () => data.trainers.find((t) => Number(t.id) === Number(form.trainerId)) || null,
    [data.trainers, form.trainerId]
  );

  function showMsg(msg, err = false) { setMessage(msg); setIsError(err); }

  async function handleSubmit(e) {
    e.preventDefault(); showMsg("");
    try {
      await api.post("/hr/interview-invitations", {
        traineeId: Number(form.traineeId), trainerId: Number(form.trainerId),
        scheduledAt: form.scheduledAt, durationMinutes: Number(form.durationMinutes), notes: form.notes,
      });
      showMsg("Interview invitation sent.");
      setForm({ traineeId: "", trainerId: "", scheduledAt: "", durationMinutes: 45, notes: "" });
    } catch (err) { showMsg(err.response?.data?.message || "Failed to send invitation", true); }
  }

  async function handleApplicantInvite(app) {
    const f = applicationForms[app.id] || {};
    if (!f.trainerId || !f.scheduledAt || !f.durationMinutes) {
      showMsg("Please fill trainer, date, and duration.", true); return;
    }
    showMsg("");
    try {
      await api.post("/hr/interview-invitations", {
        traineeId: Number(app.trainee_id), trainerId: Number(f.trainerId),
        scheduledAt: f.scheduledAt, durationMinutes: Number(f.durationMinutes), notes: f.notes || "",
      });
      showMsg("Interview invitation sent to applicant.");
      setApplicationForms((p) => { const n = { ...p }; delete n[app.id]; return n; });
      await load();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to send invitation", true); }
  }

  function updateAppForm(id, field, value) {
    setApplicationForms((p) => ({
      ...p,
      [id]: { trainerId: "", scheduledAt: "", durationMinutes: 45, notes: "", ...(p[id] || {}), [field]: value },
    }));
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>Invite to Interview</h2>
        <p>Schedule a trainer interview and email the room link to the trainee.</p>
      </div>

      {message && <div className={`hr-alert ${isError ? "hr-alert-error" : "hr-alert-success"}`}>{message}</div>}

      <div className="hr-card hr-s2">
        <div className="hr-card-header"><h3 className="hr-card-title">Send Interview Invitation</h3></div>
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
                  <span className="hr-field-label">Select Trainer (Interviewer)</span>
                  <select value={form.trainerId} onChange={(e) => setForm((p) => ({ ...p, trainerId: e.target.value }))} required>
                    <option value="">Choose trainer…</option>
                    {data.trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name} — {t.email}</option>)}
                  </select>
                </div>
              </div>

              <div className="hr-form" style={{ gap: ".75rem" }}>
                <div className="hr-field">
                  <span className="hr-field-label">Date &amp; Time</span>
                  <input type="datetime-local" value={form.scheduledAt}
                    onChange={(e) => setForm((p) => ({ ...p, scheduledAt: e.target.value }))} required />
                </div>
                <div className="hr-field">
                  <span className="hr-field-label">Duration (minutes)</span>
                  <input type="number" min="15" value={form.durationMinutes}
                    onChange={(e) => setForm((p) => ({ ...p, durationMinutes: e.target.value }))} required />
                </div>
                <div className="hr-field">
                  <span className="hr-field-label">Notes (optional)</span>
                  <textarea placeholder="Optional instructions for the trainee…" value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
                </div>
                {selectedTrainer && (
                  <div className="hr-preview-box">
                    <h4>{selectedTrainer.full_name}</h4>
                    <p>{selectedTrainer.email}</p>
                    <p>Room features: video, audio, screen sharing, chat.</p>
                  </div>
                )}
              </div>
            </div>
            <div style={{ marginTop: ".5rem" }}>
              <button type="submit" className="hr-btn hr-btn-primary">Send Invitation</button>
            </div>
          </form>
        </div>
      </div>

      <div className="hr-card hr-s3">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Pending Applicants</h3>
          <span className="hr-badge hr-badge-amber">{data.pendingApplications.length} pending</span>
        </div>
        {data.pendingApplications.length === 0 ? (
          <div className="hr-empty">No pending applicants.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Applicant</th><th>Status</th><th>Trainer</th><th>Date &amp; Duration</th><th>Action</th></tr></thead>
              <tbody>
                {data.pendingApplications.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <span className="hr-cell-name">{app.full_name}</span>
                      <span className="hr-cell-sub">{app.trainee_email}</span>
                    </td>
                    <td><span className="hr-badge hr-badge-amber">{app.status}</span></td>
                    <td>
                      <select value={applicationForms[app.id]?.trainerId || ""} onChange={(e) => updateAppForm(app.id, "trainerId", e.target.value)}>
                        <option value="">Choose trainer…</option>
                        {data.trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: "grid", gap: ".4rem" }}>
                        <input type="datetime-local" value={applicationForms[app.id]?.scheduledAt || ""}
                          onChange={(e) => updateAppForm(app.id, "scheduledAt", e.target.value)} />
                        <input type="number" min="15" placeholder="Duration (min)"
                          value={applicationForms[app.id]?.durationMinutes || 45}
                          onChange={(e) => updateAppForm(app.id, "durationMinutes", e.target.value)} />
                      </div>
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

export default HrInterviewInvitationsPage;
