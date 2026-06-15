import { Link } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import api from "../../services/api";

function UniversityDashboardPage() {
  const [data, setData] = useState({
    university: null,
    subscription: null,
    trainees: [],
    contracts: [],
    companies: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      setLoading(true);
      setError("");
      try {
        const response = await api.get("/universities/dashboard");
        setData({
          university: response.data.university || null,
          subscription: response.data.subscription || null,
          trainees: response.data.trainees || [],
          contracts: response.data.contracts || [],
          companies: response.data.companies || [],
        });
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load university overview.");
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, []);

  const stats = useMemo(() => {
    const activeContracts = data.contracts.filter((item) => item.status === "active");
    const pendingContracts = data.contracts.filter((item) => item.status === "pending");
    const completedTrainees = data.trainees.filter((item) => item.has_completed_training);
    const reviewedReports = data.trainees.reduce(
      (total, trainee) =>
        total +
        (trainee.weekly_reports || []).filter((report) => report.viewed_by_university).length,
      0,
    );

    return {
      activeContracts,
      pendingContracts,
      completedTrainees,
      reviewedReports,
    };
  }, [data.contracts, data.trainees]);

  if (loading) {
    return <section><div className="panel"><p>Loading university overview...</p></div></section>;
  }

  if (error || !data.university) {
    return <section><div className="panel"><p>{error || "University profile not found."}</p></div></section>;
  }

  return (
    <section>
      <div className="panel university-hero">
        <div>
          <p className="admin-kicker">University Portal</p>
          <h2>{data.university.name}</h2>
          <p>
            Split workspace for student weekly reports and company contracts, with a
            dedicated page for each responsibility.
          </p>
        </div>
        <div className="university-badges">
          <span className="role-pill">Student domain: {data.university.student_email_domain}</span>
          <span className="role-pill">
            Subscription: {data.subscription?.status || "unknown"}
          </span>
        </div>
      </div>

      <div className="cards-grid">
        <article className="panel">
          <h3>Students</h3>
          <p className="metric-value">{data.trainees.length}</p>
        </article>
        <article className="panel">
          <h3>Reviewed Weekly Reports</h3>
          <p className="metric-value">{stats.reviewedReports}</p>
        </article>
        <article className="panel">
          <h3>Active Contracts</h3>
          <p className="metric-value">{stats.activeContracts.length}</p>
        </article>
        <article className="panel">
          <h3>Completed Training</h3>
          <p className="metric-value">{stats.completedTrainees.length}</p>
        </article>
      </div>

      <div className="overview-split">
        <article className="panel">
          <h3>Students Page</h3>
          <p>
            Open the students page to review each trainee, inspect all 20 weekly reports,
            add university notes, and mark each report as seen.
          </p>
          <p>
            {data.trainees.length} matched students and {stats.completedTrainees.length} completed
            training records are currently linked to this domain.
          </p>
          <Link className="plus-link" to="/university/students" aria-label="Open students page">
            +
          </Link>
        </article>

        <article className="panel">
          <h3>Contracts Page</h3>
          <p>
            Open the contracts page to review active and pending contracts, read training
            plans, and request a new contract with another company.
          </p>
          <p>
            {stats.activeContracts.length} active contracts and {stats.pendingContracts.length} pending
            requests are currently tracked.
          </p>
          <Link className="plus-link" to="/university/contracts" aria-label="Open contracts page">
            +
          </Link>
        </article>
      </div>
    </section>
  );
}

export default UniversityDashboardPage;
