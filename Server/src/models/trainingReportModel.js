const pool = require("../config/db");

function getIsoWeekParts(date = new Date()) {
  const working = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const weekYear = working.getUTCFullYear();
  const weekStart = new Date(working);
  weekStart.setUTCDate(working.getUTCDate() - working.getUTCDay());

  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const firstWeekStart = new Date(yearStart);
  firstWeekStart.setUTCDate(yearStart.getUTCDate() - yearStart.getUTCDay());

  const diffDays = Math.floor((weekStart - firstWeekStart) / 86400000);
  const weekNumber = Math.floor(diffDays / 7) + 1;
  return {
    weekYear,
    weekNumber,
  };
}

function normalizeWeeklyReportRow(row) {
  if (!row) return row;
  const sourceDate = row.submitted_at || row.created_at;
  if (!sourceDate) return row;
  const normalized = getIsoWeekParts(new Date(sourceDate));
  return {
    ...row,
    week_year: normalized.weekYear,
    week_number: normalized.weekNumber,
  };
}

async function normalizeWeeklyReportsForTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, week_year, week_number, submitted_at, created_at
     FROM training_weekly_reports
     WHERE trainee_id = ?
     ORDER BY submitted_at ASC, created_at ASC, id ASC`,
    [traineeId]
  );

  for (const row of rows) {
    const sourceDate = row.submitted_at || row.created_at;
    if (!sourceDate) continue;
    const normalized = getIsoWeekParts(new Date(sourceDate));
    if (
      Number(row.week_year) === Number(normalized.weekYear) &&
      Number(row.week_number) === Number(normalized.weekNumber)
    ) {
      continue;
    }

    await pool.query(
      `UPDATE training_weekly_reports
       SET week_year = ?, week_number = ?
       WHERE id = ?`,
      [normalized.weekYear, normalized.weekNumber, row.id]
    );
  }
}

async function getWeeklyReportsForTrainee(traineeId) {
  await normalizeWeeklyReportsForTrainee(traineeId);
  const [rows] = await pool.query(
    `SELECT r.id, r.trainee_id, r.trainer_id, r.company_id, r.week_year, r.week_number,
            r.summary, r.status, r.trainer_comment, r.submitted_at, r.reviewed_at, r.created_at, r.updated_at,
            trainer.full_name AS trainer_name
     FROM training_weekly_reports r
     INNER JOIN users trainer ON trainer.id = r.trainer_id
     WHERE r.trainee_id = ?
     ORDER BY r.submitted_at DESC, r.created_at DESC, r.id DESC`,
    [traineeId]
  );
  return rows.map(normalizeWeeklyReportRow);
}

async function getWeeklyReportByWeek({ traineeId, weekYear, weekNumber }) {
  await normalizeWeeklyReportsForTrainee(traineeId);
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, company_id, week_year, week_number, summary,
            status, trainer_comment, submitted_at, reviewed_at, created_at, updated_at
     FROM training_weekly_reports
     WHERE trainee_id = ?
     ORDER BY submitted_at DESC, created_at DESC, id DESC`,
    [traineeId]
  );
  return (
    rows
      .map(normalizeWeeklyReportRow)
      .find(
        (row) =>
          Number(row.week_year) === Number(weekYear) &&
          Number(row.week_number) === Number(weekNumber)
      ) || null
  );
}

async function getWeeklyReportById(reportId) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, company_id, week_year, week_number, summary,
            status, trainer_comment, submitted_at, reviewed_at, created_at, updated_at
     FROM training_weekly_reports
     WHERE id = ?
     LIMIT 1`,
    [reportId]
  );
  return rows[0] || null;
}

async function upsertWeeklyReport({
  traineeId,
  trainerId,
  companyId,
  weekYear,
  weekNumber,
  summary,
}) {
  await normalizeWeeklyReportsForTrainee(traineeId);
  const existing = await getWeeklyReportByWeek({ traineeId, weekYear, weekNumber });
  if (existing?.id) {
    await pool.query(
      `UPDATE training_weekly_reports
       SET trainer_id = ?,
           company_id = ?,
           week_year = ?,
           week_number = ?,
           summary = ?,
           status = 'submitted',
           trainer_comment = NULL,
           submitted_at = NOW(),
           reviewed_at = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [trainerId, companyId, weekYear, weekNumber, summary, existing.id]
    );
  } else {
    await pool.query(
      `INSERT INTO training_weekly_reports
        (trainee_id, trainer_id, company_id, week_year, week_number, summary, status, trainer_comment, submitted_at, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'submitted', NULL, NOW(), NULL)`,
      [traineeId, trainerId, companyId, weekYear, weekNumber, summary]
    );
  }
  return getWeeklyReportByWeek({ traineeId, weekYear, weekNumber });
}

async function reviewWeeklyReport({
  reportId,
  trainerId,
  status,
  trainerComment = null,
}) {
  await pool.query(
    `UPDATE training_weekly_reports
     SET trainer_id = ?,
         status = ?,
         trainer_comment = ?,
         reviewed_at = NOW()
     WHERE id = ?`,
    [trainerId, status, trainerComment, reportId]
  );

  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, company_id, week_year, week_number, summary,
            status, trainer_comment, submitted_at, reviewed_at, created_at, updated_at
     FROM training_weekly_reports
     WHERE id = ?
     LIMIT 1`,
    [reportId]
  );
  return rows[0] || null;
}

async function getFinalReportQuestionsByCompany(companyId) {
  const [rows] = await pool.query(
    `SELECT id, company_id, sort_order, question_text, is_active
     FROM company_final_report_questions
     WHERE company_id = ? AND is_active = 1
     ORDER BY sort_order ASC, id ASC`,
    [companyId]
  );
  return rows;
}

async function replaceFinalReportQuestions({ companyId, questions }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      "DELETE FROM company_final_report_questions WHERE company_id = ?",
      [companyId]
    );

    for (let index = 0; index < questions.length; index += 1) {
      await connection.query(
        `INSERT INTO company_final_report_questions
          (company_id, sort_order, question_text, is_active)
         VALUES (?, ?, ?, 1)`,
        [companyId, index + 1, questions[index]]
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return getFinalReportQuestionsByCompany(companyId);
}

async function getFinalReportByTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT r.id, r.trainee_id, r.trainer_id, r.company_id, r.status, r.submitted_at,
            r.reviewed_at, r.created_at, r.updated_at,
            trainee.full_name AS trainee_name,
            trainee.email AS trainee_email,
            trainee.university_id,
            trainer.full_name AS trainer_name,
            company.name AS company_name
     FROM trainee_final_reports r
     INNER JOIN users trainee ON trainee.id = r.trainee_id
     INNER JOIN users trainer ON trainer.id = r.trainer_id
     INNER JOIN companies company ON company.id = r.company_id
     WHERE r.trainee_id = ?
     LIMIT 1`,
    [traineeId]
  );
  const report = rows[0] || null;
  if (!report) return null;
  const [answers] = await pool.query(
    `SELECT a.id, a.question_id, a.answer_text, q.question_text, q.sort_order
     FROM trainee_final_report_answers a
     INNER JOIN company_final_report_questions q ON q.id = a.question_id
     WHERE a.final_report_id = ?
     ORDER BY q.sort_order ASC, q.id ASC`,
    [report.id]
  );
  return { ...report, answers };
}

async function submitFinalReport({
  traineeId,
  trainerId,
  companyId,
  answers,
}) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    await connection.query(
      `INSERT INTO trainee_final_reports
        (trainee_id, trainer_id, company_id, status, submitted_at, reviewed_at)
       VALUES (?, ?, ?, 'submitted', NOW(), NULL)
       ON DUPLICATE KEY UPDATE
         trainer_id = VALUES(trainer_id),
         status = 'submitted',
         submitted_at = NOW(),
         reviewed_at = NULL,
         updated_at = CURRENT_TIMESTAMP`,
      [traineeId, trainerId, companyId]
    );

    const [reportRows] = await connection.query(
      `SELECT id
       FROM trainee_final_reports
       WHERE trainee_id = ? AND company_id = ?
       LIMIT 1`,
      [traineeId, companyId]
    );
    const reportId = reportRows[0]?.id;
    await connection.query(
      "DELETE FROM trainee_final_report_answers WHERE final_report_id = ?",
      [reportId]
    );
    for (const answer of answers) {
      await connection.query(
        `INSERT INTO trainee_final_report_answers
          (final_report_id, question_id, answer_text)
         VALUES (?, ?, ?)`,
        [reportId, answer.questionId, answer.answerText]
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return getFinalReportByTrainee(traineeId);
}

async function markFinalReportViewed({ traineeId }) {
  await pool.query(
    `UPDATE trainee_final_reports
     SET status = 'viewed',
         reviewed_at = NOW()
     WHERE trainee_id = ?`,
    [traineeId]
  );
  return getFinalReportByTrainee(traineeId);
}

async function getCompanyFinalReports(companyId) {
  const [rows] = await pool.query(
    `SELECT r.id, r.trainee_id, r.trainer_id, r.company_id, r.status, r.submitted_at, r.reviewed_at,
            trainee.full_name AS trainee_name,
            trainee.email AS trainee_email,
            trainee.university_id,
            trainer.full_name AS trainer_name
     FROM trainee_final_reports r
     INNER JOIN users trainee ON trainee.id = r.trainee_id
     INNER JOIN users trainer ON trainer.id = r.trainer_id
     WHERE r.company_id = ?
     ORDER BY r.submitted_at DESC, r.id DESC`,
    [companyId]
  );
  if (!rows.length) return [];

  const reportIds = rows.map((item) => Number(item.id)).filter(Boolean);
  const placeholders = reportIds.map(() => "?").join(", ");
  const [answers] = await pool.query(
    `SELECT a.final_report_id, a.id, a.question_id, a.answer_text, q.question_text, q.sort_order
     FROM trainee_final_report_answers a
     INNER JOIN company_final_report_questions q ON q.id = a.question_id
     WHERE a.final_report_id IN (${placeholders})
     ORDER BY q.sort_order ASC, q.id ASC`,
    reportIds
  );

  const answersByReportId = new Map();
  for (const answer of answers) {
    const reportId = Number(answer.final_report_id);
    if (!answersByReportId.has(reportId)) {
      answersByReportId.set(reportId, []);
    }
    answersByReportId.get(reportId).push(answer);
  }

  return rows.map((item) => ({
    ...item,
    answers: answersByReportId.get(Number(item.id)) || [],
  }));
}

module.exports = {
  getIsoWeekParts,
  getWeeklyReportsForTrainee,
  getWeeklyReportByWeek,
  getWeeklyReportById,
  upsertWeeklyReport,
  reviewWeeklyReport,
  getFinalReportQuestionsByCompany,
  replaceFinalReportQuestions,
  getFinalReportByTrainee,
  submitFinalReport,
  markFinalReportViewed,
  getCompanyFinalReports,
};
