const pool = require("../config/db");

async function upsertTraineeProgress({
  traineeId,
  trainerId,
  companyId,
  trainingHours,
  trainerEvaluation,
}) {
  await pool.query(
    `INSERT INTO trainee_progress (trainee_id, trainer_id, company_id, training_hours, trainer_evaluation)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       training_hours = VALUES(training_hours),
       trainer_evaluation = VALUES(trainer_evaluation),
       updated_at = CURRENT_TIMESTAMP`,
    [traineeId, trainerId, companyId, trainingHours, trainerEvaluation || null]
  );

  const [rows] = await pool.query(
    `SELECT p.id, p.training_hours, p.trainer_evaluation, p.updated_at,
            te.id AS trainee_id, te.full_name AS trainee_name,
            tr.id AS trainer_id, tr.full_name AS trainer_name
     FROM trainee_progress p
     INNER JOIN users te ON te.id = p.trainee_id
     INNER JOIN users tr ON tr.id = p.trainer_id
     WHERE p.trainee_id = ? AND p.trainer_id = ? AND p.company_id = ?
     LIMIT 1`,
    [traineeId, trainerId, companyId]
  );
  return rows[0] || null;
}

async function getProgressByCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.training_hours, p.trainer_evaluation, p.updated_at,
            te.full_name AS trainee_name, te.email AS trainee_email,
            tr.full_name AS trainer_name
     FROM trainee_progress p
     INNER JOIN users te ON te.id = p.trainee_id
     INNER JOIN users tr ON tr.id = p.trainer_id
     WHERE p.company_id = ?
     ORDER BY p.updated_at DESC`,
    [companyId]
  );
  return rows;
}

async function getProgressRecord({ traineeId, trainerId, companyId }) {
  const [rows] = await pool.query(
    `SELECT id, training_hours, trainer_evaluation, updated_at
     FROM trainee_progress
     WHERE trainee_id = ? AND trainer_id = ? AND company_id = ?
     LIMIT 1`,
    [traineeId, trainerId, companyId]
  );
  return rows[0] || null;
}

module.exports = {
  upsertTraineeProgress,
  getProgressByCompany,
  getProgressRecord,
};
