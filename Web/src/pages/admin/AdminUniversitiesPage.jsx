import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";

function AdminUniversitiesPage() {
  const navigate = useNavigate();
  const [universities, setUniversities] = useState([]);
  const [search, setSearch] = useState("");
  const [subscriptionFilter, setSubscriptionFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadUniversities(nextSearch = search, nextFilter = subscriptionFilter) {
    setLoading(true);
    setError("");

    try {
      const response = await api.get("/admin/universities", {
        params: {
          search: nextSearch,
          subscriptionStatus: nextFilter,
        },
      });
      setUniversities(response.data.universities || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load universities.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUniversities();
  }, []);

  return (
    <section>
      <div className="panel admin-hero">
        <div>
          <p className="admin-kicker">Admin Universities</p>
          <h2>Universities</h2>
          <p>
            Detailed university list with contact details, email domain, student totals,
            completed training, active contracts, and subscription state.
          </p>
        </div>
      </div>

      {error ? <div className="error-text">{error}</div> : null}

      <article className="panel">
        <div className="row-between admin-toolbar">
          <div>
            <h3>University Directory</h3>
            <p>Search and filter universities by subscription state.</p>
          </div>
          <div className="admin-filter-row">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by university, admin email, or student domain"
            />
            <select
              value={subscriptionFilter}
              onChange={(event) => setSubscriptionFilter(event.target.value)}
            >
              <option value="all">All subscriptions</option>
              <option value="active">Active subscription</option>
              <option value="inactive">Inactive subscription</option>
            </select>
            <button type="button" onClick={() => loadUniversities(search, subscriptionFilter)}>
              Apply
            </button>
          </div>
        </div>

        {loading ? (
          <p>Loading universities...</p>
        ) : (
          <div className="table">
            <div className="table-head admin-university-grid">
              <span>University</span>
              <span>Admin</span>
              <span>Contact</span>
              <span>Student Domain</span>
              <span>Students</span>
              <span>Completed</span>
              <span>Contracts</span>
              <span>Subscription</span>
              <span>Chat</span>
            </div>

            {universities.map((university) => (
              <div className="table-row admin-university-grid" key={university.id}>
                <span>
                  <strong>{university.name}</strong>
                  <small>Status: {university.status}</small>
                </span>
                <span>
                  <strong>{university.admin_name || "No admin"}</strong>
                  <small>{university.admin_email || "-"}</small>
                </span>
                <span>
                  <strong>{university.contact_email}</strong>
                  <small>{university.contact_phone || "No phone"}</small>
                </span>
                <span>{university.student_email_domain}</span>
                <span>{university.students_count || 0}</span>
                <span>{university.completed_training_count || 0}</span>
                <span>{university.active_contracts_count || 0}</span>
                <span>
                  <strong>{university.subscription_status}</strong>
                  <small>
                    {university.plan_type || "-"} | ends {university.ends_at || "-"}
                  </small>
                </span>
                <span>
                  {university.admin_user_id ? (
                    <button type="button" onClick={() => navigate(`/messages?contactUserId=${university.admin_user_id}`)}>
                      Chat with University
                    </button>
                  ) : (
                    "No admin"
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

export default AdminUniversitiesPage;
