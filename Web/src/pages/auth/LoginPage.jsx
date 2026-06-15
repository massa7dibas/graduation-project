import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../../services/api";
import { saveSession } from "../../services/session";
import { loadGoogleIdentityScript, renderGoogleButton } from "../../services/googleIdentity";
import { enrichSessionWithPortalData, getLoginAccessIssue } from "../../services/portalState";

function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectPath = searchParams.get("redirect");
  const traineeOnly = searchParams.get("role") === "trainee";
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const googleAllowedOrigins = (
    import.meta.env.VITE_GOOGLE_ALLOWED_ORIGINS || "http://localhost:5173,http://192.168.1.24:5173"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const googleEnabledHere = googleAllowedOrigins.includes(window.location.origin);
  const googleBtnRef = useRef(null);

  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");

  const navigateByRole = useCallback((role) => {
    if (redirectPath) {
      navigate(redirectPath, { replace: true });
    } else if (role === "admin") {
      navigate("/admin", { replace: true });
    } else if (role === "university") {
      navigate("/university", { replace: true });
    } else if (role === "hr") {
      navigate("/hr", { replace: true });
    } else if (role === "trainer") {
      navigate("/trainers", { replace: true });
    } else {
      navigate("/my-training", { replace: true });
    }
  }, [navigate, redirectPath]);

  useEffect(() => {
    let mounted = true;

    if (!googleClientId || !googleBtnRef.current || !googleEnabledHere) return undefined;

    loadGoogleIdentityScript()
      .then(() => {
        if (!mounted) return;

        renderGoogleButton({
          element: googleBtnRef.current,
          clientId: googleClientId,
          text: "signin_with",
          onCredential: async (credential) => {
            setError("");
            try {
              const response = await api.post("/auth/google", { idToken: credential });
              const session = enrichSessionWithPortalData(response.data);
              const role = session.user.role;

              if (traineeOnly && role !== "trainee") {
                setError("This destination allows trainee accounts only.");
                return;
              }

              const accessIssue = getLoginAccessIssue(session);
              if (accessIssue) {
                setError(accessIssue);
                return;
              }

              saveSession(session);
              navigateByRole(role);
            } catch (err) {
              setError(err.response?.data?.message || "Google sign in failed");
            }
          },
        });
      })
      .catch(() => {
        setError("Failed to load Google sign in");
      });

    return () => {
      mounted = false;
    };
  }, [googleClientId, googleEnabledHere, navigateByRole, traineeOnly]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    try {
      const response = await api.post("/auth/login", form);
      const session = enrichSessionWithPortalData(response.data);
      const role = session.user.role;

      if (traineeOnly && role !== "trainee") {
        setError("This destination allows trainee accounts only.");
        return;
      }

      const accessIssue = getLoginAccessIssue(session);
      if (accessIssue) {
        setError(accessIssue);
        return;
      }

      saveSession(session);
      navigateByRole(role);
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    }
  }

  return (
    <section className="auth-page">
      <article className="auth-shell">
        <aside className="auth-brand">
          <p className="auth-kicker">Internova AI</p>
          <h2>Web Training Portal</h2>
          <p>
            Login with your role account to continue:
            <br />
            Admin, University, HR, Trainer, or Trainee.
          </p>
          {traineeOnly ? <p>For this page, trainee login is required.</p> : null}
        </aside>

        <div className="panel auth-card">
          <h2>Login</h2>
          <p className="auth-subtitle">Use your account credentials.</p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span>Email</span>
              <input
                type="email"
                placeholder="name@internova.ai"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </label>

            <label className="auth-field">
              <span>Password</span>
              <input
                type="password"
                placeholder="Enter your password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </label>

            <button type="submit">Login</button>
          </form>

          {googleEnabledHere ? (
            <div className="google-btn-wrap" ref={googleBtnRef} />
          ) : (
            <p className="auth-hint">
              Google sign in is available only on <strong>{googleAllowedOrigins.join(", ")}</strong>.
            </p>
          )}

          {error ? <p className="error-text">{error}</p> : null}

          <div className="auth-links">
            <Link to="/signup">Create account</Link>
            <Link to="/forgot-password">Forgot password</Link>
          </div>
        </div>
      </article>
    </section>
  );
}

export default LoginPage;
