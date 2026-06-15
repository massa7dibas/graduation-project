import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api";
import { saveSession } from "../../services/session";
import { loadGoogleIdentityScript, renderGoogleButton } from "../../services/googleIdentity";
import { enrichSessionWithPortalData, registerCompanyFromHrSignup } from "../../services/portalState";

function SignupPage() {
  const navigate = useNavigate();
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const googleAllowedOrigins = (
    import.meta.env.VITE_GOOGLE_ALLOWED_ORIGINS || "http://localhost:5173,http://192.168.1.24:5173"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const googleEnabledHere = googleAllowedOrigins.includes(window.location.origin);
  const googleBtnRef = useRef(null);
  const formRef = useRef(null);

  const [companies, setCompanies] = useState([]);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    phoneNumber: "",
    role: "trainee",
    companyAction: "create",
    companyId: "",
    companyName: "",
    companyEmail: "",
    companyIndustry: "",
    studentEmailDomain: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const manageableCompanies = companies.filter((company) => company.created_by_hr_user_id);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    api
      .get("/companies/public")
      .then((response) => {
        setCompanies(response.data || []);
      })
      .catch(() => {
        setCompanies([]);
      });
  }, []);

  function validateForm(data) {
    if (!data.fullName || !data.password || !data.phoneNumber || !data.role) {
      return "Full name, phone number, password, and role are required";
    }

    if (data.role === "university") {
      if (!data.email || !data.studentEmailDomain) {
        return "University email and student email domain are required";
      }
      return "";
    }

    if (data.role === "hr") {
      if (data.companyAction === "create") {
        if (!data.companyName || !data.companyEmail || !data.companyIndustry) {
          return "Company name, email, and industry are required";
        }
      } else if (!data.companyId) {
        return "Please choose a company";
      }
    }

    if (data.role === "trainer" && !data.companyId) {
      return "Please choose a company";
    }

    return "";
  }

  const submitSignup = useCallback(async (googleIdToken = "", formData = form) => {
    setError("");
    setSuccess("");

    const validationError = validateForm(formData);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!googleIdToken && !formData.email) {
      setError("Email is required");
      return;
    }

    try {
      const payload = {
        ...formData,
        companyId: formData.companyId ? Number(formData.companyId) : undefined,
        googleIdToken: googleIdToken || undefined,
      };

      const response = await api.post("/auth/signup", payload);

      if (response.data?.pendingApproval) {
        if (formData.role === "hr" && formData.companyAction === "create") {
          registerCompanyFromHrSignup({
            ownerEmail: formData.email,
            phoneNumber: formData.phoneNumber,
            companyName: formData.companyName,
            companyEmail: formData.companyEmail,
            companyIndustry: formData.companyIndustry,
          });
        }
        setSuccess("Account created. Your request is pending HR approval.");
        return;
      }

      const session = enrichSessionWithPortalData(response.data);
      saveSession(session);
      const role = response.data.user.role;
      if (role === "hr") navigate("/hr", { replace: true });
      else if (role === "trainer") navigate("/trainers", { replace: true });
      else if (role === "university") navigate("/university", { replace: true });
      else navigate("/my-training", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Signup failed");
    }
  }, [form, navigate]);

  useEffect(() => {
    let mounted = true;

    if (!googleClientId || !googleBtnRef.current || !googleEnabledHere) return undefined;

    loadGoogleIdentityScript()
      .then(() => {
        if (!mounted) return;

        renderGoogleButton({
          element: googleBtnRef.current,
          clientId: googleClientId,
          text: "signup_with",
          onCredential: async (credential) => {
            await submitSignup(credential, formRef.current || form);
          },
        });
      })
      .catch(() => {
        setError("Failed to load Google sign up");
      });

    return () => {
      mounted = false;
    };
  }, [form, googleClientId, googleEnabledHere, submitSignup]);

  async function handleSubmit(event) {
    event.preventDefault();
    await submitSignup("", form);
  }

  return (
    <section className="auth-page">
      <article className="auth-shell">
        <aside className="auth-brand">
          <p className="auth-kicker">Internova AI</p>
          <h2>Create Account</h2>
          <p>
            Choose your role and complete your profile.
            <br />
            HR/Trainer company access requires approval.
          </p>
        </aside>

        <div className="panel auth-card">
          <h2>Create Account</h2>
          <p className="auth-subtitle">Create your account with role and company details.</p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span>{form.role === "university" ? "University Name" : "Full Name"}</span>
              <input
                placeholder={
                  form.role === "university"
                    ? "e.g. An-Najah National University"
                    : "Your full name"
                }
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </label>

            <label className="auth-field">
              <span>Phone Number</span>
              <input
                placeholder="07xxxxxxxx"
                value={form.phoneNumber}
                onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                required
              />
            </label>

            <label className="auth-field">
              <span>Email</span>
              <input
                type="email"
                placeholder="name@email.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>

            <label className="auth-field">
              <span>Password</span>
              <input
                type="password"
                placeholder="Create password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </label>

            <label className="auth-field">
              <span>Role</span>
              <select
                value={form.role}
                onChange={(e) =>
                  setForm({
                    ...form,
                    role: e.target.value,
                    companyAction: "create",
                    companyId: "",
                    studentEmailDomain: "",
                  })
                }
              >
                <option value="trainee">Trainee</option>
                <option value="trainer">Trainer</option>
                <option value="hr">HR</option>
                <option value="university">University</option>
              </select>
            </label>

            {form.role === "university" ? (
              <>
                <label className="auth-field">
                  <span>Student Email Domain</span>
                  <input
                    placeholder="stu.najah.edu"
                    value={form.studentEmailDomain}
                    onChange={(e) =>
                      setForm({ ...form, studentEmailDomain: e.target.value })
                    }
                    required
                  />
                </label>
                <p className="auth-hint">
                  The first year is free. After that, university access continues on a
                  monthly subscription. Use the university name here, not a personal name.
                </p>
              </>
            ) : null}

            {form.role === "hr" ? (
              <label className="auth-field">
                <span>HR Company Option</span>
                <select
                  value={form.companyAction}
                  onChange={(e) => setForm({ ...form, companyAction: e.target.value, companyId: "" })}
                >
                  <option value="create">Create New Company</option>
                  <option value="join">Join Existing Company (Approval Required)</option>
                </select>
              </label>
            ) : null}

            {(form.role === "trainer" || (form.role === "hr" && form.companyAction === "join")) ? (
              <>
                <label className="auth-field">
                  <span>Company</span>
                  <select
                    value={form.companyId}
                    onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                    required
                  >
                    <option value="">Select company</option>
                    {manageableCompanies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
                {manageableCompanies.length === 0 ? (
                  <p className="error-text">
                    No company with managing HR is available yet. Ask HR to create company first.
                  </p>
                ) : null}
              </>
            ) : null}

            {form.role === "hr" && form.companyAction === "create" ? (
              <>
                <p className="auth-hint">
                  The first year for a new company is free. After that, company access
                  continues on an annual subscription.
                </p>
                <label className="auth-field">
                  <span>Company Name</span>
                  <input
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    required
                  />
                </label>

                <label className="auth-field">
                  <span>Company Email</span>
                  <input
                    type="email"
                    value={form.companyEmail}
                    onChange={(e) => setForm({ ...form, companyEmail: e.target.value })}
                    required
                  />
                </label>

                <label className="auth-field">
                  <span>Company Industry</span>
                  <input
                    value={form.companyIndustry}
                    onChange={(e) => setForm({ ...form, companyIndustry: e.target.value })}
                    required
                  />
                </label>
              </>
            ) : null}

            <button type="submit">Create Account</button>
          </form>

          {googleEnabledHere ? (
            <div className="google-btn-wrap" ref={googleBtnRef} />
          ) : (
            <p className="auth-hint">
              Google sign up is available only on <strong>{googleAllowedOrigins.join(", ")}</strong>.
            </p>
          )}

          {error ? <p className="error-text">{error}</p> : null}
          {success ? <p className="success-text">{success}</p> : null}

          <div className="auth-links">
            <Link to="/login">Back to login</Link>
          </div>
        </div>
      </article>
    </section>
  );
}

export default SignupPage;
