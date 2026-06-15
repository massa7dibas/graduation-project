const express = require("express");
const traineeController = require("../controllers/traineeController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();

router.get("/me", requireAuth, requireRole("trainee"), traineeController.getMyProfile);
router.get("/exam-invitations", requireAuth, requireRole("trainee"), traineeController.getMyExamInvitations);
router.get("/exams/:examId/access", requireAuth, requireRole("trainee"), traineeController.getAuthorizedExam);
router.post(
  "/exams/:examId/questions/:questionId/run-tests",
  requireAuth,
  requireRole("trainee"),
  traineeController.runCodingQuestionTests
);
router.post("/exams/:examId/attempts", requireAuth, requireRole("trainee"), traineeController.submitAuthorizedExam);

module.exports = router;
