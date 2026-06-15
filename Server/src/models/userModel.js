const pool = require("../config/db");

async function getUsersByRole(role) {
  const [rows] = await pool.query(
    "SELECT id, full_name, email, phone_number, role, status, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, created_at FROM users WHERE role = ? ORDER BY created_at DESC",
    [role]
  );
  return rows;
}

async function getUsersByRoleAndCompany(role, companyId) {
  const [rows] = await pool.query(
    `SELECT id, full_name, email, role, status, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, created_at
            , phone_number
     FROM users
     WHERE role = ? AND company_id = ?
     ORDER BY created_at DESC`,
    [role, companyId]
  );
  return rows;
}

async function getUserById(id) {
  const [rows] = await pool.query(
    "SELECT id, full_name, email, phone_number, role, status, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, desktop_last_seen_at, desktop_presence_active, created_at FROM users WHERE id = ? LIMIT 1",
    [id]
  );

  return rows[0] || null;
}

async function findUserAuthByEmail(email) {
  const [rows] = await pool.query(
    `SELECT id, full_name, email, phone_number, role, status, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, password_hash, reset_token, reset_token_expires_at
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email]
  );

  return rows[0] || null;
}

async function createUser({
  fullName,
  email,
  role,
  passwordHash,
  companyId = null,
  universityId = null,
  phoneNumber = null,
  status = "active",
  canManageCompanyExam = 0,
  canConductInterview = 0,
  canReviewCompanyExam = 0,
}) {
  const [result] = await pool.query(
    "INSERT INTO users (full_name, email, phone_number, role, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, status, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [fullName, email, phoneNumber, role, companyId, universityId, canManageCompanyExam, canConductInterview, canReviewCompanyExam, status, passwordHash]
  );

  return getUserById(result.insertId);
}

async function getTraineesForHrCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT id, full_name, email, phone_number, role, status, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, created_at
     FROM users
     WHERE role = 'trainee' AND (company_id = ? OR company_id IS NULL)
     ORDER BY created_at DESC`,
    [companyId]
  );
  return rows;
}

async function getUserAuthById(id) {
  const [rows] = await pool.query(
    `SELECT id, full_name, email, phone_number, role, status, company_id, university_id, can_manage_company_exam, can_conduct_interview, can_review_company_exam, password_hash
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function updateUserProfile({ id, fullName, phoneNumber }) {
  await pool.query(
    `UPDATE users
     SET full_name = ?, phone_number = ?
     WHERE id = ?`,
    [fullName, phoneNumber || null, id]
  );

  return getUserById(id);
}

async function updateUserPasswordHash({ id, passwordHash }) {
  await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [passwordHash, id]);
}

async function updateUserStatusAndCompany({ id, status, companyId = null, role = null }) {
  if (role) {
    await pool.query(
      "UPDATE users SET status = ?, company_id = ?, role = ? WHERE id = ?",
      [status, companyId, role, id]
    );
    return;
  }

  await pool.query("UPDATE users SET status = ?, company_id = ? WHERE id = ?", [
    status,
    companyId,
    id,
  ]);
}

async function updateUserUniversity({ id, universityId = null }) {
  await pool.query("UPDATE users SET university_id = ? WHERE id = ?", [universityId, id]);
  return getUserById(id);
}

async function syncTraineeUniversityByEmail({ userId, email }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail.includes("@")) {
    return null;
  }

  const domain = normalizedEmail.split("@")[1];
  const [universityRows] = await pool.query(
    `SELECT id
     FROM university_profiles
     WHERE LOWER(student_email_domain) = ?
     LIMIT 1`,
    [domain]
  );

  const universityId = universityRows[0]?.id || null;
  await pool.query(
    `UPDATE users
     SET university_id = ?
     WHERE id = ? AND role = 'trainee'`,
    [universityId, userId]
  );

  return getUserById(userId);
}

async function setTrainerExamPermission({ trainerId, canManage }) {
  await pool.query(
    `UPDATE users
     SET can_manage_company_exam = ?
     WHERE id = ? AND role = 'trainer'`,
    [canManage ? 1 : 0, trainerId]
  );

  return getUserById(trainerId);
}

async function setTrainerInterviewPermission({ trainerId, canConduct }) {
  await pool.query(
    `UPDATE users
     SET can_conduct_interview = ?
     WHERE id = ? AND role = 'trainer'`,
    [canConduct ? 1 : 0, trainerId]
  );

  return getUserById(trainerId);
}

async function setTrainerExamReviewPermission({ trainerId, canReview }) {
  await pool.query(
    `UPDATE users
     SET can_review_company_exam = ?
     WHERE id = ? AND role = 'trainer'`,
    [canReview ? 1 : 0, trainerId]
  );

  return getUserById(trainerId);
}

async function promoteTraineeToTrainer({ traineeId, companyId }) {
  const [rows] = await pool.query(
    `SELECT id, role
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [traineeId]
  );

  const trainee = rows[0];
  if (!trainee || trainee.role !== "trainee") {
    return null;
  }

  await pool.query(
    `UPDATE users
     SET role = 'trainer', company_id = ?
     WHERE id = ?`,
    [companyId, traineeId]
  );

  return getUserById(traineeId);
}

async function saveResetToken({ email, resetToken, expiresAt }) {
  await pool.query(
    "UPDATE users SET reset_token = ?, reset_token_expires_at = ? WHERE email = ?",
    [resetToken, expiresAt, email]
  );
}

async function resetPassword({ email, resetToken, passwordHash }) {
  const [result] = await pool.query(
    `UPDATE users
     SET password_hash = ?, reset_token = NULL, reset_token_expires_at = NULL
     WHERE email = ?
       AND reset_token = ?
       AND reset_token_expires_at IS NOT NULL
       AND reset_token_expires_at > NOW()`,
    [passwordHash, email, resetToken]
  );

  return result.affectedRows > 0;
}

module.exports = {
  getUsersByRole,
  getUsersByRoleAndCompany,
  getUserById,
  findUserAuthByEmail,
  createUser,
  saveResetToken,
  resetPassword,
  getTraineesForHrCompany,
  promoteTraineeToTrainer,
  getUserAuthById,
  updateUserProfile,
  updateUserPasswordHash,
  updateUserStatusAndCompany,
  updateUserUniversity,
  syncTraineeUniversityByEmail,
  setTrainerExamPermission,
  setTrainerInterviewPermission,
  setTrainerExamReviewPermission,
};
