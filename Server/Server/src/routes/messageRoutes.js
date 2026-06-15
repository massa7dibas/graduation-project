const express = require("express");
const messageController = require("../controllers/messageController");
const { requireAuth, requireRole } = require("../middlewares/authMiddleware");
const { uploadChatAttachments } = require("../middlewares/uploadMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("admin", "hr", "university", "trainer", "trainee"));
router.get("/bootstrap", messageController.getMessagesBootstrap);
router.post("/conversations/direct", messageController.createDirectConversation);
router.post("/contracts/:contractId/conversation", messageController.createOrGetContractConversation);
router.get("/conversations/:conversationId/messages", messageController.getConversationMessages);
router.post(
  "/conversations/:conversationId/messages",
  uploadChatAttachments.array("attachments", 10),
  messageController.sendConversationMessage
);
router.post("/conversations/:conversationId/read", messageController.markConversationRead);
router.delete(
  "/conversations/:conversationId/messages/:messageId",
  messageController.deleteConversationMessage
);
router.post(
  "/conversations/:conversationId/messages/:messageId/reaction",
  messageController.setMessageReaction
);
router.delete(
  "/conversations/:conversationId/messages/:messageId/reaction",
  messageController.clearMessageReaction
);

module.exports = router;
