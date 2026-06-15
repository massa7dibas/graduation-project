import { Link } from "react-router-dom";

function MainLandingPage() {
  return (
    <section className="landing-shell">
      <div className="landing-hero">
        <p className="landing-kicker">Internova AI</p>
        <h1>main</h1>
        <p className="landing-copy">
          One platform for company exams, interview invitations, trainee tracking, and recommendation workflows.
        </p>

        <div className="landing-actions">
          <Link className="landing-primary" to="/login">
            Login
          </Link>
          <Link className="landing-secondary" to="/signup">
            Create account
          </Link>
        </div>
      </div>

      <div className="landing-grid">
        <article className="landing-card">
          <h2>HR Control</h2>
          <p>Send exam and interview invitations, review recommendations, and assign trainers from one dashboard.</p>
        </article>

        <article className="landing-card">
          <h2>Trainer Workflow</h2>
          <p>Manage company exams, review under-review attempts, and track trainee progress with clear permissions.</p>
        </article>

        <article className="landing-card">
          <h2>Trainee Experience</h2>
          <p>Open authorized exams, complete secure assessments, and join interview rooms with a direct invitation link.</p>
        </article>
      </div>
    </section>
  );
}

export default MainLandingPage;
