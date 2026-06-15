const pool = require("../config/db");

async function getOrCreateLiveCode(interviewId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.interview_id, c.language, c.content, c.stdin_text, c.last_run_stdout, c.last_run_stderr,
            c.last_run_compile_output, c.last_run_status, c.last_run_at,
            c.updated_by_user_id, c.created_at, c.updated_at,
            u.full_name AS updated_by_name
     FROM interview_live_code c
     LEFT JOIN users u ON u.id = c.updated_by_user_id
     WHERE c.interview_id = ?
     LIMIT 1`,
    [interviewId]
  );

  if (rows[0]) {
    return rows[0];
  }

  await pool.query(
    `INSERT INTO interview_live_code (interview_id, language, content)
     VALUES (?, 'java', '')`,
    [interviewId]
  );

  const [freshRows] = await pool.query(
    `SELECT c.id, c.interview_id, c.language, c.content, c.stdin_text, c.last_run_stdout, c.last_run_stderr,
            c.last_run_compile_output, c.last_run_status, c.last_run_at,
            c.updated_by_user_id, c.created_at, c.updated_at,
            u.full_name AS updated_by_name
     FROM interview_live_code c
     LEFT JOIN users u ON u.id = c.updated_by_user_id
     WHERE c.interview_id = ?
     LIMIT 1`,
    [interviewId]
  );

  return freshRows[0];
}

async function updateLiveCode({ interviewId, language, content, updatedByUserId }) {
  await pool.query(
    `INSERT INTO interview_live_code (interview_id, language, content, updated_by_user_id)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       language = VALUES(language),
       content = VALUES(content),
       updated_by_user_id = VALUES(updated_by_user_id),
       updated_at = CURRENT_TIMESTAMP`,
    [interviewId, language, content, updatedByUserId]
  );

  return getOrCreateLiveCode(interviewId);
}

async function updateLiveCodeStdin({ interviewId, stdinText, updatedByUserId }) {
  await pool.query(
    `UPDATE interview_live_code
     SET stdin_text = ?, updated_by_user_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE interview_id = ?`,
    [stdinText, updatedByUserId, interviewId]
  );

  return getOrCreateLiveCode(interviewId);
}

async function saveExecutionResult({
  interviewId,
  stdout,
  stderr,
  compileOutput,
  status,
  updatedByUserId,
}) {
  await pool.query(
    `UPDATE interview_live_code
     SET last_run_stdout = ?,
         last_run_stderr = ?,
         last_run_compile_output = ?,
         last_run_status = ?,
         last_run_at = NOW(),
         updated_by_user_id = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE interview_id = ?`,
    [stdout || "", stderr || "", compileOutput || "", status || null, updatedByUserId, interviewId]
  );

  return getOrCreateLiveCode(interviewId);
}

module.exports = {
  getOrCreateLiveCode,
  updateLiveCode,
  updateLiveCodeStdin,
  saveExecutionResult,
};
