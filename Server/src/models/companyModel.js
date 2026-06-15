const pool = require("../config/db");

async function getAllCompanies(traineeId) {
  let sql =
    "SELECT c.id, c.name, c.email, c.contact_phone, c.industry, c.is_active, c.created_at FROM companies c WHERE c.is_active = 1 ORDER BY c.created_at DESC";
  let params = [];

  if (traineeId) {
    sql = `
      SELECT
        c.id,
        c.name,
        c.email,
        c.contact_phone,
        c.industry,
        c.is_active,
        c.created_at,
        a.id AS application_id,
        a.status AS application_status
      FROM companies c
      INNER JOIN users trainee ON trainee.id = ?
      LEFT JOIN company_applications a
        ON a.company_id = c.id AND a.trainee_id = ?
      LEFT JOIN university_company_contracts ucc
        ON ucc.company_id = c.id
       AND ucc.university_id = trainee.university_id
       AND ucc.status = 'active'
      WHERE c.is_active = 1
        AND (
          trainee.university_id IS NULL
          OR ucc.id IS NOT NULL
        )
      ORDER BY c.created_at DESC
    `;
    params = [traineeId, traineeId];
  }

  const [rows] = await pool.query(sql, params);
  return rows;
}

async function getPublicCompanies() {
  const [rows] = await pool.query(
    `SELECT id, name, email, contact_phone, industry, created_by_hr_user_id, is_active, required_training_hours, created_at
     FROM companies
     WHERE is_active = 1
     ORDER BY created_at DESC`
  );
  return rows;
}

async function getCompanyById(id) {
  const [rows] = await pool.query(
    `SELECT id, name, email, contact_phone, industry, created_by_hr_user_id, is_active, required_training_hours, created_at
     FROM companies
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function createCompany({ name, email, industry, contactPhone = null, createdByHrUserId = null }) {
  const [result] = await pool.query(
    "INSERT INTO companies (name, email, contact_phone, industry, created_by_hr_user_id) VALUES (?, ?, ?, ?, ?)",
    [name, email, contactPhone, industry, createdByHrUserId]
  );

  const [rows] = await pool.query(
    "SELECT id, name, email, contact_phone, industry, created_by_hr_user_id, is_active, required_training_hours, created_at FROM companies WHERE id = ?",
    [result.insertId]
  );

  return rows[0];
}

async function getCompanyAccessStatus(companyId) {
  const [rows] = await pool.query(
    `SELECT
        c.id,
        c.name,
        c.email,
        c.contact_phone,
        c.industry,
        c.is_active,
        c.required_training_hours,
        cs.id AS subscription_id,
        cs.plan_type,
        cs.starts_at,
        cs.ends_at,
        cs.is_active AS subscription_enabled,
        cs.notes,
        CASE
          WHEN cs.id IS NULL THEN 'missing'
          WHEN cs.is_active = 0 THEN 'inactive'
          WHEN cs.ends_at < CURDATE() THEN 'expired'
          ELSE 'active'
        END AS subscription_status
     FROM companies c
     LEFT JOIN company_subscriptions cs
       ON cs.id = (
         SELECT inner_cs.id
         FROM company_subscriptions inner_cs
         WHERE inner_cs.company_id = c.id
         ORDER BY inner_cs.ends_at DESC, inner_cs.id DESC
         LIMIT 1
       )
     WHERE c.id = ?
     LIMIT 1`,
    [companyId]
  );

  return rows[0] || null;
}

async function updateCompanyRequiredTrainingHours({ companyId, requiredTrainingHours }) {
  await pool.query(
    "UPDATE companies SET required_training_hours = ? WHERE id = ?",
    [requiredTrainingHours, companyId]
  );
  return getCompanyById(companyId);
}

async function setCompanyActivation({ companyId, isActive }) {
  await pool.query("UPDATE companies SET is_active = ? WHERE id = ?", [isActive ? 1 : 0, companyId]);
  return getCompanyById(companyId);
}

async function isCompanyAvailableToTrainee({ companyId, traineeId }) {
  const [rows] = await pool.query(
    `SELECT c.id
     FROM companies c
     INNER JOIN users trainee ON trainee.id = ?
     LEFT JOIN university_company_contracts ucc
       ON ucc.company_id = c.id
      AND ucc.university_id = trainee.university_id
      AND ucc.status = 'active'
     WHERE c.id = ?
       AND c.is_active = 1
       AND (
         trainee.university_id IS NULL
         OR ucc.id IS NOT NULL
       )
     LIMIT 1`,
    [traineeId, companyId]
  );

  return Boolean(rows[0]);
}

async function createOrUpdateApplication({
  companyId,
  traineeId,
  fullName,
  gpaValue,
  gpaScale,
  message,
  cvPath,
}) {
  const [existingRows] = await pool.query(
    `SELECT id, status
     FROM company_applications
     WHERE company_id = ? AND trainee_id = ?
     LIMIT 1`,
    [companyId, traineeId]
  );

  const existing = existingRows[0];

  if (!existing) {
    const [result] = await pool.query(
      `INSERT INTO company_applications
       (company_id, trainee_id, full_name, gpa_value, gpa_scale, message, cv_path, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [companyId, traineeId, fullName, gpaValue, gpaScale, message, cvPath]
    );

    const [rows] = await pool.query(
      `SELECT id, company_id, trainee_id, full_name, gpa_value, gpa_scale, message, cv_path, status, created_at, updated_at
       FROM company_applications
       WHERE id = ?`,
      [result.insertId]
    );

    return rows[0];
  }

  if (existing.status !== "rejected") {
    return null;
  }

  await pool.query(
    `UPDATE company_applications
     SET full_name = ?, gpa_value = ?, gpa_scale = ?, message = ?, cv_path = ?, status = 'pending', updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [fullName, gpaValue, gpaScale, message, cvPath, existing.id]
  );

  const [rows] = await pool.query(
    `SELECT id, company_id, trainee_id, full_name, gpa_value, gpa_scale, message, cv_path, status, created_at, updated_at
     FROM company_applications
     WHERE id = ?`,
    [existing.id]
  );

  return rows[0];
}

async function getApplicationsByCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.company_id, a.trainee_id, a.full_name, a.gpa_value, a.gpa_scale, a.message, a.cv_path, a.status, a.created_at, a.updated_at,
            u.email AS trainee_email, u.company_id AS trainee_company_id
     FROM company_applications a
     INNER JOIN users u ON u.id = a.trainee_id
     WHERE a.company_id = ?
       AND NOT EXISTS (
         SELECT 1
         FROM exam_invitations ei
         INNER JOIN exams e ON e.id = ei.exam_id
         WHERE ei.trainee_id = a.trainee_id AND e.company_id = a.company_id
       )
     ORDER BY a.updated_at DESC, a.created_at DESC`,
    [companyId]
  );

  return rows;
}

async function getPendingApplicationsByCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.company_id, a.trainee_id, a.full_name, a.gpa_value, a.gpa_scale, a.message, a.cv_path, a.status, a.created_at, a.updated_at,
            u.email AS trainee_email, u.company_id AS trainee_company_id
     FROM company_applications a
     INNER JOIN users u ON u.id = a.trainee_id
     WHERE a.company_id = ?
       AND a.status = 'pending'
     ORDER BY a.updated_at DESC, a.created_at DESC`,
    [companyId]
  );

  return rows;
}

module.exports = {
  getAllCompanies,
  getPublicCompanies,
  getCompanyById,
  getCompanyAccessStatus,
  setCompanyActivation,
  isCompanyAvailableToTrainee,
  createCompany,
  updateCompanyRequiredTrainingHours,
  createOrUpdateApplication,
  getApplicationsByCompany,
  getPendingApplicationsByCompany,
};
