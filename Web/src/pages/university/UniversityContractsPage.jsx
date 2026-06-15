import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { resolveAssetUrl } from "../../services/assetUrl";

function UniversityContractsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState({
    university: null,
    subscription: null,
    contracts: [],
    companies: [],
  });
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [changeComments, setChangeComments] = useState({});
  const [cancelReasons, setCancelReasons] = useState({});
  const [actionLoading, setActionLoading] = useState({});

  async function loadContracts() {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/universities/contracts");
      setData({
        university: response.data.university || null,
        subscription: response.data.subscription || null,
        contracts: response.data.contracts || [],
        companies: response.data.companies || [],
      });
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load university contracts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadContracts();
  }, []);

  const availableCompanies = useMemo(() => {
    const existingIds = new Set(
      data.contracts
        .filter((item) => ["pending", "active", "change_requested"].includes(item.status))
        .map((item) => Number(item.company_id))
    );
    const normalizedSearch = search.trim().toLowerCase();

    return data.companies.filter((company) => {
      if (existingIds.has(Number(company.id))) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return (
        String(company.name || "").toLowerCase().includes(normalizedSearch) ||
        String(company.email || "").toLowerCase().includes(normalizedSearch) ||
        String(company.industry || "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [data.companies, data.contracts, search]);

  async function handleRequestContract(companyId) {
    setError("");
    setFeedback("");
    try {
      const response = await api.post("/universities/contracts", { companyId });
      setFeedback(response.data?.message || "Contract request submitted to the company HR.");
      await loadContracts();
      navigate(`/messages?contractId=${response.data?.contract?.id || ""}`);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to request contract.");
    }
  }

  async function handleRequestPlanChange(contractId) {
    const comment = String(changeComments[contractId] || "").trim();
    if (!comment) {
      setFeedback("");
      setError("Please write a comment for the plan change request.");
      return;
    }

    setActionLoading((current) => ({ ...current, [`change-${contractId}`]: true }));
    setError("");
    setFeedback("");
    try {
      const response = await api.post(`/universities/contracts/${contractId}/change-request`, { comment });
      setFeedback(response.data?.message || "Plan change request sent.");
      setChangeComments((current) => ({ ...current, [contractId]: "" }));
      setData((current) => ({
        ...current,
        contracts: current.contracts.map((item) =>
          Number(item.id) === Number(contractId) ? { ...item, ...(response.data?.contract || {}) } : item
        ),
      }));
      await loadContracts();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to request plan change.");
    } finally {
      setActionLoading((current) => ({ ...current, [`change-${contractId}`]: false }));
    }
  }

  async function handleCancelContract(contractId) {
    const reason = String(cancelReasons[contractId] || "").trim();
    if (!reason) {
      setFeedback("");
      setError("Please write a reason before cancelling the contract.");
      return;
    }

    setActionLoading((current) => ({ ...current, [`cancel-${contractId}`]: true }));
    setError("");
    setFeedback("");
    try {
      const response = await api.post(`/universities/contracts/${contractId}/cancel`, { reason });
      setFeedback(response.data?.message || "Contract cancelled successfully.");
      setCancelReasons((current) => ({ ...current, [contractId]: "" }));
      setData((current) => ({
        ...current,
        contracts: current.contracts.map((item) =>
          Number(item.id) === Number(contractId) ? { ...item, ...(response.data?.contract || {}) } : item
        ),
      }));
      await loadContracts();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to cancel contract.");
    } finally {
      setActionLoading((current) => ({ ...current, [`cancel-${contractId}`]: false }));
    }
  }

  if (loading) {
    return <section><div className="panel"><p>Loading university contracts...</p></div></section>;
  }

  if (error && !data.university) {
    return <section><div className="panel"><p>{error}</p></div></section>;
  }

  return (
    <section>
      <div className="panel university-hero">
        <div>
          <p className="admin-kicker">University Contracts</p>
          <h2>Contracts, Files, and Live Discussion</h2>
          <p>
            Request companies, open the chat with HR, ask for a plan change with a comment,
            and cancel a contract from the same workspace.
          </p>
        </div>
        <div className="university-badges">
          <span className="role-pill">Active: {data.contracts.filter((item) => item.status === "active").length}</span>
          <span className="role-pill">Pending: {data.contracts.filter((item) => item.status === "pending").length}</span>
          <span className="role-pill">Subscription: {data.subscription?.status || "unknown"}</span>
        </div>
      </div>

      {feedback ? <div className="success-text">{feedback}</div> : null}
      {error ? <div className="error-text">{error}</div> : null}

      <article className="panel">
        <h3>University Contracts</h3>
        <div className="chat-contract-list">
          {data.contracts.map((item) => (
            <div className="chat-contract-card" key={item.id}>
              <div className="row-between" style={{ gap: "1rem" }}>
                <div>
                  <h4>{item.company_name || "Unknown company"}</h4>
                  <p>{item.company_email || "No email"} • {item.company_phone || "No phone"}</p>
                </div>
                <div className="university-badges">
                  <span className="role-pill">Status: {item.status}</span>
                  <button type="button" onClick={() => navigate(`/messages?contractId=${item.id}`)}>
                    Open Chat
                  </button>
                </div>
              </div>

              <div className="chat-contract-meta">
                <div>
                  <strong>Training plan</strong>
                  <p>{item.training_plan || "Waiting for HR training plan."}</p>
                </div>
                <div>
                  <strong>Timeline</strong>
                  <p>
                    Requested: {String(item.requested_at).slice(0, 10)}
                    {item.activated_at ? ` • Active: ${String(item.activated_at).slice(0, 10)}` : ""}
                    {item.cancelled_at ? ` • Cancelled: ${String(item.cancelled_at).slice(0, 10)}` : ""}
                  </p>
                </div>
              </div>

              {item.plan_change_comment ? (
                <div className="chat-contract-note">
                  <strong>Latest plan change note</strong>
                  <p>{item.plan_change_comment}</p>
                </div>
              ) : null}

              {item.cancellation_reason ? (
                <div className="chat-contract-note">
                  <strong>Cancellation reason</strong>
                  <p>{item.cancellation_reason}</p>
                </div>
              ) : null}

              {(item.attachments || []).length > 0 ? (
                <div className="contract-file-list" style={{ marginTop: ".75rem" }}>
                  {item.attachments.map((file) => (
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
              ) : null}

              {item.status === "active" ? (
                <div className="chat-contract-actions">
                  <div className="auth-field">
                    <span>Request plan change</span>
                    <textarea
                      className="text-area"
                      placeholder="Example: the plan is too short, or the details are unclear..."
                      value={changeComments[item.id] || ""}
                      onChange={(event) =>
                        setChangeComments((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                    />
                  </div>
                  <button
                    type="button"
                    disabled={actionLoading[`change-${item.id}`] || !String(changeComments[item.id] || "").trim()}
                    onClick={() => handleRequestPlanChange(item.id)}
                  >
                    {actionLoading[`change-${item.id}`] ? "Sending..." : "Send Plan Change Request"}
                  </button>
                </div>
              ) : null}

              {["pending", "active", "change_requested"].includes(item.status) ? (
                <div className="chat-contract-actions">
                  <div className="auth-field">
                    <span>Cancel contract</span>
                    <textarea
                      className="text-area"
                      placeholder="Write the reason for cancelling this contract..."
                      value={cancelReasons[item.id] || ""}
                      onChange={(event) =>
                        setCancelReasons((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={actionLoading[`cancel-${item.id}`] || !String(cancelReasons[item.id] || "").trim()}
                    onClick={() => handleCancelContract(item.id)}
                  >
                    {actionLoading[`cancel-${item.id}`] ? "Cancelling..." : "Cancel Contract"}
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </article>

      <article className="panel">
        <div className="row-between" style={{ marginBottom: "0.8rem" }}>
          <div>
            <h3>Request a New Company Contract</h3>
            <p>
              Once the company HR sends a training plan, the contract becomes active and your
              students can apply to that company.
            </p>
          </div>
          <input
            className="university-search-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search companies..."
          />
        </div>
        <div className="cards-grid">
          {availableCompanies.map((company) => (
            <article className="panel company-request-card" key={company.id}>
              <h4>{company.name}</h4>
              <p>{company.industry}</p>
              <p>HR contact: {company.email}</p>
              <p>Phone: {company.contact_phone || "No phone"}</p>
              <button type="button" onClick={() => handleRequestContract(company.id)}>
                Request Contract
              </button>
            </article>
          ))}
          {availableCompanies.length === 0 ? (
            <article className="panel">
              <p>No companies matched your search.</p>
            </article>
          ) : null}
        </div>
      </article>
    </section>
  );
}

export default UniversityContractsPage;
