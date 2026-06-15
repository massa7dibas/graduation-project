const fs = require("fs");
const path = require("path");
const multer = require("multer");

const cvsDir = path.join(process.cwd(), "uploads", "cvs");
const interviewRecordingsDir = path.join(process.cwd(), "uploads", "interviews");
const contractAttachmentsDir = path.join(process.cwd(), "uploads", "contract-attachments");
const chatAttachmentsDir = path.join(process.cwd(), "uploads", "chat-attachments");
const trainingTaskFilesDir = path.join(process.cwd(), "uploads", "training-task-files");
const trainingResourceFilesDir = path.join(process.cwd(), "uploads", "training-resource-files");
const trainingMeetingRecordingsDir = path.join(process.cwd(), "uploads", "training-meeting-recordings");
fs.mkdirSync(cvsDir, { recursive: true });
fs.mkdirSync(interviewRecordingsDir, { recursive: true });
fs.mkdirSync(contractAttachmentsDir, { recursive: true });
fs.mkdirSync(chatAttachmentsDir, { recursive: true });
fs.mkdirSync(trainingTaskFilesDir, { recursive: true });
fs.mkdirSync(trainingResourceFilesDir, { recursive: true });
fs.mkdirSync(trainingMeetingRecordingsDir, { recursive: true });

function normalizeOriginalName(file) {
  const rawName = String(file?.originalname || "");
  if (!rawName) {
    return "";
  }

  try {
    const decoded = Buffer.from(rawName, "latin1").toString("utf8");
    const looksDecoded = decoded.includes("\uFFFD") === false;
    const nextName = looksDecoded ? decoded : rawName;
    if (file) {
      file.originalname = nextName;
    }
    return nextName;
  } catch (_error) {
    return rawName;
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, cvsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(normalizeOriginalName(file)).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  normalizeOriginalName(file);
  const allowed = [".pdf", ".doc", ".docx"];
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!allowed.includes(ext)) {
    return cb(new Error("CV must be a PDF, DOC, or DOCX file"));
  }

  return cb(null, true);
}

const uploadCv = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

const interviewRecordingStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, interviewRecordingsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(normalizeOriginalName(file)).toLowerCase() || ".webm";
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const uploadInterviewRecording = multer({
  storage: interviewRecordingStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

const contractAttachmentStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, contractAttachmentsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(normalizeOriginalName(file)).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

function contractAttachmentFilter(_req, file, cb) {
  normalizeOriginalName(file);
  const allowed = [
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".png",
    ".jpg",
    ".jpeg",
  ];
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!allowed.includes(ext)) {
    return cb(
      new Error(
        "Contract attachments must be PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, PNG, JPG, or JPEG files"
      )
    );
  }

  return cb(null, true);
}

const uploadContractAttachments = multer({
  storage: contractAttachmentStorage,
  fileFilter: contractAttachmentFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 5,
  },
});

const chatAttachmentStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, chatAttachmentsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(normalizeOriginalName(file)).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

function chatAttachmentFilter(_req, file, cb) {
  normalizeOriginalName(file);
  const allowed = [
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".mp4",
    ".mov",
    ".avi",
    ".mkv",
    ".webm",
    ".wav",
    ".m4a",
    ".aac",
    ".mp3",
    ".ogg",
    ".opus",
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".txt",
    ".zip",
    ".rar",
  ];
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!allowed.includes(ext)) {
    return cb(
      new Error(
        "Chat attachments must be image, video, audio, document, text, or archive files"
      )
    );
  }

  return cb(null, true);
}

const uploadChatAttachments = multer({
  storage: chatAttachmentStorage,
  fileFilter: chatAttachmentFilter,
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 10,
  },
});

const trainingFileExtensions = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".mp4",
  ".mov",
  ".avi",
  ".mkv",
  ".webm",
  ".wav",
  ".mp3",
  ".m4a",
  ".aac",
  ".ogg",
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".txt",
  ".zip",
  ".rar",
  ".md",
  ".csv",
  ".json",
];

function trainingFileFilter(_req, file, cb) {
  normalizeOriginalName(file);
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!trainingFileExtensions.includes(ext)) {
    return cb(
      new Error(
        "Training attachments must be image, video, document, text, archive, or data files"
      )
    );
  }

  return cb(null, true);
}

function makeTrainingStorage(destinationDir) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, destinationDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(normalizeOriginalName(file)).toLowerCase();
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  });
}

const uploadTrainingTaskAttachments = multer({
  storage: makeTrainingStorage(trainingTaskFilesDir),
  fileFilter: trainingFileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 10,
  },
});

const uploadTrainingResourceFiles = multer({
  storage: makeTrainingStorage(trainingResourceFilesDir),
  fileFilter: trainingFileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 10,
  },
});

const uploadTrainingMeetingRecordings = multer({
  storage: makeTrainingStorage(trainingMeetingRecordingsDir),
  fileFilter: trainingFileFilter,
  limits: {
    fileSize: 500 * 1024 * 1024,
    files: 4,
  },
});

module.exports = {
  uploadCv,
  uploadInterviewRecording,
  uploadContractAttachments,
  uploadChatAttachments,
  uploadTrainingTaskAttachments,
  uploadTrainingResourceFiles,
  uploadTrainingMeetingRecordings,
};
