import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";

function CompaniesPage() {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadCompanies() {
    try {
      setLoading(true);
      const response = await api.get("/companies");
      // Trust the server response. The API already applies trainee/university contract rules.
      setCompanies(response.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load companies");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCompanies();
  }, []);

  function handleApply(company) {
    const target = `/companies/apply/${company.id}`;

    navigate(target);
  }

  return (
    <section>
      <h2>Companies</h2>
      <p>
        Browse available companies and submit your application. If your trainee email
        belongs to a university domain, only contracted companies will appear here.
      </p>

      <article className="panel">
        <h3>Companies</h3>
        {error ? <p className="error-text">{error}</p> : null}
        {loading ? <p>Loading...</p> : null}
        <div className="table">
          <div className="table-head five-cols">
            <span>Name</span>
            <span>Email</span>
            <span>Industry</span>
            <span>Application Status</span>
            <span>Apply</span>
          </div>
          {companies.map((company) => (
            <div className="table-row five-cols" key={company.id}>
              <span>{company.name}</span>
              <span>{company.email}</span>
              <span>{company.industry}</span>
              <span>{company.application_status || "-"}</span>
              <span>
                <button
                  type="button"
                  onClick={() => handleApply(company)}
                  disabled={
                    company.application_status && company.application_status !== "rejected"
                  }
                >
                  Apply
                </button>
              </span>
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}

export default CompaniesPage;
