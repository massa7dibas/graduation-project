const express = require("express");
const interviewController = require("../controllers/interviewController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");
const { uploadInterviewRecording } = require("../middlewares/uploadMiddleware");

const router = express.Router();

router.get("/", requireAuth, requireRole("trainer", "trainee"), interviewController.getMyInterviews);
router.get(
  "/rooms/:roomName/access",
  requireAuth,
  requireRole("trainer", "trainee"),
  interviewController.getAuthorizedInterviewRoom
);
router.get(
  "/rooms/:roomName/code",
  requireAuth,
  requireRole("trainer", "trainee"),
  interviewController.getInterviewLiveCode
);
router.put(
  "/rooms/:roomName/code",
  requireAuth,
  requireRole("trainer", "trainee"),
  interviewController.updateInterviewLiveCode
);
router.post(
  "/rooms/:roomName/code/run",
  requireAuth,
  requireRole("trainer", "trainee"),
  interviewController.runInterviewLiveCode
);
router.post(
  "/rooms/:roomName/recording/start",
  requireAuth,
  requireRole("trainer", "trainee"),
  interviewController.startInterviewRecording
);
router.post(
  "/rooms/:roomName/recording/stop",
  requireAuth,
  requireRole("trainer", "trainee"),
  uploadInterviewRecording.single("recording"),
  interviewController.uploadInterviewRecording
);
router.post(
  "/rooms/:roomName/manual-recommendation",
  requireAuth,
  requireRole("trainer", "trainee"),
  interviewController.submitManualInterviewRecommendation
);

module.exports = router;
