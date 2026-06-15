import { useEffect, useState } from "react";
import api from "../../services/api";
import { getSession, updateSessionUser } from "../../services/session";

function SettingsPage() {
  const role = getSession()?.user?.role;
  const [profile, setProfile] = useState(null);
  const [roleData, setRoleData] = useState(null);
  const [profileForm, setProfileForm] = useState({ fullName: "", phoneNumber: "" });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setError("");
      try {
        const meResponse = await api.get("/auth/me");
        setProfile(meResponse.data);
        setProfileForm({
          fullName: meResponse.data.full_name || "",
          phoneNumber: meResponse.data.phone_number || "",
        });

        if (role === "trainee") {
          const response = await api.get("/trainees/me");
          setRoleData(response.data);
        } else if (role === "trainer") {
          const response = await api.get("/trainers/my-trainees");
          setRoleData(response.data);
        } else if (role === "hr") {
          const response = await api.get("/hr/dashboard");
          setRoleData(response.data);
        }
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load settings");
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [role]);

  async function handleUpdateProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      const response = await api.put("/auth/me", profileForm);
      setProfile(response.data);
      updateSessionUser(response.data);
      setMessage("Profile updated");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update profile");
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      await api.post("/auth/change-password", passwordForm);
      setPasswordForm({ currentPassword: "", newPassword: "" });
      setMessage("Password changed");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to change password");
    }
  }

  if (loading) return <section className="panel"><p>Loading...</p></section>;

  return (
    <section>
      <h2>Account Settings</h2>
      <p>Manage your profile, password, and your role-related information.</p>

      <article className="panel">
        <h3>My Account</h3>
        <p>Name: {profile?.full_name || "-"}</p>
        <p>Email: {profile?.email || "-"}</p>
        <p>Role: {profile?.role || "-"}</p>
        <p>Phone: {profile?.phone_number || "-"}</p>
      </article>

      <article className="panel">
        <h3>Edit Profile</h3>
        <form className="row-form" onSubmit={handleUpdateProfile}>
          <input
            placeholder="Full name"
            value={profileForm.fullName}
            onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
            required
          />
          <input
            placeholder="Phone number"
            value={profileForm.phoneNumber}
            onChange={(e) => setProfileForm({ ...profileForm, phoneNumber: e.target.value })}
          />
          <button type="submit">Save Profile</button>
        </form>
      </article>

      <article className="panel">
        <h3>Change Password</h3>
        <form className="row-form" onSubmit={handleChangePassword}>
          <input
            type="password"
            placeholder="Current password"
            value={passwordForm.currentPassword}
            onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
          />
          <input
            type="password"
            placeholder="New password"
            value={passwordForm.newPassword}
            onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
            required
          />
          <button type="submit">Update Password</button>
        </form>
      </article>

      <article className="panel">
        <h3>My Related Data</h3>
        {role === "trainee" ? (
          <>
            <p>Assigned trainer: {roleData?.assignment?.trainer_name || "No trainer yet"}</p>
            <p>Track: {roleData?.assignment?.track || "-"}</p>
          </>
        ) : null}

        {role === "trainer" ? (
          <p>Assigned trainees count: {roleData?.trainees?.length || 0}</p>
        ) : null}

        {role === "hr" ? (
          <>
            <p>Trainees: {roleData?.trainees?.length || 0}</p>
            <p>Trainers: {roleData?.trainers?.length || 0}</p>
            <p>Assignments: {roleData?.assignments?.length || 0}</p>
          </>
        ) : null}
      </article>

      {message ? <p className="success-text">{message}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}
    </section>
  );
}

export default SettingsPage;
