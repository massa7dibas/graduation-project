import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import api from "../../services/api";

function AdminDashboardPage() {
  const [data, setData] = useState({ companies: [], universities: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      setLoading(true);
      setError("");
      try {
        const response = await api.get("/admin/dashboard");
        setData({
          companies: response.data.companies || [],
          universities: response.data.universities || [],
        });
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load admin overview.");
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, []);

  const expiredCompanies = data.companies.filter((item) =>
    ["expired", "inactive", "missing"].includes(item.subscription_status),
  );
  const inactiveCompanies = data.companies.filter((item) => !item.is_active);
  const expiringUniversities = data.universities.filter((item) =>
    ["expired", "inactive", "missing"].includes(item.subscription_status),
  );

  return (
    <section>
      <div className="panel admin-hero">
        <div>
          <p className="admin-kicker">Site Management</p>
          <h2>Admin Overview</h2>
          <p>
            Separate control for companies and universities, with real data from the
            database and HR-linked ownership.
          </p>
        </div>
      </div>

      {error ? <div className="error-text">{error}</div> : null}

      <div className="cards-grid">
        <article className="panel">
          <h3>Total Companies</h3>
          <p className="metric-value">{loading ? "..." : data.companies.length}</p>
        </article>
        <article className="panel">
          <h3>Total Universities</h3>
          <p className="metric-value">{loading ? "..." : data.universities.length}</p>
        </article>
        <article className="panel">
          <h3>Company Renewals</h3>
          <p className="metric-value">{loading ? "..." : expiredCompanies.length}</p>
        </article>
        <article className="panel">
          <h3>Inactive Companies</h3>
          <p className="metric-value">{loading ? "..." : inactiveCompanies.length}</p>
        </article>
      </div>

      <div className="overview-split">
        <article className="panel">
          <h3>Companies Workspace</h3>
          <p>
            Open the dedicated companies page to manage activation, subscriptions, HR
            contact information, trainer counts, trainee counts, and completion totals.
          </p>
          <p>
            {loading
              ? "Loading company summary..."
              : `${data.companies.length} companies found, ${expiredCompanies.length} need subscription follow-up, and ${inactiveCompanies.length} are currently deactivated.`}
          </p>
          <Link className="plus-link" to="/admin/companies" aria-label="Open companies page">
            +
          </Link>
        </article>

        <article className="panel">
          <h3>Universities Workspace</h3>
          <p>
            Open the dedicated universities page to review student domains, contracts,
            student totals, completed training, and subscription state.
          </p>
          <p>
            {loading
              ? "Loading university summary..."
              : `${data.universities.length} universities found, and ${expiringUniversities.length} need subscription follow-up.`}
          </p>
          <Link className="plus-link" to="/admin/universities" aria-label="Open universities page">
            +
          </Link>
        </article>
      </div>
    </section>
  );
}

export default AdminDashboardPage;
