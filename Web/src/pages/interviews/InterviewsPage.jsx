import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";

function InterviewsPage() {
  const [interviews, setInterviews] = useState([]);

  useEffect(() => {
    api.get("/interviews").then((response) => {
      setInterviews(response.data.interviews || []);
    });
  }, []);

  return (
    <section>
      <h2>My Interviews</h2>
      <p>Your scheduled interview meetings.</p>

      <article className="panel">
        <div className="table">
          <div className="table-head five-cols">
            <span>Company</span>
            <span>Trainer</span>
            <span>Trainee</span>
            <span>Schedule</span>
            <span>Room</span>
          </div>
          {interviews.map((item) => {
            const url = new URL(item.meeting_link);
            const token = url.searchParams.get("token");

            return (
              <div className="table-row five-cols" key={item.id}>
                <span>{item.company_name || "-"}</span>
                <span>{item.trainer_name}</span>
                <span>{item.trainee_name}</span>
                <span>
                  {new Date(item.scheduled_at).toLocaleString()}
                  <br />
                  {item.duration_minutes} minutes
                </span>
                <span>
                  <Link to={`/interviews/${item.room_name}?token=${token}`}>Join room</Link>
                </span>
              </div>
            );
          })}
        </div>
        {interviews.length === 0 ? <p>No interviews scheduled yet.</p> : null}
      </article>
    </section>
  );
}

export default InterviewsPage;
