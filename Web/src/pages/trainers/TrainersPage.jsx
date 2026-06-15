import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { getSession } from "../../services/session";
import "../hr/hr-modern.css";
import "./trainers.css";

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function labelDay(value) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function emptySchedule() {
  return weekdays.map((weekday) => ({
    weekday,
    active: false,
    startTime: "09:00",
    endTime: "17:00",
    breakStart: "13:00",
    breakEnd: "14:00",
    notes: "",
  }));
}

function normalizeSchedule(items = []) {
  return weekdays.map((weekday) => {
    const current = items.find((item) => item.weekday === weekday);
    return current
      ? {
          weekday,
          active: Boolean(current.active),
          startTime: String(current.start_time || "").slice(0, 5),
          endTime: String(current.end_time || "").slice(0, 5),
          breakStart: current.break_start ? String(current.break_start).slice(0, 5) : "",
          breakEnd: current.break_end ? String(current.break_end).slice(0, 5) : "",
          notes: current.notes || "",
        }
      : emptySchedule().find((item) => item.weekday === weekday);
  });
}

function TrainersPage() {
  const role = getSession()?.user?.role;
  const [trainers, setTrainers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [selectedTraineeId, setSelectedTraineeId] = useState(null);
  const [scheduleDraft, setScheduleDraft] = useState(emptySchedule());
  const [taskForm, setTaskForm] = useState({ title: "", description: "", dueAt: "" });
  const [attendanceForm, setAttendanceForm] = useState({
    attendanceDate: new Date().toISOString().slice(0, 10),
    attended: true,
    notes: "",
  });
  const [meetingForm, setMeetingForm] = useState({ scheduledAt: "", durationMinutes: 60, notes: "" });
  const [message, setMessage] = useState("");

  async function reloadHrDashboard(withMessage) {
    const res = await api.get("/trainers/dashboard");
    setTrainers(res.data.trainers || []);
    setAssignments(res.data.assignments || []);
    if (withMessage) {
      setMessage(withMessage);
    }
  }

  async function loadHrView() {
    await reloadHrDashboard("");
  }

  async function loadTrainerView(targetId = null) {
    const res = await api.get("/training/workspace");
    const trainees = res.data.trainees || [];
    setAssignments(trainees);
    const nextId = targetId || trainees[0]?.trainee_id || null;
    setSelectedTraineeId(nextId);
    if (!nextId) {
      setWorkspace(null);
      setScheduleDraft(emptySchedule());
      return;
    }
    const details = await api.get(`/training/trainees/${nextId}`);
    setWorkspace(details.data);
    setScheduleDraft(normalizeSchedule(details.data.schedule));
  }

  useEffect(() => {
    if (role === "trainer") {
      loadTrainerView();
      return;
    }
    loadHrView();
  }, [role]);

  async function selectTrainee(traineeId) {
    await loadTrainerView(traineeId);
  }

  async function createTask() {
    await api.post("/training/tasks", { traineeId: selectedTraineeId, ...taskForm });
    setTaskForm({ title: "", description: "", dueAt: "" });
    await selectTrainee(selectedTraineeId);
    setMessage("Task created.");
  }

  async function saveSchedule() {
    await api.put(`/training/trainees/${selectedTraineeId}/schedule`, {
      days: scheduleDraft.filter((day) => day.active),
    });
    await selectTrainee(selectedTraineeId);
    setMessage("Schedule saved.");
  }

  async function saveAttendance() {
    await api.post("/training/attendance", {
      traineeId: selectedTraineeId,
      ...attendanceForm,
    });
    setAttendanceForm((current) => ({ ...current, notes: "" }));
    await selectTrainee(selectedTraineeId);
    setMessage("Attendance saved.");
  }

  async function createMeeting() {
    await api.post("/training/meetings", {
      traineeId: selectedTraineeId,
      ...meetingForm,
      durationMinutes: Number(meetingForm.durationMinutes || 60),
    });
    setMeetingForm({ scheduledAt: "", durationMinutes: 60, notes: "" });
    await selectTrainee(selectedTraineeId);
    setMessage("Meeting scheduled.");
  }

  async function updateTaskStatus(taskId, status) {
    await api.patch(`/training/tasks/${taskId}/status`, { status });
    await selectTrainee(selectedTraineeId);
  }

  async function toggleExamPermission(trainerId, nextValue) {
    await api.patch(`/hr/trainers/${trainerId}/exam-permission`, {
      canManageCompanyExam: nextValue,
    });
    await reloadHrDashboard("Exam permission updated.");
  }

  async function toggleExamReviewPermission(trainerId, nextValue) {
    await api.patch(`/hr/trainers/${trainerId}/exam-review-permission`, {
      canReviewCompanyExam: nextValue,
    });
    await reloadHrDashboard("Exam review permission updated.");
  }

  async function toggleInterviewPermission(trainerId, nextValue) {
    await api.patch(`/hr/trainers/${trainerId}/interview-permission`, {
      canConductInterview: nextValue,
    });
    await reloadHrDashboard("Interview permission updated.");
  }

  if (role !== "trainer") {
    return (
      <section className="hr-page">
        <div className="hr-page-header hr-s1">
          <h2>Trainers</h2>
          <p>Manage trainer permissions and assignments.</p>
        </div>
        {message ? <div className="hr-alert hr-alert-success">{message}</div> : null}
        <div className="trainer-cards-grid hr-s2">
          {trainers.map((trainer) => (
            <div className="trainer-card" key={trainer.id}>
              <div className="trainer-card-header">
                <div className="trainer-avatar">{trainer.full_name?.slice(0, 2).toUpperCase()}</div>
                <div className="trainer-card-name-block">
                  <p className="trainer-card-name">{trainer.full_name}</p>
                  <p className="trainer-card-email">{trainer.email}</p>
                </div>
              </div>
              <div className="trainer-card-body">
                <div className="trainer-permissions">
                  <div className="trainer-permission-row">
                    <span className="permission-label">Exam Access</span>
                    <button
                      className={`permission-toggle-btn ${trainer.can_manage_company_exam ? "is-enabled" : "is-disabled"}`}
                      type="button"
                      onClick={() => toggleExamPermission(trainer.id, !trainer.can_manage_company_exam)}
                    >
                      {trainer.can_manage_company_exam ? "Disable" : "Enable"}
                    </button>
                  </div>

                  <div className="trainer-permission-row">
                    <span className="permission-label">Exam Review</span>
                    <button
                      className={`permission-toggle-btn ${trainer.can_review_company_exam ? "is-enabled" : "is-disabled"}`}
                      type="button"
                      onClick={() => toggleExamReviewPermission(trainer.id, !trainer.can_review_company_exam)}
                    >
                      {trainer.can_review_company_exam ? "Disable" : "Enable"}
                    </button>
                  </div>

                  <div className="trainer-permission-row">
                    <span className="permission-label">Interview Access</span>
                    <button
                      className={`permission-toggle-btn ${trainer.can_conduct_interview ? "is-enabled" : "is-disabled"}`}
                      type="button"
                      onClick={() => toggleInterviewPermission(trainer.id, !trainer.can_conduct_interview)}
                    >
                      {trainer.can_conduct_interview ? "Disable" : "Enable"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="hr-card">
          <div className="hr-card-header">
            <h3 className="hr-card-title">Trainer - Trainee Mapping</h3>
            <span className="hr-badge hr-badge-sky">{assignments.length} total</span>
          </div>
          {assignments.length === 0 ? (
            <div className="hr-empty">No assignments yet.</div>
          ) : (
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Trainer</th>
                    <th>Trainee</th>
                    <th>Email</th>
                    <th>Track</th>
                    <th>Assigned</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((item) => (
                    <tr key={item.id}>
                      <td>{item.trainer_name}</td>
                      <td><span className="hr-cell-name">{item.trainee_name}</span></td>
                      <td><span className="hr-cell-sub">{item.trainee_email || "-"}</span></td>
                      <td><span className="hr-badge hr-badge-violet">{item.track}</span></td>
                      <td><span className="hr-cell-sub">{new Date(item.assigned_at).toLocaleDateString()}</span></td>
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

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>Trainer Workspace</h2>
        <p>Assigned trainees, direct chat, tasks, weekly schedule, attendance, and meetings.</p>
      </div>
      {message ? <div className="hr-alert hr-alert-success">{message}</div> : null}

      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: "1rem" }}>
        <div className="hr-card">
          <div className="hr-card-header">
            <h3 className="hr-card-title">My Trainees</h3>
          </div>
          <div className="hr-card-body">
            {assignments.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTrainee(item.trainee_id)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  marginBottom: ".8rem",
                  padding: ".9rem",
                  borderRadius: "12px",
                  border: selectedTraineeId === item.trainee_id ? "1px solid var(--hr-c-indigo)" : "1px solid var(--hr-sl-200)",
                  background: selectedTraineeId === item.trainee_id ? "rgba(79,70,229,.08)" : "#fff",
                }}
              >
                <strong>{item.trainee_name}</strong>
                <div className="hr-cell-sub">{item.trainee_email}</div>
                <div className="hr-cell-sub">{item.track}</div>
              </button>
            ))}
          </div>
        </div>

        {!workspace ? (
          <div className="hr-card"><div className="hr-empty">No trainee assigned yet.</div></div>
        ) : (
          <div style={{ display: "grid", gap: "1rem" }}>
            <div className="hr-card">
              <div className="hr-card-header">
                <h3 className="hr-card-title">{workspace.trainee?.full_name}</h3>
                <div style={{ display: "flex", gap: ".6rem" }}>
                  <Link className="hr-table-btn hr-table-btn-action" to={`/messages?contactUserId=${workspace.trainee?.id}`}>Messages</Link>
                  <Link className="hr-table-btn" to="/interviews">Interviews</Link>
                </div>
              </div>
              <div className="hr-card-body" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: ".8rem" }}>
                <div className="hr-stat"><span className="hr-stat-value">{workspace.tasks?.length || 0}</span><span className="hr-stat-label">Tasks</span></div>
                <div className="hr-stat"><span className="hr-stat-value">{workspace.meetings?.length || 0}</span><span className="hr-stat-label">Meetings</span></div>
                <div className="hr-stat"><span className="hr-stat-value">{workspace.hoursSummary?.attendedDays || 0}</span><span className="hr-stat-label">Present Days</span></div>
                <div className="hr-stat"><span className="hr-stat-value">{workspace.hoursSummary?.totalHours || 0}</span><span className="hr-stat-label">Hours</span></div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div className="hr-card">
                <div className="hr-card-header"><h3 className="hr-card-title">Create Task</h3></div>
                <div className="hr-card-body">
                  <div className="hr-field"><span className="hr-field-label">Title</span><input value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} /></div>
                  <div className="hr-field"><span className="hr-field-label">Due at</span><input type="datetime-local" value={taskForm.dueAt} onChange={(e) => setTaskForm({ ...taskForm, dueAt: e.target.value })} /></div>
                  <div className="hr-field"><span className="hr-field-label">Description</span><textarea value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} /></div>
                  <button className="hr-btn hr-btn-primary" type="button" onClick={createTask}>Create</button>
                </div>
              </div>

              <div className="hr-card">
                <div className="hr-card-header"><h3 className="hr-card-title">Schedule Meeting</h3></div>
                <div className="hr-card-body">
                  <div className="hr-field"><span className="hr-field-label">When</span><input type="datetime-local" value={meetingForm.scheduledAt} onChange={(e) => setMeetingForm({ ...meetingForm, scheduledAt: e.target.value })} /></div>
                  <div className="hr-field"><span className="hr-field-label">Duration minutes</span><input type="number" min="15" value={meetingForm.durationMinutes} onChange={(e) => setMeetingForm({ ...meetingForm, durationMinutes: e.target.value })} /></div>
                  <div className="hr-field"><span className="hr-field-label">Notes</span><textarea value={meetingForm.notes} onChange={(e) => setMeetingForm({ ...meetingForm, notes: e.target.value })} /></div>
                  <button className="hr-btn hr-btn-primary" type="button" onClick={createMeeting}>Schedule</button>
                </div>
              </div>
            </div>

            <div className="hr-card">
              <div className="hr-card-header">
                <h3 className="hr-card-title">Weekly Schedule</h3>
                <button className="hr-btn hr-btn-primary" type="button" onClick={saveSchedule}>Save</button>
              </div>
              <div className="hr-card-body">
                <div className="hr-table-wrap">
                  <table className="hr-table">
                    <thead><tr><th>Day</th><th>On</th><th>Start</th><th>End</th><th>Break</th><th>Notes</th></tr></thead>
                    <tbody>
                      {scheduleDraft.map((day, index) => (
                        <tr key={day.weekday}>
                          <td>{labelDay(day.weekday)}</td>
                          <td><input type="checkbox" checked={day.active} onChange={(e) => setScheduleDraft((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, active: e.target.checked } : item))} /></td>
                          <td><input type="time" value={day.startTime} onChange={(e) => setScheduleDraft((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, startTime: e.target.value } : item))} /></td>
                          <td><input type="time" value={day.endTime} onChange={(e) => setScheduleDraft((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, endTime: e.target.value } : item))} /></td>
                          <td>
                            <div style={{ display: "flex", gap: ".4rem" }}>
                              <input type="time" value={day.breakStart} onChange={(e) => setScheduleDraft((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, breakStart: e.target.value } : item))} />
                              <input type="time" value={day.breakEnd} onChange={(e) => setScheduleDraft((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, breakEnd: e.target.value } : item))} />
                            </div>
                          </td>
                          <td><input value={day.notes} onChange={(e) => setScheduleDraft((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, notes: e.target.value } : item))} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div className="hr-card">
                <div className="hr-card-header"><h3 className="hr-card-title">Attendance</h3></div>
                <div className="hr-card-body">
                  <div className="hr-form-row">
                    <div className="hr-field"><span className="hr-field-label">Date</span><input type="date" value={attendanceForm.attendanceDate} onChange={(e) => setAttendanceForm({ ...attendanceForm, attendanceDate: e.target.value })} /></div>
                    <div className="hr-field"><span className="hr-field-label">Status</span><select value={attendanceForm.attended ? "yes" : "no"} onChange={(e) => setAttendanceForm({ ...attendanceForm, attended: e.target.value === "yes" })}><option value="yes">Present</option><option value="no">Absent</option></select></div>
                  </div>
                  <div className="hr-field"><span className="hr-field-label">Notes</span><textarea value={attendanceForm.notes} onChange={(e) => setAttendanceForm({ ...attendanceForm, notes: e.target.value })} /></div>
                  <button className="hr-btn hr-btn-primary" type="button" onClick={saveAttendance}>Save</button>
                  <div className="hr-table-wrap" style={{ marginTop: "1rem" }}>
                    <table className="hr-table">
                      <thead><tr><th>Date</th><th>Status</th><th>Hours</th></tr></thead>
                      <tbody>
                        {(workspace.attendance || []).map((item) => (
                          <tr key={item.id}>
                            <td>{new Date(item.attendance_date).toLocaleDateString()}</td>
                            <td>{item.attended ? "Present" : "Absent"}</td>
                            <td>{Number(item.worked_minutes || 0) / 60}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="hr-card">
                <div className="hr-card-header"><h3 className="hr-card-title">Tasks & Meetings</h3></div>
                <div className="hr-card-body">
                  <div className="hr-table-wrap">
                    <table className="hr-table">
                      <thead><tr><th>Task</th><th>Due</th><th>Status</th><th></th></tr></thead>
                      <tbody>
                        {(workspace.tasks || []).map((task) => (
                          <tr key={task.id}>
                            <td><span className="hr-cell-name">{task.title}</span><span className="hr-cell-sub">{task.description || "-"}</span></td>
                            <td>{new Date(task.due_at).toLocaleString()}</td>
                            <td>{task.status}</td>
                            <td><button className="hr-table-btn hr-table-btn-action" type="button" onClick={() => updateTaskStatus(task.id, task.status === "completed" ? "pending" : "completed")}>{task.status === "completed" ? "Reopen" : "Done"}</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="hr-table-wrap" style={{ marginTop: "1rem" }}>
                    <table className="hr-table">
                      <thead><tr><th>Meeting</th><th>Duration</th><th>Open</th></tr></thead>
                      <tbody>
                        {(workspace.meetings || []).map((meeting) => {
                          const token = new URL(meeting.meeting_link).searchParams.get("token");
                          return (
                            <tr key={meeting.id}>
                              <td>{new Date(meeting.scheduled_at).toLocaleString()}</td>
                              <td>{meeting.duration_minutes} min</td>
                              <td><Link to={`/interviews/${meeting.room_name}?token=${token}`}>Room</Link></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default TrainersPage;
