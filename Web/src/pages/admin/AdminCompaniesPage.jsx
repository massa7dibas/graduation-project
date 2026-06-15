import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";

function AdminCompaniesPage() {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [search, setSearch] = useState("");
  const [subscriptionFilter, setSubscriptionFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadCompanies(nextSearch = search, nextFilter = subscriptionFilter) {
    setLoading(true);
    setError("");

    try {
      const response = await api.get("/admin/companies", {
        params: {
          search: nextSearch,
          subscriptionStatus: nextFilter,
        },
      });
      setCompanies(response.data.companies || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load companies.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCompanies();
  }, []);

  async function handleToggle(companyId, nextValue) {
    setMessage("");
    setError("");
    try {
      const response = await api.patch(`/admin/companies/${companyId}/activation`, {
        isActive: nextValue,
      });
      setMessage(response.data?.message || "Company activation updated.");
      await loadCompanies();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update company activation.");
    }
  }

  return (
    <section>
      <div className="panel admin-hero">
        <div>
          <p className="admin-kicker">Admin Companies</p>
          <h2>Companies</h2>
          <p>
            Detailed company list from the database, including the responsible HR,
            subscription state, activation, and training metrics.
          </p>
        </div>
      </div>

      {message ? <div className="success-text">{message}</div> : null}
      {error ? <div className="error-text">{error}</div> : null}

      <article className="panel">
        <div className="row-between admin-toolbar">
          <div>
            <h3>Company Directory</h3>
            <p>Search, filter subscriptions, and activate or deactivate a company.</p>
          </div>
          <div className="admin-filter-row">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by company, HR, email, or industry"
            />
            <select
              value={subscriptionFilter}
              onChange={(event) => setSubscriptionFilter(event.target.value)}
            >
              <option value="all">All subscriptions</option>
              <option value="active">Active subscription</option>
              <option value="inactive">Inactive subscription</option>
            </select>
            <button type="button" onClick={() => loadCompanies(search, subscriptionFilter)}>
              Apply
            </button>
          </div>
        </div>

        {loading ? (
          <p>Loading companies...</p>
        ) : (
          <div className="table">
            <div className="table-head admin-company-detail-grid">
              <span>Company</span>
              <span>HR Owner</span>
              <span>Contact</span>
              <span>Subscription</span>
              <span>Rating</span>
              <span>Trainers</span>
              <span>Trainees</span>
              <span>Completed</span>
              <span>Activation</span>
              <span>Chat</span>
            </div>

            {companies.map((company) => (
              <div className="table-row admin-company-detail-grid" key={company.id}>
                <span>
                  <strong>{company.name}</strong>
                  <small>{company.industry}</small>
                </span>
                <span>
                  <strong>{company.hr_name || "No HR assigned"}</strong>
                  <small>{company.hr_email || "-"}</small>
                </span>
                <span>
                  <strong>{company.email}</strong>
                  <small>{company.contact_phone || "No phone"}</small>
                </span>
                <span>
                  <strong>{company.subscription_status}</strong>
                  <small>
                    {company.plan_type || "-"} | ends {company.ends_at || "-"}
                  </small>
                </span>
                <span>{Number(company.rating_score || 0).toFixed(1)}</span>
                <span>{company.trainers_count || 0}</span>
                <span>{company.trainees_count || 0}</span>
                <span>{company.completed_training_count || 0}</span>
                <span>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={Boolean(company.is_active)}
                      onChange={(event) => handleToggle(company.id, event.target.checked)}
                    />
                    <span>{company.is_active ? "Active" : "Deactivated"}</span>
                  </label>
                </span>
                <span>
                  {company.hr_user_id ? (
                    <button type="button" onClick={() => navigate(`/messages?contactUserId=${company.hr_user_id}`)}>
                      Chat with HR
                    </button>
                  ) : (
                    "No HR"
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}

export default AdminCompaniesPage;
