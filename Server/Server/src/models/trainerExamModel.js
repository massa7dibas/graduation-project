const pool = require("../config/db");

function parseJson(value, fallback) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch (_error) {
    return fallback;
  }
}

function mapExam(row) {
  if (!row) return null;
  return {
    ...row,
    topics: parseJson(row.topics_json, []),
    allow_back_navigation: Boolean(row.allow_back_navigation),
  };
}

async function getCompanyExams(companyId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.exam_type, e.scheduled_at, e.duration_minutes, e.pass_score,
            e.overview_text, e.topics_json, e.allow_back_navigation, e.company_id,
            c.name AS company_name, u.full_name AS trainer_name
     FROM exams e
     INNER JOIN companies c ON c.id = e.company_id
     INNER JOIN users u ON u.id = e.created_by_trainer_id
     WHERE e.company_id = ?
     ORDER BY e.scheduled_at DESC`,
    [companyId]
  );
  return rows.map(mapExam);
}

async function createCompanyExam({
  title,
  examType,
  scheduledAt,
  durationMinutes,
  companyId,
  trainerId,
  overviewText = null,
  topics = [],
  allowBackNavigation = true,
}) {
  const [existing] = await pool.query("SELECT id FROM exams WHERE company_id = ? LIMIT 1", [companyId]);
  if (existing[0]) {
    const error = new Error("This company already has an exam");
    error.code = "COMPANY_EXAM_EXISTS";
    throw error;
  }

  const [result] = await pool.query(
    `INSERT INTO exams
     (title, exam_type, scheduled_at, duration_minutes, overview_text, topics_json, allow_back_navigation, company_id, created_by_trainer_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      title,
      examType,
      scheduledAt,
      durationMinutes,
      overviewText,
      JSON.stringify(topics || []),
      allowBackNavigation ? 1 : 0,
      companyId,
      trainerId,
    ]
  );

  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.exam_type, e.scheduled_at, e.duration_minutes, e.pass_score,
            e.overview_text, e.topics_json, e.allow_back_navigation, e.company_id,
            c.name AS company_name, u.full_name AS trainer_name
     FROM exams e
     INNER JOIN companies c ON c.id = e.company_id
     INNER JOIN users u ON u.id = e.created_by_trainer_id
     WHERE e.id = ?`,
    [result.insertId]
  );
  return mapExam(rows[0]);
}

async function updateCompanyExam({
  examId,
  title,
  examType,
  scheduledAt,
  durationMinutes,
  overviewText = null,
  topics = [],
  allowBackNavigation = true,
}) {
  await pool.query(
    `UPDATE exams
     SET title = ?, exam_type = ?, scheduled_at = ?, duration_minutes = ?, overview_text = ?, topics_json = ?,
         allow_back_navigation = ?
     WHERE id = ?`,
    [
      title,
      examType,
      scheduledAt,
      durationMinutes,
      overviewText,
      JSON.stringify(topics || []),
      allowBackNavigation ? 1 : 0,
      examId,
    ]
  );

  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.exam_type, e.scheduled_at, e.duration_minutes, e.pass_score,
            e.overview_text, e.topics_json, e.allow_back_navigation, e.company_id,
            c.name AS company_name, u.full_name AS trainer_name
     FROM exams e
     INNER JOIN companies c ON c.id = e.company_id
     INNER JOIN users u ON u.id = e.created_by_trainer_id
     WHERE e.id = ?`,
    [examId]
  );
  return mapExam(rows[0] || null);
}

async function getExamById(examId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.exam_type, e.scheduled_at, e.duration_minutes, e.pass_score,
            e.overview_text, e.topics_json, e.allow_back_navigation, e.company_id,
            c.name AS company_name
     FROM exams e
     LEFT JOIN companies c ON c.id = e.company_id
     WHERE e.id = ?
     LIMIT 1`,
    [examId]
  );
  return mapExam(rows[0] || null);
}

async function getExamQuestions(examId) {
  const [rows] = await pool.query(
    `SELECT q.id, q.exam_id, q.question_type, q.question_text, q.points, q.options_json, q.correct_answer_text,
            q.explanation, q.visible_test_cases_json, q.hidden_test_cases_json, q.created_at, q.updated_at,
            q.created_by_trainer_id,
            u.full_name AS created_by_trainer_name
     FROM exam_questions q
     INNER JOIN users u ON u.id = q.created_by_trainer_id
     WHERE exam_id = ?
     ORDER BY q.id ASC`,
    [examId]
  );
  return rows;
}

async function createExamQuestion({
  examId,
  questionType,
  questionText,
  points,
  optionsJson,
  correctAnswerText,
  explanation,
  visibleTestCasesJson,
  hiddenTestCasesJson,
  trainerId,
}) {
  const [result] = await pool.query(
    `INSERT INTO exam_questions
     (exam_id, question_type, question_text, points, options_json, correct_answer_text, explanation, visible_test_cases_json, hidden_test_cases_json, created_by_trainer_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      examId,
      questionType,
      questionText,
      points,
      optionsJson,
      correctAnswerText || null,
      explanation || null,
      visibleTestCasesJson,
      hiddenTestCasesJson,
      trainerId,
    ]
  );

  const [rows] = await pool.query(
    `SELECT q.id, q.exam_id, q.question_type, q.question_text, q.points, q.options_json, q.correct_answer_text,
            q.explanation, q.visible_test_cases_json, q.hidden_test_cases_json, q.created_at, q.updated_at,
            q.created_by_trainer_id,
            u.full_name AS created_by_trainer_name
     FROM exam_questions q
     INNER JOIN users u ON u.id = q.created_by_trainer_id
     WHERE q.id = ?`,
    [result.insertId]
  );
  return rows[0];
}

async function updateExamQuestion({
  questionId,
  questionType,
  questionText,
  points,
  optionsJson,
  correctAnswerText,
  explanation,
  visibleTestCasesJson,
  hiddenTestCasesJson,
}) {
  await pool.query(
    `UPDATE exam_questions
     SET question_type = ?, question_text = ?, points = ?, options_json = ?, correct_answer_text = ?, explanation = ?,
         visible_test_cases_json = ?, hidden_test_cases_json = ?
     WHERE id = ?`,
    [
      questionType,
      questionText,
      points,
      optionsJson,
      correctAnswerText || null,
      explanation || null,
      visibleTestCasesJson,
      hiddenTestCasesJson,
      questionId,
    ]
  );

  const [rows] = await pool.query(
    `SELECT q.id, q.exam_id, q.question_type, q.question_text, q.points, q.options_json, q.correct_answer_text,
            q.explanation, q.visible_test_cases_json, q.hidden_test_cases_json, q.created_at, q.updated_at,
            q.created_by_trainer_id,
            u.full_name AS created_by_trainer_name
     FROM exam_questions q
     INNER JOIN users u ON u.id = q.created_by_trainer_id
     WHERE q.id = ?`,
    [questionId]
  );
  return rows[0] || null;
}

async function getQuestionById(questionId) {
  const [rows] = await pool.query("SELECT id, exam_id FROM exam_questions WHERE id = ? LIMIT 1", [questionId]);
  return rows[0] || null;
}

async function deleteExamQuestion(questionId) {
  const [result] = await pool.query("DELETE FROM exam_questions WHERE id = ?", [questionId]);
  return result.affectedRows > 0;
}

module.exports = {
  getCompanyExams,
  createCompanyExam,
  updateCompanyExam,
  getExamById,
  getExamQuestions,
  createExamQuestion,
  updateExamQuestion,
  getQuestionById,
  deleteExamQuestion,
};
