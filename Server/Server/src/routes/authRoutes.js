const express = require("express");
const authController = require("../controllers/authController");
const { requireAuth } = require("../middlewares/authMiddleware");

const router = express.Router();

router.post("/signup", authController.signupAccount);
router.post("/login", authController.login);
router.post("/google", authController.googleAuth);
router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);
router.get("/me", requireAuth, authController.getMe);
router.put("/me", requireAuth, authController.updateMe);
router.post("/change-password", requireAuth, authController.changeMyPassword);

module.exports = router;
