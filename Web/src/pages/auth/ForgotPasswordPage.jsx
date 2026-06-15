import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleGenerate(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      const response = await api.post("/auth/forgot-password", { email });
      setResetToken(response.data.resetToken || "");
      setMessage(response.data.message || "Reset token generated");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to generate token");
    }
  }

  async function handleReset(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      const response = await api.post("/auth/reset-password", {
        email,
        resetToken,
        newPassword,
      });
      setMessage(response.data.message || "Password reset successfully");
      setNewPassword("");
    } catch (err) {
      setError(err.response?.data?.message || "Reset failed");
    }
  }

  return (
    <section className="auth-page">
      <article className="auth-shell">
        <aside className="auth-brand">
          <p className="auth-kicker">Internova AI</p>
          <h2>Password Recovery</h2>
          <p>
            Request a reset token then set a new password.
            <br />
            In production, token is sent by email.
          </p>
        </aside>

        <div className="panel auth-card">
          <h2>Forgot Password</h2>
          <p className="auth-subtitle">Two quick steps to reset your password.</p>

          <form className="auth-form" onSubmit={handleGenerate}>
            <label className="auth-field">
              <span>Account Email</span>
              <input
                type="email"
                placeholder="name@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <button type="submit">Generate reset token</button>
          </form>

          <form className="auth-form" onSubmit={handleReset}>
            <label className="auth-field">
              <span>Reset Token</span>
              <input
                placeholder="Enter reset token"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                required
              />
            </label>

            <label className="auth-field">
              <span>New Password</span>
              <input
                type="password"
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </label>
            <button type="submit">Reset password</button>
          </form>

          {message ? <p className="success-text">{message}</p> : null}
          {error ? <p className="error-text">{error}</p> : null}

          <div className="auth-links">
            <Link to="/login">Back to login</Link>
          </div>
        </div>
      </article>
    </section>
  );
}

export default ForgotPasswordPage;
