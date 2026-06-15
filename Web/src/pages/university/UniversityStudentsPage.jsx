import { useEffect, useMemo, useState } from "react";
import api from "../../services/api";

function UniversityStudentsPage() {
  const [data, setData] = useState({ university: null, trainees: [] });
  const [finalReport, setFinalReport] = useState(null);
  const [selectedTraineeId, setSelectedTraineeId] = useState(null);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  async function loadStudents() {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/universities/trainees");
      setData({
        university: response.data.university || null,
        trainees: response.data.trainees || [],
      });
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load university students.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudents();
  }, []);

  const filteredTrainees = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    if (!normalizedSearch) {
      return data.trainees;
    }

    return data.trainees.filter((trainee) => {
      const companyName = trainee.company_name || "";
      return (
        String(trainee.full_name || "").toLowerCase().includes(normalizedSearch) ||
        String(trainee.email || "").toLowerCase().includes(normalizedSearch) ||
        String(companyName).toLowerCase().includes(normalizedSearch)
      );
    });
  }, [data.trainees, search]);

  const selectedTrainee = useMemo(() => {
    const fallbackId = selectedTraineeId || filteredTrainees[0]?.id;
    return filteredTrainees.find((item) => Number(item.id) === Number(fallbackId)) || null;
  }, [filteredTrainees, selectedTraineeId]);

  const openedWeekNumber = useMemo(() => {
    if (!selectedTrainee) return null;
    return selectedWeekNumber || selectedTrainee.weekly_reports?.[0]?.week_number || null;
  }, [selectedTrainee, selectedWeekNumber]);

  useEffect(() => {
    let cancelled = false;

    async function loadFinalReport() {
      if (!selectedTrainee?.id) {
        setFinalReport(null);
        return;
      }
      try {
        const response = await api.get(`/universities/trainees/${selectedTrainee.id}/final-report`);
        if (!cancelled) {
          setFinalReport(response.data?.report || null);
        }
      } catch (err) {
        if (!cancelled) {
          setFinalReport(null);
        }
      }
    }

    loadFinalReport();
    return () => {
      cancelled = true;
    };
  }, [selectedTrainee?.id]);

  async function handleSaveNote(weekNumber, note) {
    if (!selectedTrainee) return;
    try {
      await api.patch(`/universities/trainees/${selectedTrainee.id}/weekly-reports/${weekNumber}`, {
        universityNote: note,
      });
      setFeedback(`Saved university note for week ${weekNumber}.`);
      await loadStudents();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save university note.");
    }
  }

  async function handleToggleViewed(weekNumber, currentValue) {
    if (!selectedTrainee) return;
    try {
      await api.patch(`/universities/trainees/${selectedTrainee.id}/weekly-reports/${weekNumber}`, {
        viewedByUniversity: !currentValue,
      });
      setFeedback(
        !currentValue
          ? `Week ${weekNumber} marked as viewed by university.`
          : `Week ${weekNumber} marked as not viewed.`
      );
      await loadStudents();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update review status.");
    }
  }

  function getUnseenSubmittedCount(trainee) {
    return (trainee.weekly_reports || []).filter(
      (report) => String(report.summary || "").trim() && !report.viewed_by_university
    ).length;
  }

  if (loading) {
    return <section><div className="panel"><p>Loading university students...</p></div></section>;
  }

  if (error || !data.university) {
    return <section><div className="panel"><p>{error || "University profile not found."}</p></div></section>;
  }

  return (
    <section>
      <div className="panel university-hero">
        <div>
          <p className="admin-kicker">University Students</p>
          <h2>Students and Weekly Reports</h2>
          <p>
            Every trainee has 20 weekly report slots in the database. Empty weeks stay visible,
            and the university can add a note and mark each report as seen.
          </p>
        </div>
        <div className="university-badges">
          <span className="role-pill">Students: {data.trainees.length}</span>
          <span className="role-pill">
            Unseen submitted reports:{" "}
            {data.trainees.reduce((total, trainee) => total + getUnseenSubmittedCount(trainee), 0)}
          </span>
          <span className="role-pill">Domain: {data.university.student_email_domain}</span>
        </div>
      </div>

      {feedback ? <div className="success-text">{feedback}</div> : null}
      {error ? <div className="error-text">{error}</div> : null}

      <div className="overview-split">
        <article className="panel">
          <div className="row-between" style={{ marginBottom: "0.8rem" }}>
            <div>
              <h3>Student Directory</h3>
              <p className="overview-stat-note">Search by student name, email, or company.</p>
            </div>
            <input
              className="university-search-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search students..."
            />
          </div>
          <div className="overview-spotlight-list">
            {filteredTrainees.map((trainee) => (
              <button
                key={trainee.id}
                type="button"
                className={`university-student-card ${
                  Number(selectedTrainee?.id) === Number(trainee.id) ? "active" : ""
                }`}
                onClick={() => {
                  setSelectedTraineeId(trainee.id);
                  setSelectedWeekNumber(null);
                }}
              >
                <div className="row-between">
                  <strong>{trainee.full_name}</strong>
                  {getUnseenSubmittedCount(trainee) > 0 ? (
                    <span className="university-alert-badge">
                      {getUnseenSubmittedCount(trainee)} unseen
                    </span>
                  ) : null}
                </div>
                <span>{trainee.email}</span>
                <p>{trainee.has_completed_training ? "Completed training" : "Training in progress or not started"}</p>
              </button>
            ))}
            {filteredTrainees.length === 0 ? (
              <div className="panel">
                <p>No students matched your search.</p>
              </div>
            ) : null}
          </div>
        </article>

        <article className="panel">
          {selectedTrainee ? (
            <>
              <h3>{selectedTrainee.full_name}</h3>
              <p>{selectedTrainee.email}</p>
              <p>Final evaluation: {selectedTrainee.final_evaluation || "Not started"}</p>
              <p>Company: {selectedTrainee.company_name || "Not assigned"}</p>
            </>
          ) : (
            <>
              <h3>No student selected</h3>
              <p>Select a student from the directory to open the weekly reports.</p>
            </>
          )}
        </article>
      </div>

      {selectedTrainee ? (
        <>
          <article className="panel">
            <h3>Weekly Reports for {selectedTrainee.full_name}</h3>
            <div className="university-weekly-report-list">
              {(selectedTrainee.weekly_reports || []).map((report) => (
                <button
                  type="button"
                  className={`university-week-card ${
                    Number(openedWeekNumber) === Number(report.week_number) ? "active" : ""
                  }`}
                  key={report.week_number}
                  onClick={() => setSelectedWeekNumber(report.week_number)}
                >
                  <div className="row-between">
                    <div>
                      <div className="row-between" style={{ gap: "0.6rem", alignItems: "center" }}>
                        <strong>Week {report.week_number}</strong>
                        {String(report.summary || "").trim() && !report.viewed_by_university ? (
                          <span className="university-alert-badge">Submitted and unseen</span>
                        ) : null}
                      </div>
                      <p className="overview-stat-note">
                        {report.summary
                          ? report.summary.slice(0, 110) + (report.summary.length > 110 ? "..." : "")
                          : "This weekly report is still empty."}
                      </p>
                    </div>
                    <span className="role-pill">
                      {Number(openedWeekNumber) === Number(report.week_number) ? "Open" : "View"}
                    </span>
                  </div>

                  {Number(openedWeekNumber) === Number(report.week_number) ? (
                    <div className="university-week-expanded">
                      <div className="university-week-meta">
                        <span>Status: {report.summary ? "Filled" : "Empty"}</span>
                        <span>
                          University review: {report.viewed_by_university ? `Seen on ${String(report.viewed_at).slice(0, 10)}` : "Not viewed yet"}
                        </span>
                      </div>

                      <div className="university-week-body">
                        <p>{report.summary || "No report content was submitted for this week yet."}</p>
                      </div>

                      <div className="row-between">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleToggleViewed(report.week_number, report.viewed_by_university);
                          }}
                        >
                          {report.viewed_by_university ? "Viewed" : "Mark as Viewed"}
                        </button>
                      </div>

                      <label className="auth-field" onClick={(event) => event.stopPropagation()}>
                        <span>University Note</span>
                        <textarea
                          defaultValue={report.university_note}
                          placeholder="Write a note for this weekly report..."
                          onBlur={(event) => handleSaveNote(report.week_number, event.target.value)}
                        />
                      </label>
                    </div>
                  ) : null}
                </button>
              ))}
            </div>
          </article>

          {finalReport ? (
            <article className="panel">
              <div className="row-between" style={{ marginBottom: "0.8rem" }}>
                <div>
                  <h3>Final Report</h3>
                  <p className="overview-stat-note">
                    Submitted on {String(finalReport.submitted_at || "").slice(0, 10) || "-"} | Status: {finalReport.status}
                  </p>
                </div>
                <span className="role-pill">
                  {finalReport.status === "viewed" ? "Viewed" : "Submitted"}
                </span>
              </div>
              <div className="university-week-body">
                {(finalReport.answers || []).map((answer) => (
                  <div key={answer.id || answer.question_id} style={{ marginBottom: "1rem" }}>
                    <strong>{answer.question_text}</strong>
                    <p>{answer.answer_text || "No answer provided."}</p>
                  </div>
                ))}
              </div>
            </article>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export default UniversityStudentsPage;
