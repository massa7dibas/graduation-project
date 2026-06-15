const express = require("express");
const examController = require("../controllers/examController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();

router.get("/", requireAuth, requireRole("trainer"), examController.getExams);
router.post("/", requireAuth, requireRole("trainer"), examController.createExam);
router.get("/submissions", requireAuth, requireRole("trainer"), examController.getSubmissions);
router.post("/submissions", requireAuth, requireRole("trainer"), examController.createSubmission);

module.exports = router;
