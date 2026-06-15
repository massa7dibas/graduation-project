const express = require("express");
const companyController = require("../controllers/companyController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");
const { uploadCv } = require("../middlewares/uploadMiddleware");

const router = express.Router();

router.get("/public", companyController.getPublicCompanies);
router.get("/", requireAuth, requireRole("trainee"), companyController.getCompanies);
router.post("/", requireAuth, requireRole("hr"), companyController.createCompany);
router.post(
  "/:companyId/apply",
  requireAuth,
  requireRole("trainee"),
  uploadCv.single("cv"),
  companyController.applyToCompany
);

module.exports = router;
