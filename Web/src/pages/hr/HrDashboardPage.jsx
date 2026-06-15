import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { resolveAssetUrl } from "../../services/assetUrl";
import "./hr-modern.css";

function HrDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState({
    submissions: [], trainees: [], trainers: [],
    assignments: [], pendingMembershipRequests: [], exams: [],
    reportSettings: { requiredTrainingHours: 320, finalReportQuestions: [] },
    finalReports: [],
  });
  const [assignmentForm, setAssignmentForm] = useState({ traineeId: "", trainerId: "", track: "frontend" });
  const [promoteForm, setPromoteForm] = useState({ traineeId: "" });
  const [trainerForm, setTrainerForm] = useState({ fullName: "", email: "", password: "" });
  const [contractPlanForms, setContractPlanForms] = useState({});
  const [contractFiles, setContractFiles] = useState({});
  const [reportSettingsForm, setReportSettingsForm] = useState({
    requiredTrainingHours: "320",
    questionsText: "",
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const assignableTrainees = data.trainees.filter((t) => t.company_id);

  async function loadDashboard() {
    setLoading(true);
    try {
      const res = await api.get("/hr/dashboard");
      setData(res.data);
      setReportSettingsForm({
        requiredTrainingHours: String(res.data?.reportSettings?.requiredTrainingHours ?? 320),
        questionsText: (res.data?.reportSettings?.finalReportQuestions || [])
          .map((item) => item.question_text)
          .join("\n"),
      });
    } finally { setLoading(false); }
  }

  useEffect(() => { loadDashboard(); }, []);

  function showMsg(msg, err = false) { setMessage(msg); setIsError(err); }

  async function handleCreateTrainer(e) {
    e.preventDefault(); showMsg("");
    try {
      await api.post("/hr/trainers", trainerForm);
      setTrainerForm({ fullName: "", email: "", password: "" });
      showMsg("Trainer account created successfully.");
      loadDashboard();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to create trainer", true); }
  }

  async function handlePromote(e) {
    e.preventDefault(); showMsg("");
    try {
      await api.post("/hr/promote-trainee", { traineeId: Number(promoteForm.traineeId) });
      setPromoteForm({ traineeId: "" });
      showMsg("Trainee promoted to trainer.");
      loadDashboard();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to promote trainee", true); }
  }

  async function handleAssign(e) {
    e.preventDefault(); showMsg("");
    try {
      await api.post("/hr/assignments", {
        traineeId: Number(assignmentForm.traineeId),
        trainerId: Number(assignmentForm.trainerId),
        track: assignmentForm.track,
      });
      setAssignmentForm((p) => ({ ...p, traineeId: "", trainerId: "" }));
      showMsg("Assignment saved.");
      loadDashboard();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to save assignment", true); }
  }

  async function handleReviewRequest(requestId, decision) {
    showMsg("");
    try {
      await api.post(`/hr/membership-requests/${requestId}/review`, { decision });
      showMsg(`Request ${decision}.`);
      loadDashboard();
    } catch (err) { showMsg(err.response?.data?.message || "Failed to review request", true); }
  }

  async function handleApproveUniversityRequest(requestId) {
    const trainingPlan = contractPlanForms[requestId]?.trim();
    if (!trainingPlan) {
      showMsg("Training plan is required before activating the contract.", true);
      return;
    }

    try {
      const body = new FormData();
      body.append("decision", "active");
      body.append("trainingPlan", trainingPlan);
      (contractFiles[requestId] || []).forEach((file) => {
        body.append("attachments", file);
      });

      await api.post(`/hr/university-contracts/${requestId}/review`, body, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setContractFiles((current) => ({ ...current, [requestId]: [] }));
      showMsg("University contract activated and training plan sent.");
      await loadDashboard();
    } catch (err) {
      showMsg(err.response?.data?.message || "Failed to activate university contract", true);
    }
  }

  async function handleSaveReportSettings(e) {
    e.preventDefault();
    showMsg("");
    try {
      const questions = reportSettingsForm.questionsText
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean);
      await api.patch("/hr/report-settings", {
        requiredTrainingHours: Number(reportSettingsForm.requiredTrainingHours),
        questions,
      });
      showMsg("Report settings updated.");
      await loadDashboard();
    } catch (err) {
      showMsg(err.response?.data?.message || "Failed to update report settings.", true);
    }
  }

  async function handleMarkFinalReportViewed(traineeId) {
    showMsg("");
    try {
      await api.post(`/hr/final-reports/${traineeId}/view`);
      showMsg("Final report marked as viewed.");
      await loadDashboard();
    } catch (err) {
      showMsg(err.response?.data?.message || "Failed to update final report status.", true);
    }
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>HR Dashboard</h2>
        <p>Manage trainer accounts, assignments, and review exam submissions.</p>
      </div>

      {/* Stat Row */}
      <div className="hr-stats-row hr-s1">
        <div className="hr-stat">
          <span className="hr-stat-value">{data.trainers.length}</span>
          <span className="hr-stat-label">Trainers</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{data.trainees.length}</span>
          <span className="hr-stat-label">Trainees</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{data.assignments.length}</span>
          <span className="hr-stat-label">Assignments</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{data.submissions.length}</span>
          <span className="hr-stat-label">Submissions</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{data.pendingMembershipRequests.length}</span>
          <span className="hr-stat-label">Pending Requests</span>
        </div>
      </div>

      {message && (
        <div className={`hr-alert ${isError ? "hr-alert-error" : "hr-alert-success"}`}>{message}</div>
      )}

      {/* Create Trainer */}
      <div className="hr-card hr-s2">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Create Trainer Account</h3>
        </div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handleCreateTrainer}>
            <div className="hr-form-row">
              <div className="hr-field">
                <span className="hr-field-label">Full Name</span>
                <input placeholder="e.g. Sara Ahmed" value={trainerForm.fullName}
                  onChange={(e) => setTrainerForm({ ...trainerForm, fullName: e.target.value })} required />
              </div>
              <div className="hr-field">
                <span className="hr-field-label">Email Address</span>
                <input type="email" placeholder="trainer@company.com" value={trainerForm.email}
                  onChange={(e) => setTrainerForm({ ...trainerForm, email: e.target.value })} required />
              </div>
              <div className="hr-field">
                <span className="hr-field-label">Temporary Password</span>
                <input type="password" placeholder="••••••••" value={trainerForm.password}
                  onChange={(e) => setTrainerForm({ ...trainerForm, password: e.target.value })} required />
              </div>
            </div>
            <div><button type="submit" className="hr-btn hr-btn-primary">Create Trainer</button></div>
          </form>
        </div>
      </div>

      {/* Promote */}
      <div className="hr-card hr-s3">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Promote Trainee to Trainer</h3>
        </div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handlePromote}>
            <div className="hr-form-row">
              <div className="hr-field">
                <span className="hr-field-label">Select Trainee</span>
                <select value={promoteForm.traineeId}
                  onChange={(e) => setPromoteForm({ traineeId: e.target.value })} required>
                  <option value="">Choose trainee…</option>
                  {assignableTrainees.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
            </div>
            <div><button type="submit" className="hr-btn hr-btn-sky">Promote</button></div>
          </form>
        </div>
      </div>

      {/* Assign */}
      <div className="hr-card hr-s3">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Assign Trainee to Trainer</h3>
        </div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handleAssign}>
            <div className="hr-form-row">
              <div className="hr-field">
                <span className="hr-field-label">Trainee</span>
                <select value={assignmentForm.traineeId}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, traineeId: e.target.value })} required>
                  <option value="">Select trainee…</option>
                  {data.trainees.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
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

      {/* Pending requests */}
      <div className="hr-card hr-s4">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Pending Company Requests</h3>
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
                        <button className="hr-table-btn hr-table-btn-approve" onClick={() => handleReviewRequest(req.id, "approved")}>Approve</button>
                        <button className="hr-table-btn hr-table-btn-reject" onClick={() => handleReviewRequest(req.id, "rejected")}>Reject</button>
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
        <div className="hr-card-header">
          <h3 className="hr-card-title">Training Report Settings</h3>
        </div>
        <div className="hr-card-body">
          <form className="hr-form" onSubmit={handleSaveReportSettings}>
            <div className="hr-form-row">
              <label className="hr-field">
                <span className="hr-field-label">Required Training Hours</span>
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  value={reportSettingsForm.requiredTrainingHours}
                  onChange={(e) =>
                    setReportSettingsForm((current) => ({
                      ...current,
                      requiredTrainingHours: e.target.value,
                    }))
                  }
                  required
                />
              </label>
            </div>
            <label className="hr-field">
              <span className="hr-field-label">Final Report Questions</span>
              <textarea
                className="hr-report-questions"
                value={reportSettingsForm.questionsText}
                onChange={(e) =>
                  setReportSettingsForm((current) => ({
                    ...current,
                    questionsText: e.target.value,
                  }))
                }
                placeholder={"Write one question per line.\nExample: What do you think about your trainer?"}
                required
              />
            </label>
            <div className="hr-inline-note">
              These questions will appear to every trainee in this company after they complete the required hours.
            </div>
            <div>
              <button type="submit" className="hr-btn hr-btn-primary">Save Report Settings</button>
            </div>
          </form>
        </div>
      </div>

      <div className="hr-card hr-s4">
        <div className="hr-card-header">
          <h3 className="hr-card-title">University Contracts</h3>
          {(data.pendingContractRequests || []).length > 0 ? (
            <span className="hr-badge hr-badge-sky">{data.pendingContractRequests.length} requests</span>
          ) : null}
        </div>
        {(data.pendingContractRequests || []).length === 0 ? (
          <div className="hr-empty">No university contract requests for this company.</div>
        ) : (
          <div className="hr-card-body">
            {(data.pendingContractRequests || []).map((request) => (
              <div key={request.id} className="panel" style={{ marginBottom: "1rem" }}>
                <div className="row-between" style={{ marginBottom: ".75rem" }}>
                  <div>
                    <strong>{request.university_name || "Unknown university"}</strong>
                    <div className="hr-cell-sub">
                      Requested at {String(request.requested_at).slice(0, 10)} | Status: {request.status}
                    </div>
                  </div>
                  <div className="university-badges">
                    <span className="hr-badge hr-badge-violet">
                      {request.student_email_domain || "No domain"}
                    </span>
                    <button type="button" onClick={() => navigate(`/messages?contractId=${request.id}`)}>
                      Open Chat
                    </button>
                  </div>
                </div>
                <textarea
                  className="text-area"
                  placeholder="Write the training plan or message that will activate this contract..."
                  value={contractPlanForms[request.id] ?? request.training_plan ?? ""}
                  onChange={(event) =>
                    setContractPlanForms((current) => ({
                      ...current,
                      [request.id]: event.target.value,
                    }))
                  }
                  disabled={request.status === "active"}
                />
                <div style={{ marginTop: ".75rem" }}>
                  <label className="auth-field">
                    <span>Attach file or files</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg"
                      onChange={(event) =>
                        setContractFiles((current) => ({
                          ...current,
                          [request.id]: Array.from(event.target.files || []),
                        }))
                      }
                      disabled={request.status === "active"}
                    />
                  </label>
                  {(contractFiles[request.id] || []).length > 0 ? (
                    <div className="contract-file-list">
                      {(contractFiles[request.id] || []).map((file) => (
                        <span
                          key={`${request.id}-${file.name}-${file.lastModified}`}
                          className="contract-file-pill"
                        >
                          {file.name}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {(request.attachments || []).length > 0 ? (
                    <div className="contract-attachment-block">
                      <div className="hr-cell-sub" style={{ marginBottom: ".45rem" }}>
                        Attached files
                      </div>
                      <div className="contract-file-list">
                        {request.attachments.map((file) => (
                          <a
                            key={file.id}
                            href={resolveAssetUrl(file.file_path)}
                            download={file.original_name}
                            className="contract-file-pill contract-file-link"
                          >
                            {file.original_name}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                <div style={{ marginTop: ".75rem" }}>
                  <button
                    type="button"
                    onClick={() => handleApproveUniversityRequest(request.id)}
                    disabled={request.status === "cancelled"}
                  >
                    {request.status === "cancelled"
                      ? "Contract Cancelled"
                      : request.status === "change_requested"
                        ? "Send Updated Plan"
                        : request.status === "active"
                          ? "Send Updated Plan"
                          : "Send Training Plan and Activate"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="hr-card hr-s5">
        <div className="hr-card-header">
          <h3 className="hr-card-title">Final Reports</h3>
          {(data.finalReports || []).length > 0 ? (
            <span className="hr-badge hr-badge-violet">{data.finalReports.length} submitted</span>
          ) : null}
        </div>
        {(data.finalReports || []).length === 0 ? (
          <div className="hr-empty">No final reports submitted yet.</div>
        ) : (
          <div className="hr-card-body hr-final-report-list">
            {(data.finalReports || []).map((report) => (
              <div key={report.id} className="hr-final-report-card">
                <div className="row-between" style={{ gap: "1rem", marginBottom: ".8rem" }}>
                  <div>
                    <strong>{report.trainee_name}</strong>
                    <div className="hr-cell-sub">{report.trainee_email}</div>
                    <div className="hr-cell-sub">
                      Trainer: {report.trainer_name || "Not assigned"} | Submitted: {String(report.submitted_at || "").slice(0, 10) || "-"}
                    </div>
                  </div>
                  <div className="university-badges">
                    <span className={`hr-badge ${report.status === "viewed" ? "hr-badge-green" : "hr-badge-amber"}`}>
                      {report.status === "viewed" ? "Viewed" : "Submitted"}
                    </span>
                    {report.university_id ? (
                      <span className="hr-badge hr-badge-sky">University trainee</span>
                    ) : null}
                  </div>
                </div>
                <div className="hr-final-report-answers">
                  {(report.answers || []).map((answer) => (
                    <div key={answer.id || `${report.id}-${answer.question_id}`} className="hr-final-answer">
                      <strong>{answer.question_text}</strong>
                      <p>{answer.answer_text || "No answer provided."}</p>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: ".9rem" }}>
                  <button
                    type="button"
                    className="hr-btn hr-btn-sky"
                    disabled={report.status === "viewed"}
                    onClick={() => handleMarkFinalReportViewed(report.trainee_id)}
                  >
                    {report.status === "viewed" ? "Already Viewed" : "Mark as Viewed"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Submissions */}
      <div className="hr-card hr-s6">
        <div className="hr-card-header"><h3 className="hr-card-title">Exam Submissions</h3></div>
        {loading ? (
          <div className="hr-empty">Loading submissions…</div>
        ) : data.submissions.length === 0 ? (
          <div className="hr-empty">No submissions yet.</div>
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Trainee</th><th>Exam</th><th>Score</th><th>AI Rec.</th><th>HR Decision</th></tr></thead>
              <tbody>
                {data.submissions.map((item) => (
                  <tr key={item.id}>
                    <td><span className="hr-cell-name">{item.trainee_name}</span></td>
                    <td>{item.exam_title}</td>
                    <td><span className={`hr-badge ${item.score >= 70 ? "hr-badge-green" : "hr-badge-red"}`}>{item.score}</span></td>
                    <td>
                      <span className="hr-badge hr-badge-violet">{item.ai_decision}</span>
                      {item.ai_track && <span className="hr-cell-sub">{item.ai_track}</span>}
                    </td>
                    <td>
                      {item.hr_decision
                        ? <span className={`hr-badge ${item.hr_decision === "pass" ? "hr-badge-green" : "hr-badge-red"}`}>{item.hr_decision}</span>
                        : <span className="hr-badge hr-badge-slate">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Assignments */}
      <div className="hr-card hr-s6">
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

export default HrDashboardPage;
