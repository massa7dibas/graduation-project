const express = require("express");
const trainerController = require("../controllers/trainerController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();

router.get("/dashboard", requireAuth, requireRole("hr", "trainer"), trainerController.getTrainerDashboard);
router.get("/my-trainees", requireAuth, requireRole("trainer"), trainerController.getMyTrainees);
router.get("/reviewable-exams", requireAuth, requireRole("trainer"), trainerController.getReviewableExamAttempts);
router.get(
  "/reviewable-exams/:attemptId",
  requireAuth,
  requireRole("trainer"),
  trainerController.getReviewableExamAttemptDetails
);
router.post(
  "/reviewable-exams/:attemptId/review",
  requireAuth,
  requireRole("trainer"),
  trainerController.submitExamAttemptReview
);
router.get("/company-exams", requireAuth, requireRole("trainer"), trainerController.getCompanyExams);
router.post("/company-exams", requireAuth, requireRole("trainer"), trainerController.createCompanyExam);
router.put("/company-exams/:examId", requireAuth, requireRole("trainer"), trainerController.updateCompanyExam);
router.get(
  "/company-exams/:examId/questions",
  requireAuth,
  requireRole("trainer"),
  trainerController.getExamQuestions
);
router.post(
  "/company-exams/:examId/questions",
  requireAuth,
  requireRole("trainer"),
  trainerController.createExamQuestion
);
router.put("/questions/:questionId", requireAuth, requireRole("trainer"), trainerController.updateExamQuestion);
router.delete(
  "/questions/:questionId",
  requireAuth,
  requireRole("trainer"),
  trainerController.deleteExamQuestion
);
router.post("/trainee-progress", requireAuth, requireRole("trainer"), trainerController.upsertMyTraineeProgress);
router.get("/trainee-progress", requireAuth, requireRole("trainer", "hr"), trainerController.getCompanyProgress);

module.exports = router;
