const pool = require("../config/db");

function buildSearchPattern(search) {
  return `%${String(search || "").trim()}%`;
}

async function getCompaniesOverview({ search = "", subscriptionStatus = "all" }) {
  const filters = [];
  const params = [];

  if (String(search).trim()) {
    filters.push("(c.name LIKE ? OR c.email LIKE ? OR c.industry LIKE ?)");
    const pattern = buildSearchPattern(search);
    params.push(pattern, pattern, pattern);
  }

  if (subscriptionStatus === "active") {
    filters.push("latest_subscription.id IS NOT NULL AND latest_subscription.is_active = 1 AND latest_subscription.ends_at >= CURDATE()");
  } else if (subscriptionStatus === "inactive") {
    filters.push("(latest_subscription.id IS NULL OR latest_subscription.is_active = 0 OR latest_subscription.ends_at < CURDATE())");
  }

  const whereSql = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const [rows] = await pool.query(
    `SELECT
        c.id,
        c.name,
        c.email,
        c.contact_phone,
        c.industry,
        c.is_active,
        c.created_at,
        owner.id AS hr_user_id,
        owner.full_name AS hr_name,
        owner.email AS hr_email,
        (
          SELECT COUNT(*)
          FROM users trainer_users
          WHERE trainer_users.company_id = c.id AND trainer_users.role = 'trainer'
        ) AS trainers_count,
        (
          SELECT COUNT(*)
          FROM users trainee_users
          WHERE trainee_users.company_id = c.id AND trainee_users.role = 'trainee'
        ) AS trainees_count,
        (
          SELECT COUNT(DISTINCT progress.trainee_id)
          FROM trainee_progress progress
          WHERE progress.company_id = c.id
            AND progress.trainer_evaluation IS NOT NULL
            AND TRIM(progress.trainer_evaluation) <> ''
        ) AS completed_training_count,
        COALESCE((
          SELECT ROUND(AVG(attempts.score), 2)
          FROM exams exam
          INNER JOIN exam_attempts attempts ON attempts.exam_id = exam.id
          WHERE exam.company_id = c.id
        ), 0) AS rating_score,
        latest_subscription.id AS subscription_id,
        latest_subscription.plan_type,
        latest_subscription.starts_at,
        latest_subscription.ends_at,
        latest_subscription.is_active AS subscription_enabled,
        latest_subscription.notes,
        CASE
          WHEN latest_subscription.id IS NULL THEN 'missing'
          WHEN latest_subscription.is_active = 0 THEN 'inactive'
          WHEN latest_subscription.ends_at < CURDATE() THEN 'expired'
          ELSE 'active'
        END AS subscription_status
     FROM companies c
     LEFT JOIN users owner ON owner.id = c.created_by_hr_user_id
     LEFT JOIN company_subscriptions latest_subscription
       ON latest_subscription.id = (
         SELECT cs.id
         FROM company_subscriptions cs
         WHERE cs.company_id = c.id
         ORDER BY cs.ends_at DESC, cs.id DESC
         LIMIT 1
       )
     ${whereSql}
     ORDER BY rating_score DESC, trainers_count DESC, trainees_count DESC, c.created_at DESC`,
    params
  );

  return rows;
}

async function getUniversitiesOverview({ search = "", subscriptionStatus = "all" }) {
  const filters = [];
  const params = [];

  if (String(search).trim()) {
    filters.push("(up.name LIKE ? OR up.contact_email LIKE ? OR up.student_email_domain LIKE ?)");
    const pattern = buildSearchPattern(search);
    params.push(pattern, pattern, pattern);
  }

  if (subscriptionStatus === "active") {
    filters.push("latest_subscription.id IS NOT NULL AND latest_subscription.is_active = 1 AND latest_subscription.ends_at >= CURDATE()");
  } else if (subscriptionStatus === "inactive") {
    filters.push("(latest_subscription.id IS NULL OR latest_subscription.is_active = 0 OR latest_subscription.ends_at < CURDATE())");
  }

  const whereSql = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const [rows] = await pool.query(
    `SELECT
        up.id,
        up.name,
        up.contact_email,
        up.contact_phone,
        up.student_email_domain,
        up.status,
        up.created_at,
        owner.id AS admin_user_id,
        owner.full_name AS admin_name,
        owner.email AS admin_email,
        COALESCE(stats.students_count, 0) AS students_count,
        COALESCE(stats.completed_training_count, 0) AS completed_training_count,
        COALESCE(stats.active_contracts_count, 0) AS active_contracts_count,
        latest_subscription.id AS subscription_id,
        latest_subscription.plan_type,
        latest_subscription.starts_at,
        latest_subscription.ends_at,
        latest_subscription.is_active AS subscription_enabled,
        latest_subscription.notes,
        CASE
          WHEN latest_subscription.id IS NULL THEN 'missing'
          WHEN latest_subscription.is_active = 0 THEN 'inactive'
          WHEN latest_subscription.ends_at < CURDATE() THEN 'expired'
          ELSE 'active'
        END AS subscription_status
     FROM university_profiles up
     LEFT JOIN users owner ON owner.id = up.admin_user_id
     LEFT JOIN (
       SELECT
         u.university_id,
         COUNT(DISTINCT u.id) AS students_count,
         COUNT(DISTINCT CASE
           WHEN tp.trainer_evaluation IS NOT NULL AND TRIM(tp.trainer_evaluation) <> '' THEN tp.trainee_id
         END) AS completed_training_count,
         COUNT(DISTINCT CASE WHEN ucc.status = 'active' THEN ucc.id END) AS active_contracts_count
       FROM users u
       LEFT JOIN trainee_progress tp ON tp.trainee_id = u.id
       LEFT JOIN university_company_contracts ucc ON ucc.university_id = u.university_id
       WHERE u.role = 'trainee'
       GROUP BY u.university_id
     ) stats ON stats.university_id = up.id
     LEFT JOIN university_subscriptions latest_subscription
       ON latest_subscription.id = (
         SELECT us.id
         FROM university_subscriptions us
         WHERE us.university_id = up.id
         ORDER BY us.ends_at DESC, us.id DESC
         LIMIT 1
       )
     ${whereSql}
     ORDER BY students_count DESC, active_contracts_count DESC, up.created_at DESC`,
    params
  );

  return rows;
}

module.exports = {
  getCompaniesOverview,
  getUniversitiesOverview,
};
