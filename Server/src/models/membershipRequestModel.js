const pool = require("../config/db");

async function createMembershipRequest({ userId, companyId, requestedRole }) {
  const [result] = await pool.query(
    `INSERT INTO company_membership_requests
     (user_id, company_id, requested_role, status)
     VALUES (?, ?, ?, 'pending')`,
    [userId, companyId, requestedRole]
  );

  const [rows] = await pool.query(
    `SELECT id, user_id, company_id, requested_role, status, created_at, reviewed_at
     FROM company_membership_requests
     WHERE id = ?`,
    [result.insertId]
  );

  return rows[0];
}

async function getRequestsForCompanyCreator(hrUserId) {
  const [rows] = await pool.query(
    `SELECT
        r.id,
        r.user_id,
        r.company_id,
        r.requested_role,
        r.status,
        r.created_at,
        u.full_name AS user_full_name,
        u.email AS user_email,
        u.phone_number AS user_phone_number,
        c.name AS company_name
     FROM company_membership_requests r
     INNER JOIN companies c ON c.id = r.company_id
     INNER JOIN users u ON u.id = r.user_id
     WHERE c.created_by_hr_user_id = ? AND r.status = 'pending'
     ORDER BY r.created_at DESC`,
    [hrUserId]
  );
  return rows;
}

async function getRequestById(requestId) {
  const [rows] = await pool.query(
    `SELECT id, user_id, company_id, requested_role, status
     FROM company_membership_requests
     WHERE id = ?
     LIMIT 1`,
    [requestId]
  );
  return rows[0] || null;
}

async function reviewRequest({ requestId, decision, hrUserId }) {
  await pool.query(
    `UPDATE company_membership_requests
     SET status = ?, reviewed_by_hr_user_id = ?, reviewed_at = NOW()
     WHERE id = ?`,
    [decision, hrUserId, requestId]
  );
}

module.exports = {
  createMembershipRequest,
  getRequestsForCompanyCreator,
  getRequestById,
  reviewRequest,
};
