import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import api from "../../services/api";
import { requestSecureFullscreen } from "../../services/secureExam";
import "../hr/hr-modern.css";

function formatStatus(status) {
  if (!status) return "Not started";
  if (status === "under_review") return "Under review";
  return status;
}

function TraineePage() {
  const [profile, setProfile] = useState({ user: null, assignment: null, invitations: [] });
  const [workspace, setWorkspace] = useState({ tasks: [], schedule: [], attendance: [], meetings: [], hoursSummary: null });

  useEffect(() => {
    async function load() {
      const [profileRes, workspaceRes] = await Promise.all([
        api.get("/trainees/me"),
        api.get("/training/workspace"),
      ]);
      setProfile(profileRes.data);
      setWorkspace(workspaceRes.data);
    }

    load();
  }, []);

  async function markTaskComplete(taskId, nextStatus) {
    await api.patch(`/training/tasks/${taskId}/status`, { status: nextStatus });
    const workspaceRes = await api.get("/training/workspace");
    setWorkspace(workspaceRes.data);
  }

  return (
    <section className="hr-page">
      <div className="hr-page-header hr-s1">
        <h2>Trainee Dashboard</h2>
        <p>Your trainer chat, tasks, agreed weekly schedule, meetings, and tracked attendance hours.</p>
      </div>

      <div className="hr-stats-row hr-s1">
        <div className="hr-stat">
          <span className="hr-stat-value">{workspace.tasks?.length ?? 0}</span>
          <span className="hr-stat-label">Tasks</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{workspace.meetings?.length ?? 0}</span>
          <span className="hr-stat-label">Meetings</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{workspace.hoursSummary?.attendedDays ?? 0}</span>
          <span className="hr-stat-label">Present Days</span>
        </div>
        <div className="hr-stat">
          <span className="hr-stat-value">{workspace.hoursSummary?.totalHours ?? 0}</span>
          <span className="hr-stat-label">Hours</span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
        <div className="hr-card">
          <div className="hr-card-header"><h3 className="hr-card-title">Profile</h3></div>
          <div className="hr-card-body">
            <p><strong>{profile.user?.full_name || "-"}</strong></p>
            <p>{profile.user?.email || "-"}</p>
            <p>Role: {profile.user?.role || "-"}</p>
          </div>
        </div>

        <div className="hr-card">
          <div className="hr-card-header">
            <h3 className="hr-card-title">Assigned Trainer</h3>
            <div style={{ display: "flex", gap: ".6rem" }}>
              {workspace.assignment?.trainer_id ? (
                <Link className="hr-table-btn hr-table-btn-action" to={`/messages?contactUserId=${workspace.assignment.trainer_id}`}>
                  Messages
                </Link>
              ) : null}
              <Link className="hr-table-btn" to="/interviews">Meetings</Link>
            </div>
          </div>
          <div className="hr-card-body">
            {profile.assignment ? (
              <>
                <p><strong>{profile.assignment.trainer_name}</strong></p>
                <p>{profile.assignment.trainer_email}</p>
                <p>Track: {profile.assignment.track}</p>
              </>
            ) : (
              <div className="hr-empty">No trainer assigned yet.</div>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
        <div className="hr-card">
          <div className="hr-card-header"><h3 className="hr-card-title">Weekly Schedule</h3></div>
          <div className="hr-card-body">
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead><tr><th>Day</th><th>Time</th><th>Break</th><th>Notes</th></tr></thead>
                <tbody>
                  {(workspace.schedule || []).map((item) => (
                    <tr key={item.id}>
                      <td>{item.weekday}</td>
                      <td>{String(item.start_time).slice(0, 5)} - {String(item.end_time).slice(0, 5)}</td>
                      <td>{item.break_start ? `${String(item.break_start).slice(0, 5)} - ${String(item.break_end).slice(0, 5)}` : "-"}</td>
                      <td>{item.notes || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="hr-card">
          <div className="hr-card-header"><h3 className="hr-card-title">Attendance</h3></div>
          <div className="hr-card-body">
            <div className="hr-table-wrap">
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
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
        <div className="hr-card">
          <div className="hr-card-header"><h3 className="hr-card-title">Tasks</h3></div>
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
                      <td>
                        {task.status !== "completed" ? (
                          <button className="hr-table-btn hr-table-btn-action" type="button" onClick={() => markTaskComplete(task.id, "completed")}>Done</button>
                        ) : (
                          <button className="hr-table-btn" type="button" onClick={() => markTaskComplete(task.id, "pending")}>Reopen</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="hr-card">
          <div className="hr-card-header"><h3 className="hr-card-title">Meetings</h3></div>
          <div className="hr-card-body">
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead><tr><th>When</th><th>Duration</th><th>Join</th></tr></thead>
                <tbody>
                  {(workspace.meetings || []).map((meeting) => {
                    const token = new URL(meeting.meeting_link).searchParams.get("token");
                    return (
                      <tr key={meeting.id}>
                        <td>{new Date(meeting.scheduled_at).toLocaleString()}</td>
                        <td>{meeting.duration_minutes} min</td>
                        <td><Link to={`/interviews/${meeting.room_name}?token=${token}`}>Open room</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div className="hr-card hr-s3">
        <div className="hr-card-header"><h3 className="hr-card-title">Authorized Exams</h3></div>
        <div className="hr-table-wrap">
          <table className="hr-table">
            <thead><tr><th>Exam</th><th>Company</th><th>Topics</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {(profile.invitations || []).map((inv) => (
                <tr key={inv.id}>
                  <td><span className="hr-cell-name">{inv.exam_title}</span></td>
                  <td>{inv.company_name}</td>
                  <td><span className="hr-cell-sub">{(inv.topics || []).join(", ") || "-"}</span></td>
                  <td>{formatStatus(inv.attempt_status)}</td>
                  <td>
                    {inv.attempt_status ? (
                      <span>Completed</span>
                    ) : (
                      <Link
                        to={`/my-exams/${inv.exam_id}`}
                        className="hr-table-btn hr-table-btn-action"
                        style={{ display: "inline-block", textDecoration: "none" }}
                        onClick={() => requestSecureFullscreen()}
                      >
                        Open Exam
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default TraineePage;
