import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { getSession, updateSessionUser } from "../../services/session";
import {
  getCompanySubscriptionStatus,
  getPortalState,
  getResolvedCompanyForUser,
} from "../../services/portalState";

function StatCard({ label, value, note }) {
  return (
    <article className="panel overview-stat-card">
      <p className="overview-stat-label">{label}</p>
      <p className="metric-value">{value}</p>
      {note ? <p className="overview-stat-note">{note}</p> : null}
    </article>
  );
}

function QuickLinkCard({ to, title, description }) {
  return (
    <Link className="panel overview-link-card" to={to}>
      <strong>{title}</strong>
      <span>{description}</span>
    </Link>
  );
}

function EmptyState({ text }) {
  return <div className="panel"><p>{text}</p></div>;
}

function HomePage() {
  const session = getSession();
  const role = session?.user?.role;
  const sessionUserId = session?.user?.id || null;
  const sessionUserEmail = session?.user?.email || "";
  const sessionUserName = session?.user?.full_name || "";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState({
    profile: null,
    admin: null,
    hr: null,
    trainer: null,
    trainee: null,
    university: null,
  });

  useEffect(() => {
    let active = true;

    async function loadOverview() {
      setLoading(true);
      setError("");

      try {
        const requests = [api.get("/auth/me")];

        if (role === "admin") {
          requests.push(api.get("/admin/dashboard"));
        } else if (role === "hr") {
          requests.push(api.get("/hr/dashboard"));
        } else if (role === "trainer") {
          requests.push(api.get("/trainers/my-trainees"));
        } else if (role === "trainee") {
          requests.push(api.get("/trainees/me"));
        } else if (role === "university") {
          requests.push(api.get("/universities/dashboard"));
        }

        const responses = await Promise.all(requests);
        if (!active) return;

        const [profileRes, roleRes] = responses;
        updateSessionUser(profileRes.data);
        setPayload({
          profile: profileRes.data,
          admin: role === "admin" ? roleRes?.data || null : null,
          hr: role === "hr" ? roleRes?.data || null : null,
          trainer: role === "trainer" ? roleRes?.data || null : null,
          trainee: role === "trainee" ? roleRes?.data || null : null,
          university: role === "university" ? roleRes?.data || null : null,
        });
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load overview data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadOverview();
    return () => {
      active = false;
    };
  }, [role, sessionUserId]);

  const overview = useMemo(() => {
    const portalState = getPortalState();
    const company = getResolvedCompanyForUser(session?.user, portalState);
    const university = payload.university?.university || null;

    if (role === "admin") {
      const companies = payload.admin?.companies || [];
      const universities = payload.admin?.universities || [];
      const expiredCompanies = companies.filter(
        (item) => ["expired", "inactive", "missing"].includes(item.subscription_status),
      );
      const inactiveCompanies = companies.filter((item) => !item.is_active);
      const topCompanies = [...companies]
        .sort((a, b) => Number(b.rating_score || 0) - Number(a.rating_score || 0))
        .slice(0, 3);

      return {
        title: "Admin Overview",
        description: "Monitor platform entities, subscriptions, and company activation from one place.",
        stats: [
          { label: "Companies", value: companies.length, note: "Tracked by the platform" },
          { label: "Universities", value: universities.length, note: "Active portal accounts" },
          { label: "Expired Plans", value: expiredCompanies.length, note: "Need renewal follow-up" },
          { label: "Deactivated Companies", value: inactiveCompanies.length, note: "Blocked from HR access" },
        ],
        links: [
          { to: "/admin", title: "Open Admin Panel", description: "Review companies, universities, and filters." },
          { to: "/settings", title: "Account Settings", description: "Update your admin account details." },
        ],
        spotlightTitle: "Top Rated Companies",
        spotlightItems: topCompanies.map((item) => ({
          title: item.name,
          meta: `${item.industry} - Rating ${Number(item.rating_score || 0).toFixed(1)}`,
          detail: `${item.trainers_count || 0} trainers - ${item.trainees_count || 0} trainees - ${item.completed_training_count || 0} completed`,
        })),
      };
    }

    if (role === "university") {
      const trainees = payload.university?.trainees || [];
      const contracts = payload.university?.contracts || [];
      const activeContracts = contracts.filter((item) => item.status === "active");
      const pendingContracts = contracts.filter((item) => item.status === "pending");
      const completedTrainees = trainees.filter((item) => item.has_completed_training);

      return {
        title: university?.name || "University Overview",
        description: "Track your students, company contracts, and training completion under your university domain.",
        stats: [
          { label: "Matched Students", value: trainees.length, note: `Domain ${university?.student_email_domain || "-"}` },
          { label: "Active Contracts", value: activeContracts.length, note: "Companies open for student applications" },
          { label: "Pending Requests", value: pendingContracts.length, note: "Waiting for HR training plan" },
          { label: "Completed Training", value: completedTrainees.length, note: "Students with completed placements" },
        ],
        links: [
          { to: "/university", title: "University Workspace", description: "Review students, contracts, and company requests." },
          { to: "/settings", title: "University Settings", description: "Update contact details and account info." },
        ],
        spotlightTitle: "Student Snapshot",
        spotlightItems: trainees.slice(0, 3).map((item) => ({
          title: item.full_name,
          meta: item.email,
          detail: item.has_completed_training ? item.final_evaluation : item.latest_weekly_report || "No weekly report submitted yet.",
        })),
      };
    }

    if (role === "hr") {
      const hr = payload.hr || {};
      const pendingContracts = hr.pendingContractRequests || [];
      const pendingMembershipRequests = hr.pendingMembershipRequests || [];
      const companyAccess = hr.companyAccess || payload.profile?.company;

      return {
        title: company?.name ? `${company.name} HR Overview` : "HR Overview",
        description: "Focus on staffing, approvals, active trainees, and company-side training operations.",
        stats: [
          { label: "Trainers", value: (hr.trainers || []).length, note: "Available in your company" },
          { label: "Trainees", value: (hr.trainees || []).filter((item) => item.company_id).length, note: "Linked to your company" },
          { label: "Pending Company Requests", value: pendingMembershipRequests.length, note: "HR approvals waiting" },
          { label: "University Contracts", value: pendingContracts.length, note: companyAccess?.subscription_status === "expired" ? "Subscription expired, access still open" : "Requests from universities" },
        ],
        links: [
          { to: "/hr", title: "HR Dashboard", description: "Create trainers, assign trainees, and review requests." },
          { to: "/hr/assignments", title: "Assignments", description: "Manage trainer and trainee mapping." },
          { to: "/hr/progress", title: "Progress", description: "Track company trainee progress and updates." },
          { to: "/trainers", title: "Trainer Permissions", description: "Control exam, review, and interview access." },
        ],
        spotlightTitle: "Priority Queue",
        spotlightItems: [
          ...pendingMembershipRequests.slice(0, 2).map((item) => ({
            title: item.user_full_name,
            meta: `${item.requested_role} request`,
            detail: item.user_email,
          })),
          ...pendingContracts.slice(0, 2).map((item) => ({
            title: item.university_name || "University request",
            meta: item.student_email_domain || "University contract",
            detail: "Training plan is required to activate this contract.",
          })),
        ].slice(0, 4),
      };
    }

    if (role === "trainer") {
      const trainees = payload.trainer?.trainees || [];
      const canManageExam = Boolean(payload.profile?.can_manage_company_exam);
      const canReviewExam = Boolean(payload.profile?.can_review_company_exam);
      const canConductInterview = Boolean(payload.profile?.can_conduct_interview);

      return {
        title: "Trainer Overview",
        description: "See your assigned trainees and the permissions that define your training workflow.",
        stats: [
          { label: "Assigned Trainees", value: trainees.length, note: "Current active trainees" },
          { label: "Exam Access", value: canManageExam ? "Yes" : "No", note: "Company exam creation access" },
          { label: "Exam Review", value: canReviewExam ? "Yes" : "No", note: "Manual review permission" },
          { label: "Interview Access", value: canConductInterview ? "Yes" : "No", note: "Voice/video interview permission" },
        ],
        links: [
          { to: "/trainers", title: "My Trainees", description: "Open your trainee list and assignment details." },
          { to: "/interviews", title: "Interviews", description: "Join scheduled interview sessions." },
          ...(canReviewExam
            ? [{ to: "/trainer-reviews", title: "Exam Reviews", description: "Review submitted exams waiting for manual scoring." }]
            : []),
          ...(canManageExam
            ? [{ to: "/trainer-exams", title: "Company Exams", description: "Manage company exam content and flow." }]
            : []),
        ],
        spotlightTitle: "Assigned Trainees",
        spotlightItems: trainees.slice(0, 4).map((item) => ({
          title: item.trainee_name,
          meta: item.trainee_email || "No email",
          detail: `Track: ${item.track || "-"} - Assigned ${new Date(item.assigned_at).toLocaleDateString()}`,
        })),
      };
    }

    const trainee = payload.trainee || {};
    const invitations = trainee.invitations || [];
    const assignment = trainee.assignment || null;

    return {
      title: "Trainee Overview",
      description: "Keep track of your trainer, current exams, and where you can apply for training.",
      stats: [
        { label: "Exam Invitations", value: invitations.length, note: "Available exam access" },
        { label: "Completed Exams", value: invitations.filter((item) => item.attempt_status).length, note: "Finished exam attempts" },
        { label: "Pending Exams", value: invitations.filter((item) => !item.attempt_status).length, note: "Still waiting for completion" },
        { label: "Assigned Trainer", value: assignment ? "Yes" : "No", note: assignment?.trainer_name || "No trainer assigned yet" },
      ],
      links: [
        { to: "/my-training", title: "My Training", description: "Review your trainer, track, and training details." },
        { to: "/my-exams", title: "My Exams", description: "Open your available and completed exams." },
        { to: "/companies", title: "Companies", description: "Browse companies available for your account." },
      ],
      spotlightTitle: "Upcoming Exam Work",
      spotlightItems: invitations.slice(0, 4).map((item) => ({
        title: item.exam_title,
        meta: item.company_name || "Company not set",
        detail: item.attempt_status ? `Status: ${item.attempt_status}` : "Ready to start",
      })),
    };
  }, [payload.admin, payload.hr, payload.profile, payload.trainee, payload.trainer, payload.university, role, sessionUserEmail, sessionUserId]);

  if (!role) {
    return <EmptyState text="No active session was found." />;
  }

  if (loading) {
    return <EmptyState text="Loading overview..." />;
  }

  if (error) {
    return <EmptyState text={error} />;
  }

  return (
    <section>
      <div className="panel overview-hero">
        <div>
          <p className="admin-kicker">Role Overview</p>
          <h2>{overview.title}</h2>
          <p>{overview.description}</p>
        </div>
        <div className="overview-identity">
          <span className="role-pill">{role}</span>
          <strong>{payload.profile?.full_name || sessionUserName}</strong>
          <span>{payload.profile?.email || sessionUserEmail}</span>
        </div>
      </div>

      <div className="cards-grid">
        {overview.stats.map((item) => (
          <StatCard
            key={item.label}
            label={item.label}
            value={item.value}
            note={item.note}
          />
        ))}
      </div>

      <div className="overview-split">
        <article className="panel">
          <div className="row-between">
            <div>
              <h3>Quick Actions</h3>
              <p>Shortcuts that match your current role.</p>
            </div>
          </div>
          <div className="overview-link-grid">
            {overview.links.map((item) => (
              <QuickLinkCard
                key={item.to}
                to={item.to}
                title={item.title}
                description={item.description}
              />
            ))}
          </div>
        </article>

        <article className="panel">
          <h3>{overview.spotlightTitle}</h3>
          {!overview.spotlightItems.length ? (
            <p>No items to show right now.</p>
          ) : (
            <div className="overview-spotlight-list">
              {overview.spotlightItems.map((item) => (
                <div className="overview-spotlight-item" key={`${item.title}-${item.meta}`}>
                  <strong>{item.title}</strong>
                  <span>{item.meta}</span>
                  <p>{item.detail}</p>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

export default HomePage;
