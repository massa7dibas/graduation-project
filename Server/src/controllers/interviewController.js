const interviewInvitationModel = require("../models/interviewInvitationModel");
const interviewCodeModel = require("../models/interviewCodeModel");
const interviewRecordingModel = require("../models/interviewRecordingModel");
const recommendationModel = require("../models/recommendationModel");
const userModel = require("../models/userModel");
const { executeCode } = require("../services/codeExecutionService");
const {
  transcribeInterviewRecording,
  analyzeInterviewTranscript,
} = require("../services/openaiInterviewAnalysisService");

async function getMyInterviews(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user || !["trainer", "trainee"].includes(user.role)) {
      return res.status(403).json({ message: "Forbidden for this role" });
    }

    const interviews = await interviewInvitationModel.getInterviewsForUser(user);
    return res.json({ interviews });
  } catch (error) {
    return next(error);
  }
}

async function getAuthorizedInterviewRoom(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");
    if (!roomName || !token) {
      return res.status(400).json({ message: "roomName and token are required" });
    }

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    return res.json({
      interview,
      jitsiDomain: process.env.JITSI_DOMAIN || "meet.jit.si",
    });
  } catch (error) {
    return next(error);
  }
}

async function getInterviewLiveCode(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");
    if (!roomName || !token) {
      return res.status(400).json({ message: "roomName and token are required" });
    }

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    const liveCode = await interviewCodeModel.getOrCreateLiveCode(interview.id);
    return res.json({ liveCode });
  } catch (error) {
    return next(error);
  }
}

async function updateInterviewLiveCode(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");
    const { language, content, stdinText } = req.body || {};

    if (!roomName || !token || !language || content === undefined) {
      return res.status(400).json({ message: "roomName, token, language, and content are required" });
    }

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    await interviewCodeModel.updateLiveCode({
      interviewId: interview.id,
      language: String(language).trim(),
      content: String(content),
      updatedByUserId: req.user.id,
    });

    const liveCode = await interviewCodeModel.updateLiveCodeStdin({
      interviewId: interview.id,
      stdinText: String(stdinText || ""),
      updatedByUserId: req.user.id,
    });

    return res.json({ liveCode });
  } catch (error) {
    return next(error);
  }
}

async function runInterviewLiveCode(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");
    const { language, content, stdinText } = req.body || {};

    if (!roomName || !token || !language || content === undefined) {
      return res.status(400).json({ message: "roomName, token, language, and content are required" });
    }

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    await interviewCodeModel.updateLiveCode({
      interviewId: interview.id,
      language: String(language).trim(),
      content: String(content),
      updatedByUserId: req.user.id,
    });

    await interviewCodeModel.updateLiveCodeStdin({
      interviewId: interview.id,
      stdinText: String(stdinText || ""),
      updatedByUserId: req.user.id,
    });

    const result = await executeCode({
      sourceCode: String(content),
      language: String(language).trim(),
      stdinText: String(stdinText || ""),
    });

    const liveCode = await interviewCodeModel.saveExecutionResult({
      interviewId: interview.id,
      stdout: result.stdout,
      stderr: result.stderr,
      compileOutput: result.compileOutput,
      status: result.status,
      updatedByUserId: req.user.id,
    });

    return res.json({ liveCode });
  } catch (error) {
    return next(error);
  }
}

async function startInterviewRecording(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    if (req.user.id !== interview.trainer_id) {
      return res.status(403).json({ message: "Only the assigned trainer can start recording" });
    }

    await interviewRecordingModel.updateInterviewRecording({
      interviewId: interview.id,
      recordingStatus: "recording",
      recordingStartedAt: new Date(),
    });

    return res.json({ message: "Recording started" });
  } catch (error) {
    return next(error);
  }
}

async function uploadInterviewRecording(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    if (req.user.id !== interview.trainer_id) {
      return res.status(403).json({ message: "Only the assigned trainer can stop recording" });
    }

    if (!req.file) {
      return res.status(400).json({ message: "Recording file is required" });
    }

    const relativePath = `/uploads/interviews/${req.file.filename}`;

    await interviewRecordingModel.updateInterviewRecording({
      interviewId: interview.id,
      recordingPath: relativePath,
      recordingStatus: "processing",
      recordingStoppedAt: new Date(),
    });

    const transcript = await transcribeInterviewRecording(req.file.path);
    const analysis = await analyzeInterviewTranscript({
      transcript,
      traineeName: interview.trainee_name,
      trainerName: interview.trainer_name,
      notes: interview.notes,
    });

    const summary = [
      analysis.summary,
      `Strengths: ${analysis.strengths}`,
      `Weaknesses: ${analysis.weaknesses}`,
      `Suggested track: ${analysis.suggested_track}`,
    ]
      .filter(Boolean)
      .join("\n");

    await interviewRecordingModel.updateInterviewRecording({
      interviewId: interview.id,
      recordingStatus: "completed",
      recordingTranscript: transcript,
      recordingSummary: summary,
    });

    const recommendation = await recommendationModel.createRecommendation({
      traineeId: interview.trainee_id,
      companyId: interview.company_id,
      source: "ai",
      recommendationType: "interview",
      provider: "openai",
      summary,
      recommendation: analysis.recommendation,
      interviewInvitationId: interview.id,
      trainerId: interview.trainer_id,
    });

    return res.json({
      message: "Recording uploaded and analyzed",
      recommendation,
      transcript,
      analysis,
    });
  } catch (error) {
    return next(error);
  }
}

async function submitManualInterviewRecommendation(req, res, next) {
  try {
    const roomName = String(req.params.roomName || "");
    const token = String(req.query.token || "");
    const { recommendation, summary } = req.body || {};

    if (!recommendation) {
      return res.status(400).json({ message: "recommendation is required" });
    }

    const interview = await interviewInvitationModel.getAuthorizedInterview({
      roomName,
      token,
      userId: req.user.id,
    });

    if (!interview) {
      return res.status(403).json({ message: "You are not authorized for this interview" });
    }

    if (req.user.id !== interview.trainer_id) {
      return res.status(403).json({ message: "Only the assigned trainer can submit manual recommendation" });
    }

    const saved = await recommendationModel.createRecommendation({
      traineeId: interview.trainee_id,
      companyId: interview.company_id,
      source: "trainer",
      recommendationType: "interview",
      provider: "trainer",
      summary: summary ? String(summary).trim() : null,
      recommendation: String(recommendation).trim(),
      interviewInvitationId: interview.id,
      trainerId: interview.trainer_id,
    });

    return res.status(201).json({ recommendation: saved });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getMyInterviews,
  getAuthorizedInterviewRoom,
  getInterviewLiveCode,
  updateInterviewLiveCode,
  runInterviewLiveCode,
  startInterviewRecording,
  uploadInterviewRecording,
  submitManualInterviewRecommendation,
};
