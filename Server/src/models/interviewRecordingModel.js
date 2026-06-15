const pool = require("../config/db");

async function updateInterviewRecording({
  interviewId,
  recordingPath = null,
  recordingStatus = null,
  recordingTranscript = null,
  recordingSummary = null,
  recordingStartedAt = null,
  recordingStoppedAt = null,
}) {
  await pool.query(
    `UPDATE interview_invitations
     SET recording_path = COALESCE(?, recording_path),
         recording_status = COALESCE(?, recording_status),
         recording_transcript = COALESCE(?, recording_transcript),
         recording_summary = COALESCE(?, recording_summary),
         recording_started_at = COALESCE(?, recording_started_at),
         recording_stopped_at = COALESCE(?, recording_stopped_at),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      recordingPath,
      recordingStatus,
      recordingTranscript,
      recordingSummary,
      recordingStartedAt,
      recordingStoppedAt,
      interviewId,
    ]
  );
}

module.exports = {
  updateInterviewRecording,
};
