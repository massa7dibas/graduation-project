import { useEffect, useState } from "react";
import api from "../../services/api";
import { getSession } from "../../services/session";

const examTypes = [
  { value: "mcq", label: "MCQ" },
  { value: "theory", label: "Theory" },
  { value: "coding", label: "Coding" },
  { value: "live_video", label: "Live Video" },
  { value: "recorded_video", label: "Recorded Video" },
  { value: "proctored", label: "Proctored" },
];

function ExamsPage() {
  const role = getSession()?.user?.role;
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [trainees, setTrainees] = useState([]);

  const [examForm, setExamForm] = useState({
    title: "",
    examType: "coding",
    scheduledAt: "",
    durationMinutes: 60,
    companyId: "",
    trainerId: "",
  });

  const [submissionForm, setSubmissionForm] = useState({
    examId: "",
    traineeId: "",
    score: 0,
    aiTrack: "frontend",
    aiDecision: "accept",
    summary: "",
    recommendation: "",
  });

  async function loadData() {
    const companiesEndpoint = role === "trainee" ? "/companies" : "/companies/public";
    const requests = [api.get("/exams"), api.get("/exams/submissions"), api.get(companiesEndpoint)];

    if (role === "hr") {
      requests.push(api.get("/trainers/dashboard"));
      requests.push(api.get("/hr/dashboard"));
    } else {
      requests.push(api.get("/trainers/dashboard"));
      requests.push(api.get("/trainers/my-trainees"));
    }

    const [examsRes, submissionsRes, companiesRes, trainersRes, extraRes] = await Promise.all(requests);

    setExams(examsRes.data);
    setSubmissions(submissionsRes.data);
    setCompanies(companiesRes.data);
    setTrainers(trainersRes.data.trainers || []);

    if (role === "hr") {
      setTrainees(extraRes.data.trainees || []);
    } else {
      const mapped = (extraRes.data.trainees || []).map((item) => ({
        id: item.trainee_id,
        full_name: item.trainee_name,
      }));
      setTrainees(mapped);
    }
  }

  useEffect(() => {
    loadData();
  }, [role]);

  async function handleCreateExam(event) {
    event.preventDefault();

    const payload = {
      ...examForm,
      durationMinutes: Number(examForm.durationMinutes),
      companyId: examForm.companyId ? Number(examForm.companyId) : null,
    };

    if (role === "hr") {
      payload.trainerId = Number(examForm.trainerId);
    }

    await api.post("/exams", payload);

    setExamForm({
      title: "",
      examType: "coding",
      scheduledAt: "",
      durationMinutes: 60,
      companyId: "",
      trainerId: "",
    });

    loadData();
  }

  async function handleCreateSubmission(event) {
    event.preventDefault();

    await api.post("/exams/submissions", {
      examId: Number(submissionForm.examId),
      traineeId: Number(submissionForm.traineeId),
      score: Number(submissionForm.score),
      aiTrack: submissionForm.aiTrack,
      aiDecision: submissionForm.aiDecision,
      summary: submissionForm.summary,
      recommendation: submissionForm.recommendation,
    });

    setSubmissionForm({
      examId: "",
      traineeId: "",
      score: 0,
      aiTrack: "frontend",
      aiDecision: "accept",
      summary: "",
      recommendation: "",
    });

    loadData();
  }

  return (
    <section>
      <h2>Exam Pages</h2>
      <p>Create exams and save AI recommendations.</p>

      <article className="panel">
        <h3>Create Exam</h3>
        <form className="row-form" onSubmit={handleCreateExam}>
          <input
            placeholder="Exam title"
            value={examForm.title}
            onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
            required
          />

          <select value={examForm.examType} onChange={(e) => setExamForm({ ...examForm, examType: e.target.value })}>
            {examTypes.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>

          <input
            type="datetime-local"
            value={examForm.scheduledAt}
            onChange={(e) => setExamForm({ ...examForm, scheduledAt: e.target.value })}
            required
          />

          <input
            type="number"
            min="15"
            value={examForm.durationMinutes}
            onChange={(e) => setExamForm({ ...examForm, durationMinutes: e.target.value })}
            required
          />

          <select value={examForm.companyId} onChange={(e) => setExamForm({ ...examForm, companyId: e.target.value })}>
            <option value="">No company</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>

          {role === "hr" ? (
            <select
              value={examForm.trainerId}
              onChange={(e) => setExamForm({ ...examForm, trainerId: e.target.value })}
              required
            >
              <option value="">Trainer</option>
              {trainers.map((trainer) => (
                <option key={trainer.id} value={trainer.id}>
                  {trainer.full_name}
                </option>
              ))}
            </select>
          ) : null}

          <button type="submit">Create</button>
        </form>
      </article>

      <article className="panel">
        <h3>Create Submission (AI Result)</h3>
        <form className="row-form" onSubmit={handleCreateSubmission}>
          <select
            value={submissionForm.examId}
            onChange={(e) => setSubmissionForm({ ...submissionForm, examId: e.target.value })}
            required
          >
            <option value="">Exam</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.title}
              </option>
            ))}
          </select>

          <select
            value={submissionForm.traineeId}
            onChange={(e) => setSubmissionForm({ ...submissionForm, traineeId: e.target.value })}
            required
          >
            <option value="">Trainee</option>
            {trainees.map((trainee) => (
              <option key={trainee.id} value={trainee.id}>
                {trainee.full_name}
              </option>
            ))}
          </select>

          <input
            type="number"
            min="0"
            max="100"
            value={submissionForm.score}
            onChange={(e) => setSubmissionForm({ ...submissionForm, score: e.target.value })}
            required
          />

          <select value={submissionForm.aiTrack} onChange={(e) => setSubmissionForm({ ...submissionForm, aiTrack: e.target.value })}>
            <option value="frontend">Frontend</option>
            <option value="backend">Backend</option>
            <option value="qa">QA</option>
          </select>

          <select
            value={submissionForm.aiDecision}
            onChange={(e) => setSubmissionForm({ ...submissionForm, aiDecision: e.target.value })}
          >
            <option value="accept">Accept</option>
            <option value="reject">Reject</option>
          </select>

          <input
            placeholder="AI summary"
            value={submissionForm.summary}
            onChange={(e) => setSubmissionForm({ ...submissionForm, summary: e.target.value })}
          />

          <input
            placeholder="AI recommendation"
            value={submissionForm.recommendation}
            onChange={(e) => setSubmissionForm({ ...submissionForm, recommendation: e.target.value })}
          />

          <button type="submit">Save</button>
        </form>
      </article>

      <article className="panel">
        <h3>Exams</h3>
        <div className="table">
          <div className="table-head five-cols">
            <span>Title</span>
            <span>Type</span>
            <span>Trainer</span>
            <span>Company</span>
            <span>Time</span>
          </div>
          {exams.map((exam) => (
            <div className="table-row five-cols" key={exam.id}>
              <span>{exam.title}</span>
              <span>{exam.exam_type}</span>
              <span>{exam.trainer_name}</span>
              <span>{exam.company_name || "-"}</span>
              <span>{new Date(exam.scheduled_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </article>

      <article className="panel">
        <h3>Submissions</h3>
        <ul>
          {submissions.map((item) => (
            <li key={item.id}>
              {item.trainee_name} - {item.exam_title} - {item.score} - {item.ai_decision}/{item.ai_track}
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}

export default ExamsPage;
