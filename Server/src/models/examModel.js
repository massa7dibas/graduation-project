const pool = require("../config/db");

async function getAllExams(companyId = null) {
  let sql = `SELECT e.id, e.title, e.exam_type, e.scheduled_at, e.duration_minutes,
                    c.name AS company_name,
                    u.full_name AS trainer_name
             FROM exams e
             LEFT JOIN companies c ON c.id = e.company_id
             INNER JOIN users u ON u.id = e.created_by_trainer_id`;
  const params = [];

  if (companyId) {
    sql += " WHERE e.company_id = ?";
    params.push(companyId);
  }

  sql += " ORDER BY e.scheduled_at DESC";

  const [rows] = await pool.query(sql, params);
  return rows;
}

async function hasExamForCompany(companyId) {
  const [rows] = await pool.query(
    "SELECT id FROM exams WHERE company_id = ? LIMIT 1",
    [companyId]
  );
  return Boolean(rows[0]);
}

async function createExam({ title, examType, scheduledAt, durationMinutes, companyId, trainerId }) {
  if (companyId) {
    const exists = await hasExamForCompany(companyId);
    if (exists) {
      const error = new Error("This company already has an exam");
      error.code = "COMPANY_EXAM_EXISTS";
      throw error;
    }
  }

  const [result] = await pool.query(
    `INSERT INTO exams (title, exam_type, scheduled_at, duration_minutes, company_id, created_by_trainer_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [title, examType, scheduledAt, durationMinutes, companyId || null, trainerId]
  );

  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.exam_type, e.scheduled_at, e.duration_minutes,
            c.name AS company_name,
            u.full_name AS trainer_name
     FROM exams e
     LEFT JOIN companies c ON c.id = e.company_id
     INNER JOIN users u ON u.id = e.created_by_trainer_id
     WHERE e.id = ?`,
    [result.insertId]
  );

  return rows[0];
}

module.exports = {
  getAllExams,
  createExam,
};
