import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "../../services/api";
import { getSession } from "../../services/session";

function CompanyApplicationPage() {
  const { companyId } = useParams();
  const navigate = useNavigate();
  const session = getSession();

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    gpaValue: "",
    gpaScale: "4",
    message: "",
    cv: null,
  });

  useEffect(() => {
    const role = session?.user?.role;
    if (!session?.token || !session?.user) {
      navigate(`/login?redirect=${encodeURIComponent(`/companies/apply/${companyId}`)}&role=trainee`, {
        replace: true,
      });
      return;
    }

    if (role === "hr") {
      navigate("/hr", { replace: true });
      return;
    }

    if (role === "trainer") {
      navigate("/trainers", { replace: true });
      return;
    }

    if (role !== "trainee") {
      navigate("/", { replace: true });
    }
  }, [companyId, navigate, session]);

  useEffect(() => {
    async function loadCompanies() {
      try {
        const response = await api.get("/companies");
        setCompanies(response.data);
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load company");
      } finally {
        setLoading(false);
      }
    }

    loadCompanies();
  }, []);

  const company = useMemo(
    () => companies.find((item) => Number(item.id) === Number(companyId)),
    [companies, companyId]
  );

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const fullNameParts = form.fullName.trim().split(/\s+/).filter(Boolean);
    if (fullNameParts.length < 4) {
      setError("Please enter your full 4-part name");
      return;
    }

    if (!form.cv) {
      setError("Please upload your CV");
      return;
    }

    const body = new FormData();
    body.append("fullName", form.fullName);
    body.append("gpaValue", form.gpaValue);
    body.append("gpaScale", form.gpaScale);
    body.append("message", form.message);
    body.append("cv", form.cv);

    try {
      setSubmitting(true);
      await api.post(`/companies/${companyId}/apply`, body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setSuccess("Application submitted successfully");
      navigate("/companies", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Failed to submit application");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <section className="panel"><p>Loading...</p></section>;

  if (!company) {
    return (
      <section className="panel">
        <h2>Company not found</h2>
        <Link to="/companies">Back to companies</Link>
      </section>
    );
  }

  return (
    <section>
      <h2>Apply to {company.name}</h2>
      <p>Fill your information and submit your CV.</p>

      <article className="panel">
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-field">
            <span>Full Name (4 parts)</span>
            <input
              value={form.fullName}
              onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              required
            />
          </label>

          <label className="auth-field">
            <span>GPA Scale</span>
            <select
              value={form.gpaScale}
              onChange={(event) => setForm({ ...form, gpaScale: event.target.value })}
            >
              <option value="4">GPA (4)</option>
              <option value="100">Percentage (100)</option>
            </select>
          </label>

          <label className="auth-field">
            <span>GPA Value</span>
            <input
              type="number"
              min="0"
              max={form.gpaScale === "4" ? "4" : "100"}
              step="0.01"
              value={form.gpaValue}
              onChange={(event) => setForm({ ...form, gpaValue: event.target.value })}
              required
            />
          </label>

          <label className="auth-field">
            <span>Application Message</span>
            <textarea
              className="text-area"
              value={form.message}
              onChange={(event) => setForm({ ...form, message: event.target.value })}
              required
            />
          </label>

          <label className="auth-field">
            <span>CV (PDF, DOC, DOCX)</span>
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              onChange={(event) => setForm({ ...form, cv: event.target.files?.[0] || null })}
              required
            />
          </label>

          <button type="submit" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit Application"}
          </button>
        </form>

        {error ? <p className="error-text">{error}</p> : null}
        {success ? <p className="success-text">{success}</p> : null}
      </article>
    </section>
  );
}

export default CompanyApplicationPage;
