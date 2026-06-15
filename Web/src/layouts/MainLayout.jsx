import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import api from "../services/api";
import { clearSession, getSession, updateSessionUser } from "../services/session";
import { getPortalAlertsForSession } from "../services/portalState";

function MainLayout() {
  const navigate = useNavigate();
  const [session, setSession] = useState(() => getSession());
  const role = session?.user?.role;
  const canManageCompanyExam = Boolean(session?.user?.can_manage_company_exam);
  const canReviewCompanyExam = Boolean(session?.user?.can_review_company_exam);
  const alerts = getPortalAlertsForSession(session);

  useEffect(() => {
    let active = true;

    async function syncSessionUser() {
      const currentSession = getSession();
      setSession(currentSession);

      if (!currentSession?.token) {
        return;
      }

      try {
        const response = await api.get("/auth/me");
        if (!active) return;
        updateSessionUser(response.data);
        setSession(getSession());
      } catch (_error) {
        if (!active) return;
      }
    }

    syncSessionUser();
    window.addEventListener("focus", syncSessionUser);

    return () => {
      active = false;
      window.removeEventListener("focus", syncSessionUser);
    };
  }, []);

  const links = [
    { to: "/", label: "Overview" },
    { to: "/settings", label: "Settings" },
  ];

  if (role === "hr") {
    links.push({ to: "/hr", label: "HR" });
    links.push({ to: "/messages", label: "Messages" });
    links.push({ to: "/hr/assignments", label: "Assignments" });
    links.push({ to: "/hr/exam-invitations", label: "Exam Invite" });
    links.push({ to: "/hr/interview-invitations", label: "Interview Invite" });
    links.push({ to: "/hr/recommendations", label: "Results" });
    links.push({ to: "/hr/progress", label: "Progress" });
    links.push({ to: "/trainers", label: "Trainers" });
  } else if (role === "trainer") {
    links.push({ to: "/trainers", label: "My Trainees" });
    links.push({ to: "/messages", label: "Messages" });
    links.push({ to: "/interviews", label: "Interviews" });
    if (canManageCompanyExam) {
      links.push({ to: "/trainer-exams", label: "Company Exams" });
    }
    if (canReviewCompanyExam) {
      links.push({ to: "/trainer-reviews", label: "Exam Reviews" });
    }
  } else if (role === "admin") {
    links.push({ to: "/admin", label: "Admin Overview" });
    links.push({ to: "/messages", label: "Messages" });
    links.push({ to: "/admin/companies", label: "Companies" });
    links.push({ to: "/admin/universities", label: "Universities" });
  } else if (role === "university") {
    links.push({ to: "/university", label: "University Overview" });
    links.push({ to: "/messages", label: "Messages" });
    links.push({ to: "/university/students", label: "Students" });
    links.push({ to: "/university/contracts", label: "Contracts" });
  } else if (role === "trainee") {
    links.push({ to: "/my-training", label: "My Training" });
    links.push({ to: "/messages", label: "Messages" });
    links.push({ to: "/my-exams", label: "My Exams" });
    links.push({ to: "/interviews", label: "Interviews" });
    links.push({ to: "/companies", label: "Companies" });
  }

  function handleLogout() {
    clearSession();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <h1>Internova AI</h1>
        <p>Web Portal</p>
        <p className="role-pill">Role: {role || "-"}</p>
        <nav>
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === "/"}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <button className="logout-btn" onClick={handleLogout}>
          Logout
        </button>
      </aside>

      <main className="content">
        {alerts.length > 0 ? (
          <div className="alerts-stack">
            {alerts.map((alert) => (
              <div
                key={alert.text}
                className={`portal-alert portal-alert-${alert.tone}`}
              >
                {alert.text}
              </div>
            ))}
          </div>
        ) : null}
        <Outlet />
      </main>
    </div>
  );
}

export default MainLayout;
