const pool = require("../config/db");

async function createCompanySubscription({
  companyId,
  startsAt,
  endsAt,
  isActive = true,
  notes = null,
}) {
  const [result] = await pool.query(
    `INSERT INTO company_subscriptions (company_id, plan_type, starts_at, ends_at, is_active, notes)
     VALUES (?, 'annual', ?, ?, ?, ?)`,
    [companyId, startsAt, endsAt, isActive ? 1 : 0, notes]
  );

  const [rows] = await pool.query(
    `SELECT id, company_id, plan_type, starts_at, ends_at, is_active, notes, created_at, updated_at
     FROM company_subscriptions
     WHERE id = ?`,
    [result.insertId]
  );
  return rows[0] || null;
}

async function createUniversitySubscription({
  universityId,
  startsAt,
  endsAt,
  isActive = true,
  notes = null,
}) {
  const [result] = await pool.query(
    `INSERT INTO university_subscriptions (university_id, plan_type, starts_at, ends_at, is_active, notes)
     VALUES (?, 'monthly', ?, ?, ?, ?)`,
    [universityId, startsAt, endsAt, isActive ? 1 : 0, notes]
  );

  const [rows] = await pool.query(
    `SELECT id, university_id, plan_type, starts_at, ends_at, is_active, notes, created_at, updated_at
     FROM university_subscriptions
     WHERE id = ?`,
    [result.insertId]
  );
  return rows[0] || null;
}

async function getLatestCompanySubscription(companyId) {
  const [rows] = await pool.query(
    `SELECT
        id,
        company_id,
        plan_type,
        starts_at,
        ends_at,
        is_active,
        notes,
        created_at,
        updated_at,
        CASE
          WHEN is_active = 0 THEN 'inactive'
          WHEN ends_at < CURDATE() THEN 'expired'
          ELSE 'active'
        END AS status
     FROM company_subscriptions
     WHERE company_id = ?
     ORDER BY ends_at DESC, id DESC
     LIMIT 1`,
    [companyId]
  );

  return rows[0] || null;
}

async function getLatestUniversitySubscription(universityId) {
  const [rows] = await pool.query(
    `SELECT
        id,
        university_id,
        plan_type,
        starts_at,
        ends_at,
        is_active,
        notes,
        created_at,
        updated_at,
        CASE
          WHEN is_active = 0 THEN 'inactive'
          WHEN ends_at < CURDATE() THEN 'expired'
          ELSE 'active'
        END AS status
     FROM university_subscriptions
     WHERE university_id = ?
     ORDER BY ends_at DESC, id DESC
     LIMIT 1`,
    [universityId]
  );

  return rows[0] || null;
}

module.exports = {
  createCompanySubscription,
  createUniversitySubscription,
  getLatestCompanySubscription,
  getLatestUniversitySubscription,
};
