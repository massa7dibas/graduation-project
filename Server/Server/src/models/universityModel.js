const pool = require("../config/db");

function buildWeeklyReports(rows = []) {
  return Array.from({ length: 20 }, (_, index) => {
    const weekNumber = index + 1;
    const existing = rows.find((item) => Number(item.week_number) === weekNumber);

    return {
      week_number: weekNumber,
      summary: existing?.summary || "",
      university_note: existing?.university_note || "",
      viewed_by_university: Boolean(existing?.viewed_by_university),
      viewed_at: existing?.viewed_at || null,
    };
  });
}

async function getContractAttachmentsByContractIds(contractIds) {
  if (!Array.isArray(contractIds) || contractIds.length === 0) {
    return {};
  }

  const [rows] = await pool.query(
    `SELECT
        id,
        contract_id,
        uploaded_by_hr_user_id,
        file_path,
        original_name,
        mime_type,
        file_size,
        created_at
     FROM university_contract_attachments
     WHERE contract_id IN (?)
     ORDER BY created_at ASC, id ASC`,
    [contractIds]
  );

  return rows.reduce((accumulator, row) => {
    const contractId = Number(row.contract_id);
    if (!accumulator[contractId]) {
      accumulator[contractId] = [];
    }
    accumulator[contractId].push(row);
    return accumulator;
  }, {});
}

async function hydrateContractsWithAttachments(contracts) {
  if (!Array.isArray(contracts) || contracts.length === 0) {
    return [];
  }

  const attachmentMap = await getContractAttachmentsByContractIds(
    contracts.map((contract) => Number(contract.id))
  );

  return contracts.map((contract) => ({
    ...contract,
    attachments: attachmentMap[Number(contract.id)] || [],
  }));
}

async function createUniversityProfile({
  name,
  contactEmail,
  contactPhone = null,
  studentEmailDomain,
  adminUserId,
}) {
  const [result] = await pool.query(
    `INSERT INTO university_profiles
      (name, contact_email, contact_phone, student_email_domain, admin_user_id, status)
     VALUES (?, ?, ?, ?, ?, 'active')`,
    [name, contactEmail, contactPhone, studentEmailDomain, adminUserId]
  );

  return getUniversityProfileById(result.insertId);
}

async function getUniversityProfileById(id) {
  const [rows] = await pool.query(
    `SELECT id, name, contact_email, contact_phone, student_email_domain, admin_user_id, status, created_at
     FROM university_profiles
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function getUniversityProfileByAdminUserId(adminUserId) {
  const [rows] = await pool.query(
    `SELECT id, name, contact_email, contact_phone, student_email_domain, admin_user_id, status, created_at
     FROM university_profiles
     WHERE admin_user_id = ?
     LIMIT 1`,
    [adminUserId]
  );
  return rows[0] || null;
}

async function getUniversityProfileByDomain(domain) {
  const [rows] = await pool.query(
    `SELECT id, name, contact_email, contact_phone, student_email_domain, admin_user_id, status, created_at
     FROM university_profiles
     WHERE LOWER(student_email_domain) = ?
     LIMIT 1`,
    [String(domain || "").trim().toLowerCase()]
  );
  return rows[0] || null;
}

async function getTraineesByUniversityId(universityId) {
  const [rows] = await pool.query(
    `SELECT
        u.id,
        u.full_name,
        u.email,
        u.phone_number,
        u.status,
        u.company_id,
        c.name AS company_name,
        EXISTS(
          SELECT 1
          FROM trainee_progress completion
          WHERE completion.trainee_id = u.id
            AND completion.trainer_evaluation IS NOT NULL
            AND TRIM(completion.trainer_evaluation) <> ''
        ) AS has_completed_training,
        (
          SELECT tp.training_hours
          FROM trainee_progress tp
          WHERE tp.trainee_id = u.id
          ORDER BY tp.updated_at DESC, tp.id DESC
          LIMIT 1
        ) AS weekly_training_hours,
        (
          SELECT tp.updated_at
          FROM trainee_progress tp
          WHERE tp.trainee_id = u.id
          ORDER BY tp.updated_at DESC, tp.id DESC
          LIMIT 1
        ) AS weekly_report_updated_at,
        (
          SELECT tp.trainer_evaluation
          FROM trainee_progress tp
          WHERE tp.trainee_id = u.id
          ORDER BY tp.updated_at DESC, tp.id DESC
          LIMIT 1
        ) AS final_evaluation
     FROM users u
     LEFT JOIN companies c ON c.id = u.company_id
     WHERE u.role = 'trainee' AND u.university_id = ?
     ORDER BY u.created_at DESC`,
    [universityId]
  );

  if (rows.length === 0) {
    return [];
  }

  const traineeIds = rows.map((item) => item.id);
  const [weeklyReportRows] = await pool.query(
    `SELECT trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at
     FROM university_weekly_reports
     WHERE university_id = ?
       AND trainee_id IN (${traineeIds.map(() => "?").join(",")})
     ORDER BY trainee_id ASC, week_number ASC`,
    [universityId, ...traineeIds]
  );

  return rows.map((trainee) => {
    const reports = weeklyReportRows.filter((item) => Number(item.trainee_id) === Number(trainee.id));
    const weeklyReports = buildWeeklyReports(reports);
    const latestFilledReport = [...weeklyReports].reverse().find((item) => String(item.summary || "").trim());

    return {
      ...trainee,
      weekly_reports: weeklyReports,
      latest_weekly_report: latestFilledReport?.summary || "",
      unseen_reports_count: weeklyReports.filter(
        (item) => String(item.summary || "").trim() && !item.viewed_by_university
      ).length,
    };
  });
}

async function getContractsByUniversityId(universityId) {
  const [rows] = await pool.query(
    `SELECT
        ucc.id,
        ucc.university_id,
        ucc.company_id,
        ucc.requested_by_university_user_id,
        ucc.reviewed_by_hr_user_id,
        ucc.status,
        ucc.training_plan,
        ucc.plan_change_comment,
        ucc.plan_change_requested_by_user_id,
        ucc.plan_change_requested_at,
        ucc.cancellation_reason,
        ucc.cancelled_by_user_id,
        ucc.cancelled_at,
        ucc.requested_at,
        ucc.reviewed_at,
        ucc.activated_at,
        ucc.created_at,
        ucc.updated_at,
        c.name AS company_name,
        c.email AS company_email,
        c.contact_phone AS company_phone,
        c.is_active AS company_is_active,
        hr.full_name AS reviewed_by_hr_name
     FROM university_company_contracts ucc
     INNER JOIN companies c ON c.id = ucc.company_id
     LEFT JOIN users hr ON hr.id = ucc.reviewed_by_hr_user_id
     WHERE ucc.university_id = ?
     ORDER BY ucc.updated_at DESC, ucc.created_at DESC`,
    [universityId]
  );
  return hydrateContractsWithAttachments(rows);
}

async function getContractById(contractId) {
  const [rows] = await pool.query(
    `SELECT
        ucc.id,
        ucc.university_id,
        ucc.company_id,
        ucc.requested_by_university_user_id,
        ucc.reviewed_by_hr_user_id,
        ucc.status,
        ucc.training_plan,
        ucc.plan_change_comment,
        ucc.plan_change_requested_by_user_id,
        ucc.plan_change_requested_at,
        ucc.cancellation_reason,
        ucc.cancelled_by_user_id,
        ucc.cancelled_at,
        ucc.requested_at,
        ucc.reviewed_at,
        ucc.activated_at,
        c.name AS company_name,
        up.name AS university_name
     FROM university_company_contracts ucc
     INNER JOIN companies c ON c.id = ucc.company_id
     INNER JOIN university_profiles up ON up.id = ucc.university_id
     WHERE ucc.id = ?
     LIMIT 1`,
    [contractId]
  );
  const contract = rows[0] || null;
  if (!contract) {
    return null;
  }

  const attachmentMap = await getContractAttachmentsByContractIds([Number(contract.id)]);
  return {
    ...contract,
    attachments: attachmentMap[Number(contract.id)] || [],
  };
}

async function createContractRequest({ universityId, companyId, requestedByUniversityUserId }) {
  const [existingRows] = await pool.query(
    `SELECT id, status
     FROM university_company_contracts
     WHERE university_id = ? AND company_id = ? AND status IN ('pending', 'active', 'change_requested')
     LIMIT 1`,
    [universityId, companyId]
  );

  if (existingRows[0]) {
    return null;
  }

  const [result] = await pool.query(
    `INSERT INTO university_company_contracts
      (university_id, company_id, requested_by_university_user_id, status)
     VALUES (?, ?, ?, 'pending')`,
    [universityId, companyId, requestedByUniversityUserId]
  );

  return getContractById(result.insertId);
}

async function getPendingContractsByCompanyId(companyId) {
  const [rows] = await pool.query(
    `SELECT
        ucc.id,
        ucc.university_id,
        ucc.company_id,
        ucc.status,
        ucc.training_plan,
        ucc.plan_change_comment,
        ucc.plan_change_requested_by_user_id,
        ucc.plan_change_requested_at,
        ucc.cancellation_reason,
        ucc.cancelled_by_user_id,
        ucc.cancelled_at,
        ucc.requested_at,
        up.name AS university_name,
        up.contact_email,
        up.contact_phone,
        up.student_email_domain,
        requester.full_name AS requested_by_name,
        requester.email AS requested_by_email
     FROM university_company_contracts ucc
     INNER JOIN university_profiles up ON up.id = ucc.university_id
     INNER JOIN users requester ON requester.id = ucc.requested_by_university_user_id
     WHERE ucc.company_id = ?
     ORDER BY ucc.updated_at DESC, ucc.requested_at DESC`,
    [companyId]
  );
  return hydrateContractsWithAttachments(rows);
}

async function reviewContractRequest({
  contractId,
  reviewedByHrUserId,
  decision,
  trainingPlan = null,
}) {
  await pool.query(
    `UPDATE university_company_contracts
     SET status = ?,
         training_plan = ?,
         plan_change_comment = NULL,
         plan_change_requested_by_user_id = NULL,
         plan_change_requested_at = NULL,
         reviewed_by_hr_user_id = ?,
         reviewed_at = NOW(),
         activated_at = CASE WHEN ? = 'active' THEN NOW() ELSE NULL END
     WHERE id = ?`,
    [decision, trainingPlan, reviewedByHrUserId, decision, contractId]
  );

  return getContractById(contractId);
}

async function requestContractPlanChange({
  contractId,
  requestedByUserId,
  comment,
}) {
  await pool.query(
    `UPDATE university_company_contracts
     SET status = 'change_requested',
         plan_change_comment = ?,
         plan_change_requested_by_user_id = ?,
         plan_change_requested_at = NOW(),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?
       AND status = 'active'`,
    [comment, requestedByUserId, contractId]
  );

  return getContractById(contractId);
}

async function cancelContract({
  contractId,
  cancelledByUserId,
  reason,
}) {
  await pool.query(
    `UPDATE university_company_contracts
     SET status = 'cancelled',
         cancellation_reason = ?,
         cancelled_by_user_id = ?,
         cancelled_at = NOW(),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?
       AND status IN ('pending', 'active', 'change_requested')`,
    [reason, cancelledByUserId, contractId]
  );

  return getContractById(contractId);
}

async function createContractAttachments({ contractId, uploadedByHrUserId, files }) {
  if (!Array.isArray(files) || files.length === 0) {
    return [];
  }

  const values = files.map((file) => [
    contractId,
    uploadedByHrUserId,
    file.path,
    file.originalName,
    file.mimeType || null,
    file.fileSize || 0,
  ]);

  await pool.query(
    `INSERT INTO university_contract_attachments
      (contract_id, uploaded_by_hr_user_id, file_path, original_name, mime_type, file_size)
     VALUES ?`,
    [values]
  );

  const attachmentMap = await getContractAttachmentsByContractIds([Number(contractId)]);
  return attachmentMap[Number(contractId)] || [];
}

async function getWeeklyReportsByTrainee({ universityId, traineeId }) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at, created_at, updated_at
     FROM university_weekly_reports
     WHERE university_id = ? AND trainee_id = ?
     ORDER BY week_number ASC`,
    [universityId, traineeId]
  );

  return buildWeeklyReports(rows);
}

async function updateWeeklyReportReview({
  universityId,
  traineeId,
  weekNumber,
  universityNote,
  viewedByUniversity,
}) {
  const [existingRows] = await pool.query(
    `SELECT id, summary, university_note, viewed_by_university, viewed_at
     FROM university_weekly_reports
     WHERE university_id = ? AND trainee_id = ? AND week_number = ?
     LIMIT 1`,
    [universityId, traineeId, weekNumber]
  );

  const existing = existingRows[0] || null;
  const nextNote = universityNote !== undefined ? universityNote : existing?.university_note || null;
  const nextViewed =
    typeof viewedByUniversity === "boolean"
      ? viewedByUniversity
      : Boolean(existing?.viewed_by_university);
  const nextViewedAt = nextViewed ? new Date() : null;

  if (existing) {
    await pool.query(
      `UPDATE university_weekly_reports
       SET university_note = ?,
           viewed_by_university = ?,
           viewed_at = ?
       WHERE id = ?`,
      [nextNote, nextViewed ? 1 : 0, nextViewedAt, existing.id]
    );
  } else {
    await pool.query(
      `INSERT INTO university_weekly_reports
        (university_id, trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at)
       VALUES (?, ?, ?, '', ?, ?, ?)`,
      [universityId, traineeId, weekNumber, nextNote, nextViewed ? 1 : 0, nextViewedAt]
    );
  }

  const reports = await getWeeklyReportsByTrainee({ universityId, traineeId });
  return reports.find((item) => Number(item.week_number) === Number(weekNumber)) || null;
}

module.exports = {
  createUniversityProfile,
  getUniversityProfileById,
  getUniversityProfileByAdminUserId,
  getUniversityProfileByDomain,
  getTraineesByUniversityId,
  getContractsByUniversityId,
  getContractById,
  createContractRequest,
  getPendingContractsByCompanyId,
  reviewContractRequest,
  requestContractPlanChange,
  cancelContract,
  createContractAttachments,
  getWeeklyReportsByTrainee,
  updateWeeklyReportReview,
};
