const pool = require("../config/db");

async function createAssignment({ traineeId, trainerId, hrId, track }) {
  await pool.query(
    `INSERT INTO trainer_assignments (trainee_id, trainer_id, assigned_by_hr_id, track)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE trainer_id = VALUES(trainer_id), assigned_by_hr_id = VALUES(assigned_by_hr_id), track = VALUES(track), assigned_at = CURRENT_TIMESTAMP`,
    [traineeId, trainerId, hrId, track]
  );

  const [rows] = await pool.query(
    `SELECT a.id, a.track, a.assigned_at,
            tr.full_name AS trainer_name,
            te.full_name AS trainee_name,
            hr.full_name AS hr_name
     FROM trainer_assignments a
     INNER JOIN users tr ON tr.id = a.trainer_id
     INNER JOIN users te ON te.id = a.trainee_id
     INNER JOIN users hr ON hr.id = a.assigned_by_hr_id
     WHERE a.trainee_id = ?`,
    [traineeId]
  );

  return rows[0];
}

async function getAllAssignments() {
  const [rows] = await pool.query(
    `SELECT a.id, a.track, a.assigned_at,
            tr.id AS trainer_id,
            tr.full_name AS trainer_name,
            te.id AS trainee_id,
            te.full_name AS trainee_name,
            hr.full_name AS hr_name
     FROM trainer_assignments a
     INNER JOIN users tr ON tr.id = a.trainer_id
     INNER JOIN users te ON te.id = a.trainee_id
     INNER JOIN users hr ON hr.id = a.assigned_by_hr_id
     ORDER BY a.assigned_at DESC`
  );

  return rows;
}

async function getAssignmentsByCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.track, a.assigned_at,
            tr.id AS trainer_id,
            tr.full_name AS trainer_name,
            te.id AS trainee_id,
            te.full_name AS trainee_name,
            hr.full_name AS hr_name
     FROM trainer_assignments a
     INNER JOIN users tr ON tr.id = a.trainer_id
     INNER JOIN users te ON te.id = a.trainee_id
     INNER JOIN users hr ON hr.id = a.assigned_by_hr_id
     WHERE tr.company_id = ? AND te.company_id = ?
     ORDER BY a.assigned_at DESC`,
    [companyId, companyId]
  );
  return rows;
}

async function getAssignmentsByTrainer(trainerId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.track, a.assigned_at,
            tr.id AS trainer_id,
            tr.full_name AS trainer_name,
            te.id AS trainee_id,
            te.full_name AS trainee_name,
            te.email AS trainee_email,
            hr.full_name AS hr_name
     FROM trainer_assignments a
     INNER JOIN users tr ON tr.id = a.trainer_id
     INNER JOIN users te ON te.id = a.trainee_id
     INNER JOIN users hr ON hr.id = a.assigned_by_hr_id
     WHERE a.trainer_id = ?
     ORDER BY a.assigned_at DESC`,
    [trainerId]
  );

  return rows;
}

async function getAssignmentByTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.track, a.assigned_at,
            tr.id AS trainer_id,
            tr.full_name AS trainer_name,
            tr.email AS trainer_email,
            te.id AS trainee_id,
            te.full_name AS trainee_name
     FROM trainer_assignments a
     INNER JOIN users tr ON tr.id = a.trainer_id
     INNER JOIN users te ON te.id = a.trainee_id
     WHERE a.trainee_id = ?
     LIMIT 1`,
    [traineeId]
  );

  return rows[0] || null;
}

module.exports = {
  createAssignment,
  getAllAssignments,
  getAssignmentsByCompany,
  getAssignmentsByTrainer,
  getAssignmentByTrainee,
};
