const crypto = require("crypto");
const pool = require("../config/db");

function createRoomName() {
  return `internova-${crypto.randomBytes(12).toString("hex")}`;
}

async function createInterviewInvitation({
  traineeId,
  trainerId,
  hrId,
  scheduledAt,
  durationMinutes,
  notes,
  webBaseUrl,
}) {
  const interviewToken = crypto.randomBytes(24).toString("hex");
  const roomName = createRoomName();
  const meetingLink = `${webBaseUrl}/interviews/${roomName}?token=${interviewToken}`;

  const [result] = await pool.query(
    `INSERT INTO interview_invitations
     (trainee_id, trainer_id, invited_by_hr_id, interview_token, room_name, scheduled_at, duration_minutes, meeting_link, notes, email_sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [traineeId, trainerId, hrId, interviewToken, roomName, scheduledAt, durationMinutes, meetingLink, notes || null]
  );

  return getInterviewById(result.insertId);
}

async function getInterviewById(interviewId) {
  const [rows] = await pool.query(
    `SELECT i.id, i.trainee_id, i.trainer_id, i.invited_by_hr_id, i.interview_token, i.room_name, i.scheduled_at,
            i.duration_minutes, i.meeting_link, i.notes, i.email_sent_at, i.created_at, i.updated_at,
            trainer.company_id,
            trainee.full_name AS trainee_name, trainee.email AS trainee_email,
            trainer.full_name AS trainer_name, trainer.email AS trainer_email,
            hr.full_name AS hr_name,
            c.name AS company_name
     FROM interview_invitations i
     INNER JOIN users trainee ON trainee.id = i.trainee_id
     INNER JOIN users trainer ON trainer.id = i.trainer_id
     INNER JOIN users hr ON hr.id = i.invited_by_hr_id
     LEFT JOIN companies c ON c.id = trainer.company_id
     WHERE i.id = ?
     LIMIT 1`,
    [interviewId]
  );

  return rows[0] || null;
}

async function getInterviewsForUser(user) {
  const key = user.role === "trainer" ? "trainer_id" : "trainee_id";
  const [rows] = await pool.query(
    `SELECT i.id, i.room_name, i.scheduled_at, i.duration_minutes, i.meeting_link, i.notes, i.created_at,
            trainer.company_id,
            trainee.full_name AS trainee_name,
            trainer.full_name AS trainer_name,
            hr.full_name AS hr_name,
            c.name AS company_name
     FROM interview_invitations i
     INNER JOIN users trainee ON trainee.id = i.trainee_id
     INNER JOIN users trainer ON trainer.id = i.trainer_id
     INNER JOIN users hr ON hr.id = i.invited_by_hr_id
     LEFT JOIN companies c ON c.id = trainer.company_id
     WHERE i.${key} = ?
     ORDER BY i.scheduled_at DESC`,
    [user.id]
  );

  return rows;
}

async function getAuthorizedInterview({ roomName, token, userId }) {
  const [rows] = await pool.query(
    `SELECT i.id, i.trainee_id, i.trainer_id, i.invited_by_hr_id, i.interview_token, i.room_name, i.scheduled_at,
            i.duration_minutes, i.meeting_link, i.notes, i.recording_path, i.recording_status,
            i.recording_transcript, i.recording_summary, i.recording_started_at, i.recording_stopped_at,
            i.email_sent_at, i.created_at, i.updated_at,
            trainer.company_id,
            trainee.full_name AS trainee_name, trainee.email AS trainee_email,
            trainer.full_name AS trainer_name, trainer.email AS trainer_email,
            hr.full_name AS hr_name,
            c.name AS company_name
     FROM interview_invitations i
     INNER JOIN users trainee ON trainee.id = i.trainee_id
     INNER JOIN users trainer ON trainer.id = i.trainer_id
     INNER JOIN users hr ON hr.id = i.invited_by_hr_id
     LEFT JOIN companies c ON c.id = trainer.company_id
     WHERE i.room_name = ?
       AND i.interview_token = ?
       AND (i.trainee_id = ? OR i.trainer_id = ?)
     LIMIT 1`,
    [roomName, token, userId, userId]
  );

  return rows[0] || null;
}

module.exports = {
  createInterviewInvitation,
  getInterviewById,
  getInterviewsForUser,
  getAuthorizedInterview,
};
