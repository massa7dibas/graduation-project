const pool = require("../config/db");

async function getAllSubmissions() {
  const [rows] = await pool.query(
    `SELECT s.id, s.score, s.ai_track, s.ai_decision, s.hr_decision, s.submitted_at,
            e.company_id,
            t.full_name AS trainee_name,
            e.title AS exam_title
     FROM exam_submissions s
     INNER JOIN users t ON t.id = s.trainee_id
     INNER JOIN exams e ON e.id = s.exam_id
     ORDER BY s.submitted_at DESC`
  );

  return rows;
}

async function createSubmission({ examId, traineeId, score, aiTrack, aiDecision }) {
  const [result] = await pool.query(
    `INSERT INTO exam_submissions (exam_id, trainee_id, score, ai_track, ai_decision)
     VALUES (?, ?, ?, ?, ?)`,
    [examId, traineeId, score, aiTrack, aiDecision]
  );

  const [rows] = await pool.query(
    `SELECT s.id, s.score, s.ai_track, s.ai_decision, s.hr_decision, s.submitted_at,
            s.exam_id, s.trainee_id,
            e.company_id,
            t.full_name AS trainee_name,
            e.title AS exam_title
     FROM exam_submissions s
     INNER JOIN users t ON t.id = s.trainee_id
     INNER JOIN exams e ON e.id = s.exam_id
     WHERE s.id = ?`,
    [result.insertId]
  );

  return rows[0];
}

module.exports = {
  getAllSubmissions,
  createSubmission,
};
