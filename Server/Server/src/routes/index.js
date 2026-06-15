const express = require("express");
const adminRoutes = require("./adminRoutes");
const authRoutes = require("./authRoutes");
const companyRoutes = require("./companyRoutes");
const examRoutes = require("./examRoutes");
const hrRoutes = require("./hrRoutes");
const interviewRoutes = require("./interviewRoutes");
const messageRoutes = require("./messageRoutes");
const traineeRoutes = require("./traineeRoutes");
const trainerRoutes = require("./trainerRoutes");
const trainingWorkspaceRoutes = require("./trainingWorkspaceRoutes");
const universityRoutes = require("./universityRoutes");

const router = express.Router();

router.get("/health", (_req, res) => {
  res.json({
    service: "Internova API",
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

router.use("/admin", adminRoutes);
router.use("/auth", authRoutes);
router.use("/companies", companyRoutes);
router.use("/exams", examRoutes);
router.use("/hr", hrRoutes);
router.use("/interviews", interviewRoutes);
router.use("/messages", messageRoutes);
router.use("/trainees", traineeRoutes);
router.use("/trainers", trainerRoutes);
router.use("/training", trainingWorkspaceRoutes);
router.use("/universities", universityRoutes);

module.exports = router;
