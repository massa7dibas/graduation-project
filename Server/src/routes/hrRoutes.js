const express = require("express");
const hrController = require("../controllers/hrController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");
const { uploadContractAttachments } = require("../middlewares/uploadMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("hr"));
router.get("/dashboard", hrController.getHrDashboard);
router.patch("/report-settings", hrController.updateReportSettings);
router.post("/final-reports/:traineeId/view", hrController.markFinalReportViewed);
router.post("/assignments", hrController.assignTrainee);
router.post("/trainers", hrController.createTrainer);
router.post("/promote-trainee", hrController.promoteTrainee);
router.post("/membership-requests/:requestId/review", hrController.reviewMembershipRequest);
router.patch("/trainers/:trainerId/exam-permission", hrController.setTrainerExamPermission);
router.patch("/trainers/:trainerId/exam-review-permission", hrController.setTrainerExamReviewPermission);
router.patch("/trainers/:trainerId/interview-permission", hrController.setTrainerInterviewPermission);
router.get("/recommendations", hrController.getCompanyRecommendations);
router.get("/trainee-progress", hrController.getCompanyProgress);
router.post("/exam-invitations", hrController.inviteTraineeToExam);
router.post("/interview-invitations", hrController.inviteTraineeToInterview);
router.get("/exam-results", hrController.getPassedExamResults);
router.get("/university-contracts", hrController.getPendingUniversityContracts);
router.post(
  "/university-contracts/:contractId/review",
  uploadContractAttachments.array("attachments", 5),
  hrController.reviewUniversityContract
);

module.exports = router;
