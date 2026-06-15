const crypto = require("crypto");
const pool = require("../config/db");

function parseJson(value, fallback) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch (_error) {
    return fallback;
  }
}

function mapInvitation(row) {
  if (!row) return null;

  return {
    ...row,
    topics: parseJson(row.topics_json, []),
    allow_back_navigation: Boolean(row.allow_back_navigation),
    exam_started_at: row.exam_started_at || null,
    exam_session_token: row.exam_session_token || null,
  };
}

async function createOrUpdateInvitation({
  examId,
  traineeId,
  hrId,
  overviewText,
  topics,
}) {
  const invitationToken = crypto.randomBytes(24).toString("hex");

  await pool.query(
    `INSERT INTO exam_invitations
     (exam_id, trainee_id, invited_by_hr_id, invitation_token, overview_text, topics_json, email_sent_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE
       invited_by_hr_id = VALUES(invited_by_hr_id),
       invitation_token = VALUES(invitation_token),
       overview_text = VALUES(overview_text),
       topics_json = VALUES(topics_json),
       email_sent_at = NOW()`,
    [examId, traineeId, hrId, invitationToken, overviewText || null, JSON.stringify(topics || [])]
  );

  const [rows] = await pool.query(
    `SELECT i.id, i.exam_id, i.trainee_id, i.invited_by_hr_id, i.invitation_token, i.overview_text,
            i.topics_json, i.email_sent_at, i.last_opened_at, i.exam_started_at, i.exam_session_token, i.created_at, i.updated_at,
            e.title AS exam_title, e.scheduled_at, e.duration_minutes, e.pass_score, e.allow_back_navigation, e.company_id,
            c.name AS company_name,
            t.full_name AS trainee_name, t.email AS trainee_email,
            hr.full_name AS hr_name
     FROM exam_invitations i
     INNER JOIN exams e ON e.id = i.exam_id
     INNER JOIN companies c ON c.id = e.company_id
     INNER JOIN users t ON t.id = i.trainee_id
     INNER JOIN users hr ON hr.id = i.invited_by_hr_id
     WHERE i.exam_id = ? AND i.trainee_id = ?`,
    [examId, traineeId]
  );

  return mapInvitation(rows[0]);
}

async function getInvitationForTrainee({ examId, traineeId }) {
  const [rows] = await pool.query(
    `SELECT i.id, i.exam_id, i.trainee_id, i.invited_by_hr_id, i.invitation_token, i.overview_text,
            i.topics_json, i.email_sent_at, i.last_opened_at, i.exam_started_at, i.exam_session_token, i.created_at, i.updated_at,
            e.title AS exam_title, e.exam_type, e.scheduled_at, e.duration_minutes, e.pass_score, e.allow_back_navigation, e.company_id,
            c.name AS company_name,
            hr.full_name AS hr_name
     FROM exam_invitations i
     INNER JOIN exams e ON e.id = i.exam_id
     INNER JOIN companies c ON c.id = e.company_id
     INNER JOIN users hr ON hr.id = i.invited_by_hr_id
     WHERE i.exam_id = ? AND i.trainee_id = ?
     LIMIT 1`,
    [examId, traineeId]
  );

  return mapInvitation(rows[0] || null);
}

async function getInvitationByToken(token) {
  const [rows] = await pool.query(
    `SELECT i.id, i.exam_id, i.trainee_id, i.invited_by_hr_id, i.invitation_token, i.overview_text,
            i.topics_json, i.email_sent_at, i.last_opened_at, i.exam_started_at, i.exam_session_token, i.created_at, i.updated_at
     FROM exam_invitations i
     WHERE i.invitation_token = ?
     LIMIT 1`,
    [token]
  );

  return mapInvitation(rows[0] || null);
}

async function touchInvitationOpened(invitationId) {
  await pool.query("UPDATE exam_invitations SET last_opened_at = NOW() WHERE id = ?", [invitationId]);
}

async function startInvitationSession({ invitationId, sessionToken }) {
  await pool.query(
    "UPDATE exam_invitations SET last_opened_at = NOW(), exam_started_at = NOW(), exam_session_token = ? WHERE id = ?",
    [sessionToken, invitationId]
  );
}

async function clearInvitationSession(invitationId) {
  await pool.query("UPDATE exam_invitations SET exam_session_token = NULL WHERE id = ?", [invitationId]);
}

async function getInvitationsByTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT i.id, i.exam_id, i.trainee_id, i.invited_by_hr_id, i.invitation_token, i.overview_text,
            i.topics_json, i.email_sent_at, i.last_opened_at, i.exam_started_at, i.exam_session_token, i.created_at, i.updated_at,
            e.title AS exam_title, e.exam_type, e.scheduled_at, e.duration_minutes, e.pass_score, e.allow_back_navigation,
            c.name AS company_name,
            hr.full_name AS hr_name,
            a.id AS attempt_id, a.score AS attempt_score, a.status AS attempt_status, a.submitted_at
     FROM exam_invitations i
     INNER JOIN exams e ON e.id = i.exam_id
     INNER JOIN companies c ON c.id = e.company_id
     INNER JOIN users hr ON hr.id = i.invited_by_hr_id
     LEFT JOIN exam_attempts a ON a.exam_id = i.exam_id AND a.trainee_id = i.trainee_id
     WHERE i.trainee_id = ?
     ORDER BY e.scheduled_at DESC, i.created_at DESC`,
    [traineeId]
  );

  return rows.map(mapInvitation);
}

async function getPassedAttemptsByCompany({ companyId, startDate, endDate }) {
  const params = [companyId];
  let whereClause = "WHERE e.company_id = ? AND a.status = 'passed'";

  if (startDate) {
    whereClause += " AND DATE(a.submitted_at) >= ?";
    params.push(startDate);
  }

  if (endDate) {
    whereClause += " AND DATE(a.submitted_at) <= ?";
    params.push(endDate);
  }

  const [rows] = await pool.query(
    `SELECT a.id, a.exam_id, a.trainee_id, a.score, a.status, a.recommendation, a.submitted_at,
            e.title AS exam_title,
            t.full_name AS trainee_name, t.email AS trainee_email,
            ta.trainer_id, tr.full_name AS trainer_name
     FROM exam_attempts a
     INNER JOIN exams e ON e.id = a.exam_id
     INNER JOIN users t ON t.id = a.trainee_id
     LEFT JOIN trainer_assignments ta ON ta.trainee_id = a.trainee_id
     LEFT JOIN users tr ON tr.id = ta.trainer_id
     ${whereClause}
     ORDER BY a.score DESC, a.submitted_at DESC`,
    params
  );

  return rows;
}

async function getAttemptByExamAndTrainee({ examId, traineeId }) {
  const [rows] = await pool.query(
    `SELECT id, exam_id, trainee_id, invitation_id, answers_json, score, auto_earned_points, auto_total_points, manual_total_points,
            status, recommendation, recommendation_summary, reviewed_by_trainer_id, reviewed_at, submitted_at
     FROM exam_attempts
     WHERE exam_id = ? AND trainee_id = ?
     LIMIT 1`,
    [examId, traineeId]
  );

  const row = rows[0] || null;
  if (!row) return null;
  return {
    ...row,
    answers: parseJson(row.answers_json, []),
  };
}

async function createAttempt({
  examId,
  traineeId,
  invitationId,
  answers,
  score,
  autoEarnedPoints,
  autoTotalPoints,
  manualTotalPoints,
  status,
  recommendation,
  recommendationSummary = null,
}) {
  const [result] = await pool.query(
    `INSERT INTO exam_attempts
     (exam_id, trainee_id, invitation_id, answers_json, score, auto_earned_points, auto_total_points, manual_total_points, status, recommendation, recommendation_summary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      examId,
      traineeId,
      invitationId,
      JSON.stringify(answers || []),
      score,
      Number(autoEarnedPoints || 0),
      Number(autoTotalPoints || 0),
      Number(manualTotalPoints || 0),
      status,
      recommendation || null,
      recommendationSummary || null,
    ]
  );

  const [rows] = await pool.query(
    `SELECT id, exam_id, trainee_id, invitation_id, answers_json, score, auto_earned_points, auto_total_points, manual_total_points,
            status, recommendation, recommendation_summary, reviewed_by_trainer_id, reviewed_at, submitted_at
     FROM exam_attempts
     WHERE id = ?`,
    [result.insertId]
  );

  const row = rows[0];
  return {
    ...row,
    answers: parseJson(row.answers_json, []),
  };
}

async function getUnderReviewAttemptsByTrainer({ trainerId, companyId }) {
  const [rows] = await pool.query(
    `SELECT a.id, a.exam_id, a.trainee_id, a.invitation_id, a.score, a.auto_earned_points, a.auto_total_points, a.manual_total_points,
            a.status, a.submitted_at, e.title AS exam_title, e.pass_score, t.full_name AS trainee_name, t.email AS trainee_email,
            ta.trainer_id AS assigned_trainer_id, tr.full_name AS assigned_trainer_name
     FROM exam_attempts a
     INNER JOIN exam_invitations i ON i.id = a.invitation_id
     INNER JOIN exams e ON e.id = a.exam_id
     INNER JOIN users t ON t.id = a.trainee_id
     LEFT JOIN trainer_assignments ta ON ta.trainee_id = a.trainee_id
     LEFT JOIN users tr ON tr.id = ta.trainer_id
     WHERE a.status = 'under_review' AND e.company_id = ?
     ORDER BY a.submitted_at ASC`,
    [companyId]
  );

  return rows;
}

async function getAttemptForTrainerReview({ attemptId, trainerId, companyId }) {
  const [rows] = await pool.query(
    `SELECT a.id, a.exam_id, a.trainee_id, a.invitation_id, a.answers_json, a.score, a.auto_earned_points, a.auto_total_points, a.manual_total_points,
            a.status, a.recommendation, a.recommendation_summary, a.submitted_at,
            e.title AS exam_title, e.pass_score, e.company_id,
            t.full_name AS trainee_name, t.email AS trainee_email,
            ta.trainer_id AS assigned_trainer_id, tr.full_name AS assigned_trainer_name
     FROM exam_attempts a
     INNER JOIN exams e ON e.id = a.exam_id
     INNER JOIN users t ON t.id = a.trainee_id
     LEFT JOIN trainer_assignments ta ON ta.trainee_id = a.trainee_id
     LEFT JOIN users tr ON tr.id = ta.trainer_id
     WHERE a.id = ? AND a.status = 'under_review' AND e.company_id = ?
     LIMIT 1`,
    [attemptId, companyId]
  );

  const row = rows[0] || null;
  if (!row) return null;
  return {
    ...row,
    answers: parseJson(row.answers_json, []),
  };
}

async function getManualReviewsByAttempt(attemptId) {
  const [rows] = await pool.query(
    `SELECT id, attempt_id, question_id, trainer_id, awarded_points, feedback, created_at, updated_at
     FROM exam_attempt_manual_reviews
     WHERE attempt_id = ?`,
    [attemptId]
  );

  return rows;
}

async function upsertManualReview({ attemptId, questionId, trainerId, awardedPoints, feedback }) {
  await pool.query(
    `INSERT INTO exam_attempt_manual_reviews
     (attempt_id, question_id, trainer_id, awarded_points, feedback)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE trainer_id = VALUES(trainer_id), awarded_points = VALUES(awarded_points), feedback = VALUES(feedback)`,
    [attemptId, questionId, trainerId, awardedPoints, feedback || null]
  );
}

async function finalizeAttemptReview({
  attemptId,
  score,
  status,
  trainerId,
  recommendation = null,
  recommendationSummary = null,
}) {
  await pool.query(
    `UPDATE exam_attempts
     SET score = ?, status = ?, recommendation = ?, recommendation_summary = ?, reviewed_by_trainer_id = ?, reviewed_at = NOW()
     WHERE id = ?`,
    [score, status, recommendation, recommendationSummary, trainerId, attemptId]
  );

  const [rows] = await pool.query(
    `SELECT id, exam_id, trainee_id, invitation_id, answers_json, score, auto_earned_points, auto_total_points, manual_total_points,
            status, recommendation, recommendation_summary, reviewed_by_trainer_id, reviewed_at, submitted_at
     FROM exam_attempts
     WHERE id = ?`,
    [attemptId]
  );

  const row = rows[0];
  return {
    ...row,
    answers: parseJson(row.answers_json, []),
  };
}

module.exports = {
  createOrUpdateInvitation,
  getInvitationForTrainee,
  getInvitationByToken,
  touchInvitationOpened,
  startInvitationSession,
  clearInvitationSession,
  getInvitationsByTrainee,
  getPassedAttemptsByCompany,
  getAttemptByExamAndTrainee,
  createAttempt,
  getUnderReviewAttemptsByTrainer,
  getAttemptForTrainerReview,
  getManualReviewsByAttempt,
  upsertManualReview,
  finalizeAttemptReview,
};
