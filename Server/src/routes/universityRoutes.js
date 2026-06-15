const express = require("express");
const universityController = require("../controllers/universityController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("university"));
router.get("/dashboard", universityController.getUniversityDashboard);
router.get("/trainees", universityController.getUniversityTrainees);
router.get("/trainees/:traineeId/weekly-reports", universityController.getTraineeWeeklyReports);
router.get("/trainees/:traineeId/final-report", universityController.getTraineeFinalReport);
router.patch(
  "/trainees/:traineeId/weekly-reports/:weekNumber",
  universityController.updateWeeklyReportReview
);
router.get("/contracts", universityController.getUniversityContracts);
router.post("/contracts", universityController.createContractRequest);
router.post("/contracts/:contractId/change-request", universityController.requestContractPlanChange);
router.post("/contracts/:contractId/cancel", universityController.cancelUniversityContract);

module.exports = router;
