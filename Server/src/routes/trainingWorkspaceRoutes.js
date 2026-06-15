const express = require("express");
const trainingWorkspaceController = require("../controllers/trainingWorkspaceController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");
const {
  uploadTrainingTaskAttachments,
  uploadTrainingResourceFiles,
  uploadTrainingMeetingRecordings,
} = require("../middlewares/uploadMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("trainer", "trainee"));
router.post("/presence", trainingWorkspaceController.touchPresence);
router.delete("/presence", trainingWorkspaceController.clearPresence);
router.get("/workspace", trainingWorkspaceController.getWorkspace);
router.get("/reports/overview", trainingWorkspaceController.getReportsOverview);
router.post("/reports/weekly", requireRole("trainee"), trainingWorkspaceController.submitWeeklyReport);
router.post(
  "/reports/weekly/:reportId/review",
  requireRole("trainer"),
  trainingWorkspaceController.reviewWeeklyReport
);
router.post("/reports/final", requireRole("trainee"), trainingWorkspaceController.submitFinalReport);
router.get("/projects/recent", trainingWorkspaceController.listCodeProjects);
router.post("/projects", trainingWorkspaceController.createCodeProject);
router.get("/projects/:projectId", trainingWorkspaceController.getCodeProject);
router.put("/projects/:projectId/snapshot", trainingWorkspaceController.replaceCodeProjectSnapshot);
router.put("/projects/:projectId/files", trainingWorkspaceController.updateCodeProjectFile);
router.patch("/projects/:projectId/share", trainingWorkspaceController.updateCodeProjectSharing);
router.get("/trainees/:traineeId/presence", trainingWorkspaceController.getTraineePresence);
router.get("/trainees/:traineeId/shared-project", trainingWorkspaceController.getSharedProject);
router.post("/trainees/:traineeId/shared-project", trainingWorkspaceController.saveSharedProject);
router.get("/trainees/:traineeId", trainingWorkspaceController.getTraineeWorkspace);
router.post("/tasks", requireRole("trainer"), trainingWorkspaceController.createTask);
router.get("/tasks/:taskId/details", trainingWorkspaceController.getTaskDetails);
router.post("/tasks/:taskId/comments", trainingWorkspaceController.addTaskComment);
router.post(
  "/tasks/:taskId/attachments",
  uploadTrainingTaskAttachments.array("attachments", 10),
  trainingWorkspaceController.addTaskAttachments
);
router.post(
  "/tasks/:taskId/submissions",
  requireRole("trainee"),
  uploadTrainingTaskAttachments.array("attachments", 10),
  trainingWorkspaceController.submitTaskWork
);
router.post(
  "/tasks/:taskId/submissions/:submissionId/review",
  requireRole("trainer"),
  trainingWorkspaceController.reviewTaskSubmission
);
router.patch("/tasks/:taskId/status", trainingWorkspaceController.updateTaskStatus);
router.patch("/tasks/:taskId/deadline", requireRole("trainer"), trainingWorkspaceController.updateTaskDeadline);
router.delete("/tasks/:taskId", requireRole("trainer"), trainingWorkspaceController.deleteTask);
router.put(
  "/trainees/:traineeId/schedule",
  requireRole("trainer"),
  trainingWorkspaceController.replaceWeeklySchedule
);
router.post("/attendance", trainingWorkspaceController.markAttendance);
router.delete("/attendance", trainingWorkspaceController.clearAttendance);
router.post("/meetings", requireRole("trainer"), trainingWorkspaceController.createMeeting);
router.patch("/meetings/:meetingId", requireRole("trainer"), trainingWorkspaceController.updateMeeting);
router.delete("/meetings/:meetingId", requireRole("trainer"), trainingWorkspaceController.deleteMeeting);
router.post("/meetings/:meetingId/complete", trainingWorkspaceController.markMeetingDone);
router.post(
  "/meetings/:meetingId/recordings",
  uploadTrainingMeetingRecordings.array("files", 4),
  trainingWorkspaceController.uploadMeetingRecordings
);
router.post(
  "/meetings/:meetingId/recordings/:recordingKey/retranscribe",
  trainingWorkspaceController.retryMeetingRecordingTranscript
);
router.get("/resources", trainingWorkspaceController.getTrainingResources);
router.post(
  "/resources",
  requireRole("trainer"),
  uploadTrainingResourceFiles.array("files", 10),
  trainingWorkspaceController.createTrainingResource
);
router.patch("/resources/:resourceId", requireRole("trainer"), trainingWorkspaceController.updateTrainingResource);
router.delete("/resources/:resourceId", requireRole("trainer"), trainingWorkspaceController.deleteTrainingResource);
router.get("/announcements", trainingWorkspaceController.getAnnouncements);
router.post("/announcements", requireRole("trainer"), trainingWorkspaceController.createAnnouncement);
router.patch(
  "/announcements/:announcementId",
  requireRole("trainer"),
  trainingWorkspaceController.updateAnnouncement
);
router.delete(
  "/announcements/:announcementId",
  requireRole("trainer"),
  trainingWorkspaceController.deleteAnnouncement
);
router.get("/studio", trainingWorkspaceController.getStudioData);
router.post("/studio/review-comments", trainingWorkspaceController.createStudioReviewComment);
router.patch("/studio/review-comments/:commentId", trainingWorkspaceController.updateStudioReviewComment);
router.post("/studio/review-decisions", requireRole("trainer"), trainingWorkspaceController.createStudioReviewDecision);
router.post("/studio/assistant", trainingWorkspaceController.askStudioAssistant);
router.post("/studio/notes", trainingWorkspaceController.createStudioNote);
router.post("/studio/session-events", trainingWorkspaceController.createStudioSessionEvent);

module.exports = router;
