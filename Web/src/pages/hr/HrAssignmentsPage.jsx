import { useEffect, useState } from "react";
import api from "../../services/api";
import "./hr-modern.css";

function HrAssignmentsPage() {
  const [data, setData] = useState({ trainees: [], trainers: [], assignments: [], pendingMembershipRequests: [] });
  const [assignmentForm, setAssignmentForm] = useState({ traineeId: "", trainerId: "", track: "frontend" });
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const assignableTrainees = data.trainees.filter((t) => t.company_id);

  async function load() {
    const res = await api.get("/hr/dashboard");
    setData(res.data);
  }
  useEffect(() => { load(); }, []);

  function showMsg(msg, err = false) { setMessage(msg); setIsError(err); }

  async function handleAssign(e) {
    e.preventDefault(); showMsg("");
    try {
      await api.post("/hr/assignments", {
        traineeId: Number(assignmentForm.traineeId),
        trainerId: Number(assignmentForm.trainerId),
        track: assignmentForm.track,
      });
      setAssignmentForm({ traineeId: "", trainerId: "", track: "frontend" });
      showMsg("Assignment saved."); load();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to save assignment", true); }
  }

  async function handleReview(requestId, decision) {
    showMsg("");
    try {
      await api.post(`/hr/membership-requests/${requestId}/review`, { decision });
      showMsg(`Request ${decision}.`); load();
    } catch (err) { showMsg(err.response?.data?.message || "Failed", true); }
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>HR Assignments</h2>
        <p>Assign trainees to trainers, review company join requests, and manage current mappings.</p>
      </div>

      {message && <div className={`hr-alert ${isError ? "hr-alert-error" : "hr-alert-success"}`}>{message}</div>}

      <div className="hr-card hr-s2">
        <div className="hr-card-header"><h3 className="hr-card-title">Assign Trainee to Trainer</h3></div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handleAssign}>
            <div className="hr-form-row">
              <div className="hr-field">
                <span className="hr-field-label">Trainee</span>
                <select value={assignmentForm.traineeId}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, traineeId: e.target.value })} required>
                  <option value="">Select trainee…</option>
                  {assignableTrainees.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
              <div className="hr-field">
                <span className="hr-field-label">Trainer</span>
                <select value={assignmentForm.trainerId}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, trainerId: e.target.value })} required>
                  <option value="">Select trainer…</option>
                  {data.trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
              <div className="hr-field">
                <span className="hr-field-label">Track</span>
                <select value={assignmentForm.track}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, track: e.target.value })}>
                  <option value="frontend">Frontend</option>
                  <option value="backend">Backend</option>
                  <option value="qa">QA</option>
                </select>
              </div>
            </div>
            <div><button type="submit" className="hr-btn hr-btn-primary">Assign</button></div>
          </form>
        </div>
      </div>

      <div className="hr-card hr-s3">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Pending Join Requests</h3>
          {data.pendingMembershipRequests.length > 0 && (
            <span className="hr-badge hr-badge-amber">{data.pendingMembershipRequests.length} pending</span>
          )}
        </div>
        {data.pendingMembershipRequests.length === 0 ? (
          <div className="hr-empty">No pending requests at this time.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Company</th><th>Action</th></tr></thead>
              <tbody>
                {data.pendingMembershipRequests.map((req) => (
                  <tr key={req.id}>
                    <td><span className="hr-cell-name">{req.user_full_name}</span></td>
                    <td><span className="hr-cell-sub">{req.user_email}</span></td>
                    <td><span className="hr-badge hr-badge-sky">{req.requested_role}</span></td>
                    <td>{req.company_name}</td>
                    <td>
                      <div className="hr-inline-actions">
                        <button className="hr-table-btn hr-table-btn-approve" onClick={() => handleReview(req.id, "approved")}>Approve</button>
                        <button className="hr-table-btn hr-table-btn-reject" onClick={() => handleReview(req.id, "rejected")}>Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="hr-card hr-s4">
        <div className="hr-card-header"><h3 className="hr-card-title">Current Assignments</h3></div>
        {data.assignments.length === 0 ? (
          <div className="hr-empty">No assignments recorded yet.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Trainee</th><th>Trainer</th><th>Track</th></tr></thead>
              <tbody>
                {data.assignments.map((row) => (
                  <tr key={row.id}>
                    <td><span className="hr-cell-name">{row.trainee_name}</span></td>
                    <td>{row.trainer_name}</td>
                    <td><span className="hr-badge hr-badge-sky">{row.track}</span></td>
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

export default HrAssignmentsPage;
