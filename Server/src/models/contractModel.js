const pool = require("../config/db");

async function createUniversityContractRequest({
  universityId,
  companyId,
  requestedByUniversityUserId,
}) {
  const [result] = await pool.query(
    `INSERT INTO university_company_contracts
     (university_id, company_id, requested_by_university_user_id, status)
     VALUES (?, ?, ?, 'pending')`,
    [universityId, companyId, requestedByUniversityUserId]
  );
  return getContractById(result.insertId);
}

async function getContractById(id) {
  const [rows] = await pool.query(
    `SELECT id, university_id, company_id, requested_by_university_user_id, reviewed_by_hr_user_id,
            status, training_plan, requested_at, reviewed_at, activated_at, created_at, updated_at
     FROM university_company_contracts
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function getActiveContractCompanyIdsForUniversity(universityId) {
  const [rows] = await pool.query(
    `SELECT company_id
     FROM university_company_contracts
     WHERE university_id = ? AND status = 'active'`,
    [universityId]
  );
  return rows.map((row) => row.company_id);
}

async function getContractsForUniversity(universityId) {
  const [rows] = await pool.query(
    `SELECT ucc.id, ucc.company_id, ucc.status, ucc.training_plan, ucc.requested_at, ucc.activated_at,
            c.name AS company_name, c.email AS company_email, c.industry
     FROM university_company_contracts ucc
     INNER JOIN companies c ON c.id = ucc.company_id
     WHERE ucc.university_id = ?
     ORDER BY ucc.requested_at DESC, ucc.id DESC`,
    [universityId]
  );
  return rows;
}

async function getContractsForCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT ucc.id, ucc.university_id, ucc.status, ucc.training_plan, ucc.requested_at, ucc.activated_at,
            up.name AS university_name, up.contact_email AS university_email, up.student_email_domain
     FROM university_company_contracts ucc
     INNER JOIN university_profiles up ON up.id = ucc.university_id
     WHERE ucc.company_id = ?
     ORDER BY ucc.requested_at DESC, ucc.id DESC`,
    [companyId]
  );
  return rows;
}

async function activateUniversityContract({ contractId, hrUserId, trainingPlan }) {
  await pool.query(
    `UPDATE university_company_contracts
     SET status = 'active',
         reviewed_by_hr_user_id = ?,
         training_plan = ?,
         reviewed_at = NOW(),
         activated_at = NOW()
     WHERE id = ?`,
    [hrUserId, trainingPlan, contractId]
  );
  return getContractById(contractId);
}

module.exports = {
  createUniversityContractRequest,
  getContractById,
  getActiveContractCompanyIdsForUniversity,
  getContractsForUniversity,
  getContractsForCompany,
  activateUniversityContract,
};
