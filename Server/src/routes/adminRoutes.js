const express = require("express");
const adminController = require("../controllers/adminController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));
router.get("/dashboard", adminController.getAdminDashboard);
router.get("/companies", adminController.getCompanies);
router.get("/universities", adminController.getUniversities);
router.patch("/companies/:companyId/activation", adminController.updateCompanyActivation);

module.exports = router;
