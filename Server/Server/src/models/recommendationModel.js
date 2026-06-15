const pool = require("../config/db");

async function createRecommendation({
  traineeId,
  companyId,
  source,
  recommendationType = "exam",
  provider = null,
  summary,
  recommendation,
  examId = null,
  examInvitationId = null,
  examSubmissionId = null,
  interviewInvitationId = null,
  trainerId = null,
}) {
  const [result] = await pool.query(
    `INSERT INTO trainee_recommendations
     (trainee_id, company_id, source, recommendation_type, provider, summary, recommendation, exam_id, exam_invitation_id, exam_submission_id, interview_invitation_id, trainer_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      traineeId,
      companyId,
      source,
      recommendationType,
      provider,
      summary || null,
      recommendation,
      examId,
      examInvitationId,
      examSubmissionId,
      interviewInvitationId,
      trainerId,
    ]
  );

  const [rows] = await pool.query(
    `SELECT id, trainee_id, company_id, source, recommendation_type, provider, summary, recommendation, exam_id, exam_invitation_id, exam_submission_id, interview_invitation_id, trainer_id, created_at
     FROM trainee_recommendations
     WHERE id = ?`,
    [result.insertId]
  );
  return rows[0];
}

async function getRecommendationsByCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT r.id, r.source, r.recommendation_type, r.provider, r.summary, r.recommendation, r.created_at,
            t.full_name AS trainee_name, t.email AS trainee_email,
            COALESCE(rec_tr.full_name, int_tr.full_name) AS trainer_name,
            e.title AS exam_title,
            ei.id AS exam_invitation_id,
            i.id AS interview_id,
            i.scheduled_at AS interview_scheduled_at
     FROM trainee_recommendations r
     INNER JOIN users t ON t.id = r.trainee_id
     LEFT JOIN users rec_tr ON rec_tr.id = r.trainer_id
     LEFT JOIN exam_invitations ei ON ei.id = r.exam_invitation_id
     LEFT JOIN exam_submissions s ON s.id = r.exam_submission_id
     LEFT JOIN exams e ON e.id = COALESCE(r.exam_id, s.exam_id)
     LEFT JOIN interview_invitations i ON i.id = r.interview_invitation_id
     LEFT JOIN users int_tr ON int_tr.id = i.trainer_id
     WHERE r.company_id = ?
     ORDER BY r.created_at DESC`,
    [companyId]
  );
  return rows;
}

async function deleteExamRecommendationsByInvitation(examInvitationId) {
  await pool.query(
    `DELETE FROM trainee_recommendations
     WHERE exam_invitation_id = ? AND recommendation_type = 'exam'`,
    [examInvitationId]
  );
}

module.exports = {
  createRecommendation,
  getRecommendationsByCompany,
  deleteExamRecommendationsByInvitation,
};
