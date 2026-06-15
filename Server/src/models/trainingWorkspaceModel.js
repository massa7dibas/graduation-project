const fs = require("fs/promises");
const path = require("path");
const pool = require("../config/db");

const projectsRoot = path.join(process.cwd(), "projects");

async function getTrainerAssignment({ trainerId, traineeId }) {
  const [rows] = await pool.query(
    `SELECT a.id, a.trainee_id, a.trainer_id, a.track, a.assigned_at,
            trainee.full_name AS trainee_name,
            trainee.email AS trainee_email,
            trainee.desktop_last_seen_at AS trainee_desktop_last_seen_at,
            trainee.desktop_presence_active AS trainee_desktop_presence_active,
            trainer.full_name AS trainer_name,
            trainer.desktop_last_seen_at AS trainer_desktop_last_seen_at,
            trainer.desktop_presence_active AS trainer_desktop_presence_active
     FROM trainer_assignments a
     INNER JOIN users trainee ON trainee.id = a.trainee_id
     INNER JOIN users trainer ON trainer.id = a.trainer_id
     WHERE a.trainer_id = ? AND a.trainee_id = ?
     LIMIT 1`,
    [trainerId, traineeId]
  );

  return rows[0] || null;
}

async function getTraineeAssignment(traineeId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.trainee_id, a.trainer_id, a.track, a.assigned_at,
            trainee.full_name AS trainee_name,
            trainee.email AS trainee_email,
            trainer.full_name AS trainer_name,
            trainer.email AS trainer_email,
            trainee.desktop_last_seen_at AS trainee_desktop_last_seen_at,
            trainee.desktop_presence_active AS trainee_desktop_presence_active,
            trainer.desktop_last_seen_at AS trainer_desktop_last_seen_at,
            trainer.desktop_presence_active AS trainer_desktop_presence_active
     FROM trainer_assignments a
     INNER JOIN users trainee ON trainee.id = a.trainee_id
     INNER JOIN users trainer ON trainer.id = a.trainer_id
     WHERE a.trainee_id = ?
     LIMIT 1`,
    [traineeId]
  );

  return rows[0] || null;
}

async function getTrainerTrainees(trainerId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.trainee_id, a.track, a.assigned_at,
            trainee.full_name AS trainee_name,
            trainee.email AS trainee_email,
            trainee.desktop_last_seen_at AS trainee_desktop_last_seen_at,
            trainee.desktop_presence_active AS trainee_desktop_presence_active
     FROM trainer_assignments a
     INNER JOIN users trainee ON trainee.id = a.trainee_id
     WHERE a.trainer_id = ?
     ORDER BY trainee.full_name ASC`,
    [trainerId]
  );

  return rows;
}

function normalizePresenceIdleSeconds(idleMilliseconds) {
  const parsed = Number(idleMilliseconds);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.min(Math.round(parsed / 1000), 24 * 60 * 60);
}

async function touchDesktopPresence(userId, { idleMilliseconds = 0 } = {}) {
  const idleSeconds = normalizePresenceIdleSeconds(idleMilliseconds);
  await pool.query(
    `UPDATE users
     SET desktop_last_seen_at = DATE_SUB(NOW(), INTERVAL ? SECOND),
         desktop_presence_active = 1
     WHERE id = ?`,
    [idleSeconds, userId]
  );

  const [rows] = await pool.query(
    "SELECT id, full_name, email, role, desktop_last_seen_at, desktop_presence_active FROM users WHERE id = ? LIMIT 1",
    [userId]
  );

  return rows[0] || null;
}

async function clearDesktopPresence(userId) {
  await pool.query(
    "UPDATE users SET desktop_presence_active = 0 WHERE id = ?",
    [userId]
  );

  const [rows] = await pool.query(
    "SELECT id, full_name, email, role, desktop_last_seen_at, desktop_presence_active FROM users WHERE id = ? LIMIT 1",
    [userId]
  );

  return rows[0] || null;
}

async function getTraineePresence(traineeId) {
  const [rows] = await pool.query(
    `SELECT id, full_name, email, role, desktop_last_seen_at, desktop_presence_active
     FROM users
     WHERE id = ? AND role = 'trainee'
     LIMIT 1`,
    [traineeId]
  );

  return rows[0] || null;
}

async function getPresenceAudienceUserIds(userId) {
  const [rows] = await pool.query(
    `SELECT trainer_id AS user_id
     FROM trainer_assignments
     WHERE trainee_id = ?
     UNION
     SELECT trainee_id AS user_id
     FROM trainer_assignments
     WHERE trainer_id = ?`,
    [userId, userId]
  );

  return rows.map((row) => Number(row.user_id)).filter(Boolean);
}

function normalizeProjectStorageName(projectId) {
  return `project_${Number(projectId)}`;
}

function normalizeProjectRelativePath(value) {
  const normalized = String(value || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .trim();
  const parts = normalized.split("/").filter(Boolean);
  if (!parts.length) return null;
  if (parts.some((part) => part === "." || part === ".." || part.includes(":"))) {
    return null;
  }
  return parts.join("/");
}

async function ensureProjectsRoot() {
  await fs.mkdir(projectsRoot, { recursive: true });
}

function resolveProjectRoot(storageKey) {
  return path.join(projectsRoot, storageKey);
}

function resolveProjectFilePath(storageKey, relativePath) {
  const safeRelativePath = normalizeProjectRelativePath(relativePath);
  if (!safeRelativePath) {
    throw new Error("Invalid project file path");
  }

  const root = path.resolve(resolveProjectRoot(storageKey));
  const target = path.resolve(root, ...safeRelativePath.split("/"));
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error("Invalid project file path");
  }
  return { target, relativePath: safeRelativePath };
}

async function writeProjectFileToDisk({ storageKey, relativePath, content, encoding }) {
  await ensureProjectsRoot();
  const resolved = resolveProjectFilePath(storageKey, relativePath);
  await fs.mkdir(path.dirname(resolved.target), { recursive: true });
  if (encoding === "base64") {
    await fs.writeFile(resolved.target, Buffer.from(String(content || ""), "base64"));
  } else {
    await fs.writeFile(resolved.target, String(content || ""), "utf8");
  }
  return resolved.relativePath;
}

async function readProjectFileFromDisk({ storageKey, relativePath, encoding }) {
  const resolved = resolveProjectFilePath(storageKey, relativePath);
  const buffer = await fs.readFile(resolved.target);
  return encoding === "base64" ? buffer.toString("base64") : buffer.toString("utf8");
}

async function replaceProjectFilesOnDisk({ projectId, storageKey, files, updatedByUserId, connection }) {
  await ensureProjectsRoot();
  const root = resolveProjectRoot(storageKey);
  await fs.rm(root, { recursive: true, force: true });
  await fs.mkdir(root, { recursive: true });

  await connection.query("DELETE FROM training_code_project_files WHERE project_id = ?", [projectId]);

  const metadata = [];
  for (const file of Array.isArray(files) ? files : []) {
    const relativePath = await writeProjectFileToDisk({
      storageKey,
      relativePath: file.relativePath,
      content: file.content,
      encoding: file.encoding || "utf8",
    });
    metadata.push([
      projectId,
      relativePath,
      file.encoding || "utf8",
      file.language || null,
      Number(file.fileSize || 0),
      updatedByUserId,
    ]);
  }

  if (metadata.length > 0) {
    await connection.query(
      `INSERT INTO training_code_project_files
        (project_id, relative_path, encoding, language, file_size, updated_by_user_id)
       VALUES ?`,
      [metadata]
    );
  }
}

async function getTasksForTrainer(trainerId, traineeId = null) {
  const params = [trainerId];
  let traineeFilter = "";
  if (traineeId) {
    traineeFilter = " AND task.trainee_id = ? ";
    params.push(traineeId);
  }

  const [rows] = await pool.query(
    `SELECT task.id, task.trainee_id, task.trainer_id, task.title, task.description,
            task.task_kind, task.priority, task.estimated_minutes, task.resource_link,
            task.due_at, task.status, task.completed_at, task.created_at, task.updated_at,
            trainee.full_name AS trainee_name
     FROM training_tasks task
     INNER JOIN users trainee ON trainee.id = task.trainee_id
     WHERE task.trainer_id = ? ${traineeFilter}
     ORDER BY task.due_at ASC, task.id DESC`,
    params
  );

  return rows;
}

async function getTasksForTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT task.id, task.trainee_id, task.trainer_id, task.title, task.description,
            task.task_kind, task.priority, task.estimated_minutes, task.resource_link,
            task.due_at, task.started_at, task.status, task.completed_at, task.created_at, task.updated_at,
            trainer.full_name AS trainer_name
     FROM training_tasks task
     INNER JOIN users trainer ON trainer.id = task.trainer_id
     WHERE task.trainee_id = ?
     ORDER BY task.due_at ASC, task.id DESC`,
    [traineeId]
  );

  return rows;
}

async function createTask({
  traineeId,
  trainerId,
  title,
  description,
  taskKind,
  priority,
  estimatedMinutes,
  resourceLink,
  dueAt,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_tasks
      (trainee_id, trainer_id, title, description, task_kind, priority, estimated_minutes, resource_link, due_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      traineeId,
      trainerId,
      title,
      description || null,
      taskKind || "general",
      priority || "medium",
      Math.max(Number(estimatedMinutes || 0), 0),
      resourceLink || null,
      dueAt,
    ]
  );

  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, title, description, task_kind, priority, estimated_minutes, resource_link,
            due_at, started_at, status, completed_at, created_at, updated_at
     FROM training_tasks
     WHERE id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function getTaskById(taskId) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, title, description, task_kind, priority, estimated_minutes, resource_link,
            due_at, started_at, status, completed_at, created_at, updated_at
     FROM training_tasks
     WHERE id = ?
     LIMIT 1`,
    [taskId]
  );

  return rows[0] || null;
}

async function getTaskSubmissions(taskId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.task_id, s.submitted_by_user_id, s.submission_note, s.submission_link, s.status,
            s.trainer_feedback, s.reviewed_by_user_id, s.reviewed_at, s.created_at, s.updated_at,
            submitter.full_name AS submitted_by_name,
            reviewer.full_name AS reviewed_by_name
     FROM training_task_submissions s
     INNER JOIN users submitter ON submitter.id = s.submitted_by_user_id
     LEFT JOIN users reviewer ON reviewer.id = s.reviewed_by_user_id
     WHERE s.task_id = ?
     ORDER BY s.created_at DESC, s.id DESC`,
    [taskId]
  );

  return rows;
}

async function getSubmissionAttachmentsByTask(taskId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.submission_id, a.uploaded_by_user_id, a.file_path, a.original_name, a.mime_type, a.file_size,
            a.attachment_kind, a.created_at, a.updated_at,
            u.full_name AS uploaded_by_name
     FROM training_task_submission_attachments a
     INNER JOIN training_task_submissions s ON s.id = a.submission_id
     INNER JOIN users u ON u.id = a.uploaded_by_user_id
     WHERE s.task_id = ?
     ORDER BY a.created_at ASC, a.id ASC`,
    [taskId]
  );

  return rows;
}

async function getTaskComments(taskId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.task_id, c.author_user_id, c.body, c.created_at, c.updated_at,
            u.full_name AS author_name, u.role AS author_role
     FROM training_task_comments c
     INNER JOIN users u ON u.id = c.author_user_id
     WHERE c.task_id = ?
     ORDER BY c.created_at ASC, c.id ASC`,
    [taskId]
  );

  return rows;
}

async function createTaskComment({ taskId, authorUserId, body }) {
  const [result] = await pool.query(
    `INSERT INTO training_task_comments (task_id, author_user_id, body)
     VALUES (?, ?, ?)`,
    [taskId, authorUserId, body]
  );

  const [rows] = await pool.query(
    `SELECT c.id, c.task_id, c.author_user_id, c.body, c.created_at, c.updated_at,
            u.full_name AS author_name, u.role AS author_role
     FROM training_task_comments c
     INNER JOIN users u ON u.id = c.author_user_id
     WHERE c.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function getTaskAttachments(taskId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.task_id, a.uploaded_by_user_id, a.file_path, a.original_name, a.mime_type, a.file_size,
            a.attachment_kind, a.created_at, a.updated_at,
            u.full_name AS uploaded_by_name
     FROM training_task_attachments a
     INNER JOIN users u ON u.id = a.uploaded_by_user_id
     WHERE a.task_id = ?
     ORDER BY a.created_at DESC, a.id DESC`,
    [taskId]
  );

  return rows;
}

async function createTaskAttachments({ taskId, uploadedByUserId, attachments }) {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return [];
  }

  await pool.query(
    `INSERT INTO training_task_attachments
      (task_id, uploaded_by_user_id, file_path, original_name, mime_type, file_size, attachment_kind)
     VALUES ?`,
    [
      attachments.map((item) => [
        taskId,
        uploadedByUserId,
        item.filePath,
        item.originalName,
        item.mimeType || null,
        Number(item.fileSize || 0),
        item.attachmentKind || "other",
      ]),
    ]
  );

  return getTaskAttachments(taskId);
}

async function updateTaskStatus({ taskId, status }) {
  await pool.query(
    `UPDATE training_tasks
     SET status = ?,
         started_at = CASE
           WHEN ? = 'in_progress' THEN COALESCE(started_at, NOW())
           ELSE started_at
         END,
         completed_at = CASE WHEN ? = 'done' THEN NOW() ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [status, status, status, taskId]
  );

  return getTaskById(taskId);
}

async function updateTaskDeadline({ taskId, dueAt }) {
  await pool.query(
    `UPDATE training_tasks
     SET due_at = ?
     WHERE id = ?`,
    [dueAt, taskId]
  );
  return getTaskById(taskId);
}

async function deleteTask(taskId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      "UPDATE training_code_review_comments SET task_id = NULL WHERE task_id = ?",
      [taskId]
    );
    await connection.query(
      "UPDATE training_code_review_decisions SET task_id = NULL WHERE task_id = ?",
      [taskId]
    );
    await connection.query(
      "UPDATE training_workspace_notes SET task_id = NULL WHERE task_id = ?",
      [taskId]
    );
    await connection.query("DELETE FROM training_task_attachments WHERE task_id = ?", [taskId]);
    await connection.query("DELETE FROM training_task_comments WHERE task_id = ?", [taskId]);
    await connection.query(
      `DELETE sa
       FROM training_task_submission_attachments sa
       INNER JOIN training_task_submissions s ON s.id = sa.submission_id
       WHERE s.task_id = ?`,
      [taskId]
    );
    await connection.query("DELETE FROM training_task_submissions WHERE task_id = ?", [taskId]);
    await connection.query("DELETE FROM training_tasks WHERE id = ?", [taskId]);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function createTaskSubmission({
  taskId,
  submittedByUserId,
  submissionNote,
  submissionLink,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_task_submissions
      (task_id, submitted_by_user_id, submission_note, submission_link)
     VALUES (?, ?, ?, ?)`,
    [taskId, submittedByUserId, submissionNote || null, submissionLink || null]
  );

  const [rows] = await pool.query(
    `SELECT s.id, s.task_id, s.submitted_by_user_id, s.submission_note, s.submission_link, s.status,
            s.trainer_feedback, s.reviewed_by_user_id, s.reviewed_at, s.created_at, s.updated_at,
            submitter.full_name AS submitted_by_name,
            reviewer.full_name AS reviewed_by_name
     FROM training_task_submissions s
     INNER JOIN users submitter ON submitter.id = s.submitted_by_user_id
     LEFT JOIN users reviewer ON reviewer.id = s.reviewed_by_user_id
     WHERE s.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function createTaskSubmissionAttachments({ submissionId, uploadedByUserId, attachments }) {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return [];
  }

  await pool.query(
    `INSERT INTO training_task_submission_attachments
      (submission_id, uploaded_by_user_id, file_path, original_name, mime_type, file_size, attachment_kind)
     VALUES ?`,
    [
      attachments.map((item) => [
        submissionId,
        uploadedByUserId,
        item.filePath,
        item.originalName,
        item.mimeType || null,
        Number(item.fileSize || 0),
        item.attachmentKind || "other",
      ]),
    ]
  );

  const [rows] = await pool.query(
    `SELECT id, submission_id, uploaded_by_user_id, file_path, original_name, mime_type, file_size,
            attachment_kind, created_at, updated_at
     FROM training_task_submission_attachments
     WHERE submission_id = ?
     ORDER BY created_at ASC, id ASC`,
    [submissionId]
  );

  return rows;
}

async function reviewTaskSubmission({
  submissionId,
  status,
  trainerFeedback,
  reviewedByUserId,
}) {
  await pool.query(
    `UPDATE training_task_submissions
     SET status = ?,
         trainer_feedback = ?,
         reviewed_by_user_id = ?,
         reviewed_at = NOW(),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [status, trainerFeedback || null, reviewedByUserId, submissionId]
  );

  const [rows] = await pool.query(
    `SELECT s.id, s.task_id, s.submitted_by_user_id, s.submission_note, s.submission_link, s.status,
            s.trainer_feedback, s.reviewed_by_user_id, s.reviewed_at, s.created_at, s.updated_at,
            submitter.full_name AS submitted_by_name,
            reviewer.full_name AS reviewed_by_name
     FROM training_task_submissions s
     INNER JOIN users submitter ON submitter.id = s.submitted_by_user_id
     LEFT JOIN users reviewer ON reviewer.id = s.reviewed_by_user_id
     WHERE s.id = ?
     LIMIT 1`,
    [submissionId]
  );

  return rows[0] || null;
}

async function replaceWeeklySchedule({ traineeId, trainerId, days }) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    await connection.query("DELETE FROM trainee_weekly_schedule WHERE trainee_id = ?", [traineeId]);

    if (days.length > 0) {
      await connection.query(
        `INSERT INTO trainee_weekly_schedule
          (trainee_id, trainer_id, weekday, start_time, end_time, break_start, break_end, notes, active)
         VALUES ?`,
        [
          days.map((day) => [
            traineeId,
            trainerId,
            day.weekday,
            day.startTime,
            day.endTime,
            day.breakStart || null,
            day.breakEnd || null,
            day.notes || null,
            day.active ? 1 : 0,
          ]),
        ]
      );
    }

    await connection.commit();
    return getWeeklySchedule(traineeId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getWeeklySchedule(traineeId) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, weekday, start_time, end_time, break_start, break_end, notes, active
     FROM trainee_weekly_schedule
     WHERE trainee_id = ?
     ORDER BY FIELD(weekday, 'sunday','monday','tuesday','wednesday','thursday','friday','saturday')`,
    [traineeId]
  );

  return rows;
}

async function upsertAttendance({
  traineeId,
  trainerId,
  markedByTrainerId,
  attendanceDate,
  attended,
  workedMinutes,
  notes,
}) {
  await pool.query(
    `INSERT INTO trainee_attendance
      (trainee_id, trainer_id, marked_by_trainer_id, attendance_date, attended, worked_minutes, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       trainer_id = VALUES(trainer_id),
       marked_by_trainer_id = VALUES(marked_by_trainer_id),
       attended = VALUES(attended),
       worked_minutes = VALUES(worked_minutes),
       notes = VALUES(notes),
       updated_at = CURRENT_TIMESTAMP`,
    [
      traineeId,
      trainerId,
      markedByTrainerId,
      attendanceDate,
      attended ? 1 : 0,
      workedMinutes,
      notes || null,
    ]
  );

  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, marked_by_trainer_id, attendance_date, attended, worked_minutes, notes, created_at, updated_at
     FROM trainee_attendance
     WHERE trainee_id = ? AND attendance_date = ?
     LIMIT 1`,
    [traineeId, attendanceDate]
  );

  return rows[0] || null;
}

async function getAttendanceForTrainee(traineeId, limit = 30) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, marked_by_trainer_id, attendance_date, attended, worked_minutes, notes, created_at, updated_at
     FROM trainee_attendance
     WHERE trainee_id = ?
     ORDER BY attendance_date DESC
     LIMIT ?`,
    [traineeId, Number(limit)]
  );

  return rows;
}

async function getAttendanceForDate(traineeId, attendanceDate) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, marked_by_trainer_id, attendance_date, attended, worked_minutes, notes, created_at, updated_at
     FROM trainee_attendance
     WHERE trainee_id = ? AND attendance_date = ?
     LIMIT 1`,
    [traineeId, attendanceDate]
  );

  return rows[0] || null;
}

async function getAttendanceHoursSummary(traineeId) {
  const [rows] = await pool.query(
    `SELECT COALESCE(SUM(worked_minutes), 0) AS total_minutes,
            COALESCE(SUM(CASE WHEN attended = 1 THEN 1 ELSE 0 END), 0) AS attended_days,
            COUNT(*) AS marked_days
     FROM trainee_attendance
     WHERE trainee_id = ?`,
    [traineeId]
  );

  return rows[0] || { total_minutes: 0, attended_days: 0, marked_days: 0 };
}

async function deleteAttendanceForDay(traineeId, attendanceDate) {
  const [result] = await pool.query(
    `DELETE FROM trainee_attendance
     WHERE trainee_id = ? AND attendance_date = ?`,
    [traineeId, attendanceDate]
  );
  return Number(result?.affectedRows || 0);
}

async function createMeeting({
  traineeId,
  trainerId,
  createdByUserId,
  scheduledAt,
  durationMinutes,
  notes,
  webBaseUrl,
}) {
  const crypto = require("crypto");
  const roomName = `internova-${crypto.randomBytes(12).toString("hex")}`;
  const token = crypto.randomBytes(24).toString("hex");
  const meetingLink = `${webBaseUrl}/interviews/${roomName}?token=${token}`;

  const [result] = await pool.query(
    `INSERT INTO interview_invitations
      (trainee_id, trainer_id, invited_by_hr_id, interview_token, room_name, scheduled_at, duration_minutes, meeting_link, notes, status, email_sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NOW())`,
    [traineeId, trainerId, createdByUserId, token, roomName, scheduledAt, durationMinutes, meetingLink, notes || null]
  );

  const [rows] = await pool.query(
    `SELECT i.id, i.trainee_id, i.trainer_id, i.invited_by_hr_id, i.room_name, i.interview_token, i.scheduled_at,
            i.duration_minutes, i.meeting_link, i.notes, i.status, i.completed_at, i.recording_status,
            trainee.full_name AS trainee_name,
            trainer.full_name AS trainer_name
     FROM interview_invitations i
     INNER JOIN users trainee ON trainee.id = i.trainee_id
     INNER JOIN users trainer ON trainer.id = i.trainer_id
     WHERE i.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

function classifyMeetingRecordingRole(file) {
  const name = String(file?.original_name || file?.originalName || "").toLowerCase();
  const mime = String(file?.mime_type || file?.mimeType || "").toLowerCase();
  if (
    mime.startsWith("video/") ||
    [".mp4", ".mov", ".avi", ".mkv", ".webm"].some((ext) => name.endsWith(ext))
  ) {
    return "video";
  }
  if (
    mime.startsWith("audio/") ||
    [".wav", ".mp3", ".m4a", ".aac", ".ogg"].some((ext) => name.endsWith(ext))
  ) {
    return "audio";
  }
  return "other";
}

function groupMeetingRecordings(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const key = `${row.recording_key || row.id}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        recordingKey: key,
        meetingId: Number(row.meeting_id),
        createdAt: row.created_at,
        videoPath: null,
        videoName: null,
        audioPath: null,
        audioName: null,
        transcriptText: null,
        transcriptFilePath: null,
        transcriptStatus: "pending",
        transcriptError: null,
        files: [],
      });
    }
    const entry = grouped.get(key);
    const file = {
      id: Number(row.id),
      role: row.file_role,
      path: row.file_path,
      originalName: row.original_name,
      mimeType: row.mime_type,
      fileSize: Number(row.file_size || 0),
      transcriptText: row.transcript_text || null,
      transcriptFilePath: row.transcript_file_path || null,
      transcriptStatus: row.transcript_status || "pending",
      transcriptError: row.transcript_error || null,
      createdAt: row.created_at,
    };
    entry.files.push(file);
    if (row.file_role === "video") {
      entry.videoPath = row.file_path;
      entry.videoName = row.original_name;
    } else if (row.file_role === "audio") {
      entry.audioPath = row.file_path;
      entry.audioName = row.original_name;
      entry.transcriptText = row.transcript_text || null;
      entry.transcriptFilePath = row.transcript_file_path || null;
      entry.transcriptStatus = row.transcript_status || "pending";
      entry.transcriptError = row.transcript_error || null;
    }
  }
  return Array.from(grouped.values()).sort((a, b) => {
    const aa = new Date(a.createdAt).getTime();
    const bb = new Date(b.createdAt).getTime();
    return bb - aa;
  });
}

async function getMeetingRecordingsMap(meetingIds) {
  const ids = Array.isArray(meetingIds)
    ? meetingIds.map((value) => Number(value)).filter(Boolean)
    : [];
  if (ids.length === 0) {
    return new Map();
  }
  const placeholders = ids.map(() => "?").join(", ");
  const [rows] = await pool.query(
    `SELECT id, meeting_id, recording_key, file_role, file_path, original_name, mime_type, file_size,
            transcript_text, transcript_file_path, transcript_status, transcript_error, created_at
     FROM training_meeting_recordings
     WHERE meeting_id IN (${placeholders})
     ORDER BY created_at DESC, id DESC`,
    ids
  );
  const byMeetingId = new Map();
  for (const row of rows) {
    const meetingId = Number(row.meeting_id);
    if (!byMeetingId.has(meetingId)) {
      byMeetingId.set(meetingId, []);
    }
    byMeetingId.get(meetingId).push(row);
  }
  const result = new Map();
  for (const [meetingId, meetingRows] of byMeetingId.entries()) {
    result.set(meetingId, groupMeetingRecordings(meetingRows));
  }
  return result;
}

async function attachMeetingRecordings(meetings) {
  const list = Array.isArray(meetings) ? meetings : [];
  const recordingMap = await getMeetingRecordingsMap(list.map((item) => item.id));
  return list.map((item) => ({
    ...item,
    recordings: recordingMap.get(Number(item.id)) || [],
  }));
}

async function getMeetingsForTrainer(trainerId, traineeId = null) {
  const params = [trainerId];
  let traineeFilter = "";
  if (traineeId) {
    traineeFilter = " AND i.trainee_id = ? ";
    params.push(traineeId);
  }

  const [rows] = await pool.query(
    `SELECT i.id, i.trainee_id, i.trainer_id, i.room_name, i.interview_token, i.scheduled_at,
            i.duration_minutes, i.meeting_link, i.notes, i.status, i.completed_at, i.recording_status,
            trainee.full_name AS trainee_name
     FROM interview_invitations i
     INNER JOIN users trainee ON trainee.id = i.trainee_id
     WHERE i.trainer_id = ? ${traineeFilter}
     ORDER BY i.scheduled_at DESC`,
    params
  );

  return attachMeetingRecordings(rows);
}

async function getMeetingsForTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT i.id, i.trainee_id, i.trainer_id, i.room_name, i.interview_token, i.scheduled_at,
            i.duration_minutes, i.meeting_link, i.notes, i.status, i.completed_at, i.recording_status,
            trainer.full_name AS trainer_name
     FROM interview_invitations i
     INNER JOIN users trainer ON trainer.id = i.trainer_id
     WHERE i.trainee_id = ?
     ORDER BY i.scheduled_at DESC`,
    [traineeId]
  );

  return attachMeetingRecordings(rows);
}

async function getMeetingById(meetingId) {
  const [rows] = await pool.query(
    `SELECT i.id, i.trainee_id, i.trainer_id, i.room_name, i.interview_token, i.scheduled_at,
            i.duration_minutes, i.meeting_link, i.notes, i.status, i.completed_at, i.recording_status,
            trainee.full_name AS trainee_name,
            trainer.full_name AS trainer_name
     FROM interview_invitations i
     INNER JOIN users trainee ON trainee.id = i.trainee_id
     INNER JOIN users trainer ON trainer.id = i.trainer_id
     WHERE i.id = ?
     LIMIT 1`,
    [meetingId]
  );
  const meeting = rows[0] || null;
  if (!meeting) return null;
  const recordings = await getMeetingRecordingsMap([meeting.id]);
  return {
    ...meeting,
    recordings: recordings.get(Number(meeting.id)) || [],
  };
}

async function updateMeeting({ meetingId, scheduledAt, durationMinutes, notes }) {
  await pool.query(
    `UPDATE interview_invitations
     SET scheduled_at = ?, duration_minutes = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [scheduledAt, durationMinutes, notes || null, meetingId]
  );
  return getMeetingById(meetingId);
}

async function updateMeetingStatus({ meetingId, status }) {
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (!meetingId || !["pending", "done", "cancelled"].includes(normalizedStatus)) {
    return null;
  }

  await pool.query(
    `UPDATE interview_invitations
     SET status = ?,
         completed_at = CASE WHEN ? = 'done' THEN COALESCE(completed_at, NOW()) ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [normalizedStatus, normalizedStatus, meetingId]
  );

  return getMeetingById(meetingId);
}

async function deleteMeeting(meetingId) {
  const [result] = await pool.query("DELETE FROM interview_invitations WHERE id = ?", [meetingId]);
  return result.affectedRows > 0;
}

async function createMeetingRecordingEntries({
  meetingId,
  uploadedByUserId,
  recordingKey,
  files,
}) {
  const entries = Array.isArray(files) ? files : [];
  if (entries.length === 0) {
    return [];
  }

  await pool.query(
    `INSERT INTO training_meeting_recordings
      (meeting_id, uploaded_by_user_id, recording_key, file_role, file_path, original_name, mime_type, file_size)
     VALUES ?`,
    [
      entries.map((file) => [
        meetingId,
        uploadedByUserId,
        recordingKey,
        classifyMeetingRecordingRole(file),
        file.path,
        file.originalName,
        file.mimeType || null,
        Number(file.fileSize || 0),
      ]),
    ]
  );

  const recordings = await getMeetingRecordingsMap([meetingId]);
  return recordings.get(Number(meetingId)) || [];
}

async function getMeetingRecordingFilesByKey({ meetingId, recordingKey }) {
  const [rows] = await pool.query(
    `SELECT id, meeting_id, recording_key, file_role, file_path, original_name, mime_type, file_size,
            transcript_text, transcript_file_path, transcript_status, transcript_error, created_at
     FROM training_meeting_recordings
     WHERE meeting_id = ? AND recording_key = ?
     ORDER BY id ASC`,
    [meetingId, recordingKey]
  );
  return rows;
}

async function updateMeetingRecordingTranscript({
  recordingId,
  transcriptText = null,
  transcriptFilePath = null,
  transcriptStatus = null,
  transcriptError = null,
}) {
  await pool.query(
    `UPDATE training_meeting_recordings
     SET transcript_text = ?,
         transcript_file_path = ?,
         transcript_status = COALESCE(?, transcript_status),
         transcript_error = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [transcriptText, transcriptFilePath, transcriptStatus, transcriptError, recordingId]
  );
}

async function listMeetingRecordingsNeedingTranscription(limit = 100) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 500));
  const [rows] = await pool.query(
    `SELECT id, meeting_id, recording_key, file_role, file_path, original_name, mime_type, file_size,
            transcript_text, transcript_file_path, transcript_status, transcript_error, created_at
     FROM training_meeting_recordings
     WHERE file_role = 'audio'
       AND file_path IS NOT NULL
       AND file_path <> ''
       AND (
         transcript_status IN ('pending', 'failed')
         OR transcript_text IS NULL
         OR transcript_text = ''
       )
     ORDER BY created_at ASC, id ASC
     LIMIT ${safeLimit}`
  );
  return rows;
}

async function getTrainingResourcesForTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT r.id, r.trainee_id, r.trainer_id, r.title, r.description, r.resource_type, r.resource_link,
            r.file_path, r.original_name, r.mime_type, r.file_size, r.created_at, r.updated_at,
            u.full_name AS trainer_name
     FROM training_resources r
     INNER JOIN users u ON u.id = r.trainer_id
     WHERE r.trainee_id = ?
     ORDER BY r.created_at DESC, r.id DESC`,
    [traineeId]
  );

  return rows;
}

async function createTrainingResource({
  traineeId,
  trainerId,
  title,
  description,
  resourceType,
  resourceLink,
  filePath,
  originalName,
  mimeType,
  fileSize,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_resources
      (trainee_id, trainer_id, title, description, resource_type, resource_link, file_path, original_name, mime_type, file_size)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      traineeId,
      trainerId,
      title,
      description || null,
      resourceType || "other",
      resourceLink || null,
      filePath || null,
      originalName || null,
      mimeType || null,
      Number(fileSize || 0),
    ]
  );

  const [rows] = await pool.query(
    `SELECT r.id, r.trainee_id, r.trainer_id, r.title, r.description, r.resource_type, r.resource_link,
            r.file_path, r.original_name, r.mime_type, r.file_size, r.created_at, r.updated_at,
            u.full_name AS trainer_name
     FROM training_resources r
     INNER JOIN users u ON u.id = r.trainer_id
     WHERE r.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function getTrainingResourceById(resourceId) {
  const [rows] = await pool.query(
    `SELECT r.id, r.trainee_id, r.trainer_id, r.title, r.description, r.resource_type, r.resource_link,
            r.file_path, r.original_name, r.mime_type, r.file_size, r.created_at, r.updated_at,
            u.full_name AS trainer_name
     FROM training_resources r
     INNER JOIN users u ON u.id = r.trainer_id
     WHERE r.id = ?
     LIMIT 1`,
    [resourceId]
  );
  return rows[0] || null;
}

async function updateTrainingResource({ resourceId, title, description, resourceType, resourceLink }) {
  await pool.query(
    `UPDATE training_resources
     SET title = ?, description = ?, resource_type = ?, resource_link = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [title, description || null, resourceType || "other", resourceLink || null, resourceId]
  );
  return getTrainingResourceById(resourceId);
}

async function deleteTrainingResource(resourceId) {
  const [result] = await pool.query("DELETE FROM training_resources WHERE id = ?", [resourceId]);
  return result.affectedRows > 0;
}

async function getAnnouncementsForTrainee(traineeId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.trainee_id, a.trainer_id, a.created_by_user_id, a.title, a.body, a.created_at, a.updated_at,
            creator.full_name AS created_by_name
     FROM training_announcements a
     INNER JOIN users creator ON creator.id = a.created_by_user_id
     WHERE a.trainee_id = ?
     ORDER BY a.created_at DESC, a.id DESC`,
    [traineeId]
  );

  return rows;
}

async function createAnnouncement({ traineeId, trainerId, createdByUserId, title, body }) {
  const [result] = await pool.query(
    `INSERT INTO training_announcements
      (trainee_id, trainer_id, created_by_user_id, title, body)
     VALUES (?, ?, ?, ?, ?)`,
    [traineeId, trainerId, createdByUserId, title, body]
  );

  const [rows] = await pool.query(
    `SELECT a.id, a.trainee_id, a.trainer_id, a.created_by_user_id, a.title, a.body, a.created_at, a.updated_at,
            creator.full_name AS created_by_name
     FROM training_announcements a
     INNER JOIN users creator ON creator.id = a.created_by_user_id
     WHERE a.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function getAnnouncementById(announcementId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.trainee_id, a.trainer_id, a.created_by_user_id, a.title, a.body, a.created_at, a.updated_at,
            creator.full_name AS created_by_name
     FROM training_announcements a
     INNER JOIN users creator ON creator.id = a.created_by_user_id
     WHERE a.id = ?
     LIMIT 1`,
    [announcementId]
  );
  return rows[0] || null;
}

async function updateAnnouncement({ announcementId, title, body }) {
  await pool.query(
    `UPDATE training_announcements
     SET title = ?, body = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [title, body, announcementId]
  );
  return getAnnouncementById(announcementId);
}

async function deleteAnnouncement(announcementId) {
  const [result] = await pool.query("DELETE FROM training_announcements WHERE id = ?", [announcementId]);
  return result.affectedRows > 0;
}

async function createCodeProject({
  traineeId,
  trainerId,
  ownerUserId,
  companyId,
  name,
  description,
  shareWithCompanyTrainers,
  updatedByUserId,
  files,
}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [result] = await connection.query(
      `INSERT INTO training_code_projects
        (trainee_id, trainer_id, owner_user_id, company_id, name, description,
         share_with_company_trainers, updated_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        traineeId,
        trainerId,
        ownerUserId,
        companyId || null,
        name,
        description || null,
        shareWithCompanyTrainers ? 1 : 0,
        updatedByUserId,
      ]
    );

    const projectId = result.insertId;
    const storageKey = normalizeProjectStorageName(projectId);

    await connection.query(
      "UPDATE training_code_projects SET storage_key = ? WHERE id = ?",
      [storageKey, projectId]
    );

    await replaceProjectFilesOnDisk({
      projectId,
      storageKey,
      files,
      updatedByUserId,
      connection,
    });

    await connection.commit();
    return getCodeProjectById(projectId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getCodeProjectById(projectId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.trainee_id, p.trainer_id, p.owner_user_id, p.company_id,
            p.name, p.description, p.storage_key, p.share_with_company_trainers,
            p.updated_by_user_id, p.created_at, p.updated_at,
            trainee.full_name AS trainee_name,
            trainer.full_name AS trainer_name,
            owner.full_name AS owner_name,
            updater.full_name AS updated_by_name,
            (
              SELECT COUNT(*)
              FROM training_code_project_files f
              WHERE f.project_id = p.id
            ) AS file_count
     FROM training_code_projects p
     INNER JOIN users trainee ON trainee.id = p.trainee_id
     INNER JOIN users trainer ON trainer.id = p.trainer_id
     INNER JOIN users owner ON owner.id = p.owner_user_id
     INNER JOIN users updater ON updater.id = p.updated_by_user_id
     WHERE p.id = ?
     LIMIT 1`,
    [projectId]
  );

  return rows[0] || null;
}

async function listCodeProjectsForUser(user) {
  const params = [];
  let filter = "";

  if (user.role === "trainee") {
    filter = `p.trainee_id = ?
      AND p.trainer_id = (
        SELECT a.trainer_id
        FROM trainer_assignments a
        WHERE a.trainee_id = ?
        LIMIT 1
      )`;
    params.push(user.id, user.id);
  } else if (user.role === "trainer") {
    filter = `(p.trainer_id = ? OR p.owner_user_id = ?`;
    params.push(user.id, user.id);
    if (user.company_id) {
      filter += " OR (p.share_with_company_trainers = 1 AND p.company_id = ?)";
      params.push(user.company_id);
    }
    filter += ")";
  } else {
    return [];
  }

  const [rows] = await pool.query(
    `SELECT p.id, p.trainee_id, p.trainer_id, p.owner_user_id, p.company_id,
            p.name, p.description, p.share_with_company_trainers,
            p.updated_by_user_id, p.created_at, p.updated_at,
            trainee.full_name AS trainee_name,
            trainer.full_name AS trainer_name,
            owner.full_name AS owner_name,
            updater.full_name AS updated_by_name,
            (
              SELECT COUNT(*)
              FROM training_code_project_files f
              WHERE f.project_id = p.id
            ) AS file_count
     FROM training_code_projects p
     INNER JOIN users trainee ON trainee.id = p.trainee_id
     INNER JOIN users trainer ON trainer.id = p.trainer_id
     INNER JOIN users owner ON owner.id = p.owner_user_id
     INNER JOIN users updater ON updater.id = p.updated_by_user_id
     WHERE ${filter}
     ORDER BY p.updated_at DESC, p.id DESC`,
    params
  );

  return rows;
}

async function getCodeProjectSnapshot(projectId) {
  const project = await getCodeProjectById(projectId);
  if (!project) {
    return null;
  }

  const [fileRows] = await pool.query(
    `SELECT id, project_id, relative_path, encoding, language, file_size,
            updated_by_user_id, created_at, updated_at
     FROM training_code_project_files
     WHERE project_id = ?
     ORDER BY relative_path ASC`,
    [projectId]
  );

  const files = [];
  for (const file of fileRows) {
    let content = "";
    try {
      content = await readProjectFileFromDisk({
        storageKey: project.storage_key,
        relativePath: file.relative_path,
        encoding: file.encoding,
      });
    } catch (_error) {
      content = "";
    }
    files.push({ ...file, content });
  }

  return { ...project, files };
}

async function replaceCodeProjectSnapshot({ projectId, files, updatedByUserId }) {
  const project = await getCodeProjectById(projectId);
  if (!project) {
    return null;
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await replaceProjectFilesOnDisk({
      projectId,
      storageKey: project.storage_key,
      files,
      updatedByUserId,
      connection,
    });
    await connection.query(
      `UPDATE training_code_projects
       SET updated_by_user_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [updatedByUserId, projectId]
    );
    await connection.commit();
    return getCodeProjectSnapshot(projectId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function updateCodeProjectFile({
  projectId,
  relativePath,
  content,
  encoding,
  language,
  fileSize,
  updatedByUserId,
}) {
  const project = await getCodeProjectById(projectId);
  if (!project) {
    return null;
  }

  const safeRelativePath = await writeProjectFileToDisk({
    storageKey: project.storage_key,
    relativePath,
    content,
    encoding: encoding || "utf8",
  });

  await pool.query(
    `INSERT INTO training_code_project_files
      (project_id, relative_path, encoding, language, file_size, updated_by_user_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       encoding = VALUES(encoding),
       language = VALUES(language),
       file_size = VALUES(file_size),
       updated_by_user_id = VALUES(updated_by_user_id),
       updated_at = CURRENT_TIMESTAMP`,
    [
      projectId,
      safeRelativePath,
      encoding || "utf8",
      language || null,
      Number(fileSize || 0),
      updatedByUserId,
    ]
  );

  await pool.query(
    `UPDATE training_code_projects
     SET updated_by_user_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [updatedByUserId, projectId]
  );

  const [rows] = await pool.query(
    `SELECT id, project_id, relative_path, encoding, language, file_size,
            updated_by_user_id, created_at, updated_at
     FROM training_code_project_files
     WHERE project_id = ? AND relative_path = ?
     LIMIT 1`,
    [projectId, safeRelativePath]
  );

  return rows[0] || null;
}

async function updateCodeProjectSharing({ projectId, shareWithCompanyTrainers, updatedByUserId }) {
  await pool.query(
    `UPDATE training_code_projects
     SET share_with_company_trainers = ?,
         updated_by_user_id = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [shareWithCompanyTrainers ? 1 : 0, updatedByUserId, projectId]
  );

  return getCodeProjectById(projectId);
}

async function getSharedProjectForTrainee(traineeId, { includeFiles = false } = {}) {
  const [projectRows] = await pool.query(
    `SELECT p.id, p.trainee_id, p.trainer_id, p.name, p.description,
            p.updated_by_user_id, p.created_at, p.updated_at,
            updater.full_name AS updated_by_name,
            updater.role AS updated_by_role,
            trainee.full_name AS trainee_name,
            trainer.full_name AS trainer_name,
            (
              SELECT COUNT(*)
              FROM training_shared_project_files f
              WHERE f.project_id = p.id
            ) AS file_count
     FROM training_shared_projects p
     INNER JOIN users updater ON updater.id = p.updated_by_user_id
     INNER JOIN users trainee ON trainee.id = p.trainee_id
     INNER JOIN users trainer ON trainer.id = p.trainer_id
     WHERE p.trainee_id = ?
     LIMIT 1`,
    [traineeId]
  );

  const project = projectRows[0] || null;
  if (!project || !includeFiles) {
    return project;
  }

  const [files] = await pool.query(
    `SELECT id, project_id, relative_path, content, encoding, language, file_size,
            updated_by_user_id, created_at, updated_at
     FROM training_shared_project_files
     WHERE project_id = ?
     ORDER BY relative_path ASC`,
    [project.id]
  );

  return {
    ...project,
    files,
  };
}

async function upsertSharedProject({
  traineeId,
  trainerId,
  name,
  description,
  updatedByUserId,
  files,
}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await connection.query(
      `INSERT INTO training_shared_projects
        (trainee_id, trainer_id, name, description, updated_by_user_id)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         trainer_id = VALUES(trainer_id),
         name = VALUES(name),
         description = VALUES(description),
         updated_by_user_id = VALUES(updated_by_user_id),
         updated_at = CURRENT_TIMESTAMP`,
      [traineeId, trainerId, name, description || null, updatedByUserId]
    );

    const [projectRows] = await connection.query(
      "SELECT id FROM training_shared_projects WHERE trainee_id = ? LIMIT 1",
      [traineeId]
    );
    const projectId = projectRows[0]?.id;

    await connection.query(
      "DELETE FROM training_shared_project_files WHERE project_id = ?",
      [projectId]
    );

    if (Array.isArray(files) && files.length > 0) {
      await connection.query(
        `INSERT INTO training_shared_project_files
          (project_id, relative_path, content, encoding, language, file_size, updated_by_user_id)
         VALUES ?`,
        [
          files.map((file) => [
            projectId,
            file.relativePath,
            file.content,
            file.encoding || "utf8",
            file.language || null,
            Number(file.fileSize || 0),
            updatedByUserId,
          ]),
        ]
      );
    }

    await connection.commit();
    return getSharedProjectForTrainee(traineeId, { includeFiles: true });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getStudioDataForTrainee(traineeId) {
  const [comments] = await pool.query(
    `SELECT c.id, c.trainee_id, c.trainer_id, c.task_id, c.author_user_id,
            c.file_path, c.line_number, c.block_end_line, c.comment_scope,
            c.comment_type, c.body, c.status, c.resolved_by_user_id,
            c.resolved_at, c.created_at, c.updated_at,
            author.full_name AS author_name,
            resolver.full_name AS resolved_by_name,
            task.title AS task_title
     FROM training_code_review_comments c
     INNER JOIN users author ON author.id = c.author_user_id
     LEFT JOIN users resolver ON resolver.id = c.resolved_by_user_id
     LEFT JOIN training_tasks task ON task.id = c.task_id
     WHERE c.trainee_id = ?
     ORDER BY c.created_at DESC
     LIMIT 100`,
    [traineeId]
  );

  const [decisionRows] = await pool.query(
    `SELECT d.id, d.trainee_id, d.trainer_id, d.task_id, d.decided_by_user_id,
            d.decision, d.cleanliness_rating, d.performance_rating,
            d.architecture_rating, d.created_at, d.updated_at,
            decider.full_name AS decided_by_name,
            task.title AS task_title
     FROM training_code_review_decisions d
     INNER JOIN users decider ON decider.id = d.decided_by_user_id
     LEFT JOIN training_tasks task ON task.id = d.task_id
     WHERE d.trainee_id = ?
     ORDER BY d.updated_at DESC
     LIMIT 1`,
    [traineeId]
  );

  const [notes] = await pool.query(
    `SELECT n.id, n.trainee_id, n.author_user_id, n.task_id, n.title, n.body,
            n.created_at, n.updated_at,
            author.full_name AS author_name,
            task.title AS task_title
     FROM training_workspace_notes n
     INNER JOIN users author ON author.id = n.author_user_id
     LEFT JOIN training_tasks task ON task.id = n.task_id
     WHERE n.trainee_id = ?
     ORDER BY n.created_at DESC
     LIMIT 100`,
    [traineeId]
  );

  const [events] = await pool.query(
    `SELECT e.id, e.trainee_id, e.actor_user_id, e.event_type, e.title, e.detail,
            e.created_at,
            actor.full_name AS actor_name
     FROM training_session_events e
     INNER JOIN users actor ON actor.id = e.actor_user_id
     WHERE e.trainee_id = ?
     ORDER BY e.created_at DESC
     LIMIT 150`,
    [traineeId]
  );

  return {
    reviewComments: comments,
    reviewDecision: decisionRows[0] || null,
    notes,
    sessionEvents: events,
  };
}

async function createReviewComment({
  traineeId,
  trainerId = null,
  taskId = null,
  authorUserId,
  filePath,
  lineNumber,
  blockEndLine = null,
  commentScope = "line",
  commentType = "note",
  body,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_code_review_comments
      (trainee_id, trainer_id, task_id, author_user_id, file_path, line_number, block_end_line, comment_scope, comment_type, body)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      traineeId,
      trainerId,
      taskId || null,
      authorUserId,
      filePath,
      Number(lineNumber || 1),
      blockEndLine ? Number(blockEndLine) : null,
      commentScope,
      commentType,
      body,
    ]
  );

  const [rows] = await pool.query(
    `SELECT c.id, c.trainee_id, c.trainer_id, c.task_id, c.author_user_id,
            c.file_path, c.line_number, c.block_end_line, c.comment_scope,
            c.comment_type, c.body, c.status, c.resolved_by_user_id,
            c.resolved_at, c.created_at, c.updated_at,
            author.full_name AS author_name,
            task.title AS task_title
     FROM training_code_review_comments c
     INNER JOIN users author ON author.id = c.author_user_id
     LEFT JOIN training_tasks task ON task.id = c.task_id
     WHERE c.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function updateReviewCommentStatus({ commentId, status, resolvedByUserId }) {
  await pool.query(
    `UPDATE training_code_review_comments
     SET status = ?,
         resolved_by_user_id = CASE WHEN ? = 'resolved' THEN ? ELSE NULL END,
         resolved_at = CASE WHEN ? = 'resolved' THEN NOW() ELSE NULL END
     WHERE id = ?`,
    [status, status, resolvedByUserId, status, commentId]
  );

  const [rows] = await pool.query(
    `SELECT c.id, c.trainee_id, c.trainer_id, c.task_id, c.author_user_id,
            c.file_path, c.line_number, c.block_end_line, c.comment_scope,
            c.comment_type, c.body, c.status, c.resolved_by_user_id,
            c.resolved_at, c.created_at, c.updated_at,
            author.full_name AS author_name,
            resolver.full_name AS resolved_by_name,
            task.title AS task_title
     FROM training_code_review_comments c
     INNER JOIN users author ON author.id = c.author_user_id
     LEFT JOIN users resolver ON resolver.id = c.resolved_by_user_id
     LEFT JOIN training_tasks task ON task.id = c.task_id
     WHERE c.id = ?
     LIMIT 1`,
    [commentId]
  );

  return rows[0] || null;
}

async function getReviewCommentById(commentId) {
  const [rows] = await pool.query(
    `SELECT id, trainee_id, trainer_id, task_id, author_user_id, status
     FROM training_code_review_comments
     WHERE id = ?
     LIMIT 1`,
    [commentId]
  );
  return rows[0] || null;
}

async function createReviewDecision({
  traineeId,
  trainerId = null,
  taskId = null,
  decidedByUserId,
  decision,
  cleanlinessRating = 3,
  performanceRating = 3,
  architectureRating = 3,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_code_review_decisions
      (trainee_id, trainer_id, task_id, decided_by_user_id, decision, cleanliness_rating, performance_rating, architecture_rating)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      traineeId,
      trainerId,
      taskId || null,
      decidedByUserId,
      decision,
      Number(cleanlinessRating || 3),
      Number(performanceRating || 3),
      Number(architectureRating || 3),
    ]
  );

  const [rows] = await pool.query(
    `SELECT d.id, d.trainee_id, d.trainer_id, d.task_id, d.decided_by_user_id,
            d.decision, d.cleanliness_rating, d.performance_rating,
            d.architecture_rating, d.created_at, d.updated_at,
            decider.full_name AS decided_by_name,
            task.title AS task_title
     FROM training_code_review_decisions d
     INNER JOIN users decider ON decider.id = d.decided_by_user_id
     LEFT JOIN training_tasks task ON task.id = d.task_id
     WHERE d.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function createWorkspaceNote({
  traineeId,
  authorUserId,
  taskId = null,
  title,
  body = null,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_workspace_notes
      (trainee_id, author_user_id, task_id, title, body)
     VALUES (?, ?, ?, ?, ?)`,
    [traineeId, authorUserId, taskId || null, title, body || null]
  );

  const [rows] = await pool.query(
    `SELECT n.id, n.trainee_id, n.author_user_id, n.task_id, n.title, n.body,
            n.created_at, n.updated_at,
            author.full_name AS author_name,
            task.title AS task_title
     FROM training_workspace_notes n
     INNER JOIN users author ON author.id = n.author_user_id
     LEFT JOIN training_tasks task ON task.id = n.task_id
     WHERE n.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function createSessionEvent({
  traineeId,
  actorUserId,
  eventType = "workspace",
  title,
  detail = null,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_session_events
      (trainee_id, actor_user_id, event_type, title, detail)
     VALUES (?, ?, ?, ?, ?)`,
    [traineeId, actorUserId, eventType, title, detail || null]
  );

  const [rows] = await pool.query(
    `SELECT e.id, e.trainee_id, e.actor_user_id, e.event_type, e.title, e.detail,
            e.created_at,
            actor.full_name AS actor_name
     FROM training_session_events e
     INNER JOIN users actor ON actor.id = e.actor_user_id
     WHERE e.id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function createAssistantInteraction({
  traineeId,
  userId,
  taskId = null,
  promptText,
  normalizedPrompt,
  answerText,
}) {
  const [result] = await pool.query(
    `INSERT INTO training_assistant_interactions
      (trainee_id, user_id, task_id, prompt_text, normalized_prompt, answer_text)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [traineeId, userId, taskId || null, promptText, normalizedPrompt, answerText]
  );

  const [rows] = await pool.query(
    `SELECT id, trainee_id, user_id, task_id, prompt_text, normalized_prompt, answer_text, created_at
     FROM training_assistant_interactions
     WHERE id = ?
     LIMIT 1`,
    [result.insertId]
  );

  return rows[0] || null;
}

async function getRecentAssistantInteractions(limit = 150) {
  const safeLimit = Math.min(Math.max(Number(limit || 150), 1), 300);
  const [rows] = await pool.query(
    `SELECT id, trainee_id, user_id, task_id, prompt_text, normalized_prompt, answer_text, created_at
     FROM training_assistant_interactions
     ORDER BY created_at DESC
     LIMIT ?`,
    [safeLimit]
  );
  return rows;
}

module.exports = {
  getTrainerAssignment,
  getTraineeAssignment,
  getTrainerTrainees,
  touchDesktopPresence,
  clearDesktopPresence,
  getTraineePresence,
  getPresenceAudienceUserIds,
  getTasksForTrainer,
  getTasksForTrainee,
  createTask,
  getTaskById,
  getTaskSubmissions,
  getSubmissionAttachmentsByTask,
  getTaskComments,
  createTaskComment,
  getTaskAttachments,
  createTaskAttachments,
  updateTaskStatus,
  createTaskSubmission,
  createTaskSubmissionAttachments,
  reviewTaskSubmission,
  updateTaskDeadline,
  deleteTask,
  replaceWeeklySchedule,
  getWeeklySchedule,
  upsertAttendance,
  getAttendanceForDate,
  getAttendanceForTrainee,
  getAttendanceHoursSummary,
  deleteAttendanceForDay,
  createMeeting,
  createMeetingRecordingEntries,
  getMeetingRecordingFilesByKey,
  getMeetingsForTrainer,
  getMeetingsForTrainee,
  getMeetingById,
  updateMeeting,
  updateMeetingStatus,
  updateMeetingRecordingTranscript,
  listMeetingRecordingsNeedingTranscription,
  deleteMeeting,
  getTrainingResourcesForTrainee,
  createTrainingResource,
  getTrainingResourceById,
  updateTrainingResource,
  deleteTrainingResource,
  getAnnouncementsForTrainee,
  createAnnouncement,
  getAnnouncementById,
  updateAnnouncement,
  deleteAnnouncement,
  createCodeProject,
  getCodeProjectById,
  listCodeProjectsForUser,
  getCodeProjectSnapshot,
  replaceCodeProjectSnapshot,
  updateCodeProjectFile,
  updateCodeProjectSharing,
  getSharedProjectForTrainee,
  upsertSharedProject,
  getStudioDataForTrainee,
  createReviewComment,
  getReviewCommentById,
  updateReviewCommentStatus,
  createReviewDecision,
  createWorkspaceNote,
  createSessionEvent,
  createAssistantInteraction,
  getRecentAssistantInteractions,
};
