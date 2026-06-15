const crypto = require("crypto");
const assignmentModel = require("../models/assignmentModel");
const userModel = require("../models/userModel");
const trainerExamModel = require("../models/trainerExamModel");
const examInvitationModel = require("../models/examInvitationModel");
const recommendationModel = require("../models/recommendationModel");
const { analyzeExamAttemptWithAI } = require("../services/openaiExamRecommendationService");
const {
  parseQuestionOptions,
  parseTestCases,
  evaluateAttempt,
  runVisibleCodingTests,
} = require("../services/examEvaluationService");

async function getMyProfile(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    const assignment = await assignmentModel.getAssignmentByTrainee(req.user.id);
    const invitations = await examInvitationModel.getInvitationsByTrainee(req.user.id);
    res.json({ user, assignment, invitations });
  } catch (error) {
    next(error);
  }
}

async function getMyExamInvitations(req, res, next) {
  try {
    const invitations = await examInvitationModel.getInvitationsByTrainee(req.user.id);
    res.json({ invitations });
  } catch (error) {
    next(error);
  }
}

async function getAuthorizedExam(req, res, next) {
  try {
    const examId = Number(req.params.examId);
    const token = req.query.token ? String(req.query.token) : null;
    const examSessionToken = req.query.examSessionToken ? String(req.query.examSessionToken) : null;

    if (!examId) {
      return res.status(400).json({ message: "examId is required" });
    }

    const invitation = await examInvitationModel.getInvitationForTrainee({
      examId,
      traineeId: req.user.id,
    });

    if (!invitation) {
      return res.status(403).json({ message: "You are not authorized for this exam" });
    }

    if (token) {
      const tokenInvitation = await examInvitationModel.getInvitationByToken(token);
      if (!tokenInvitation || tokenInvitation.id !== invitation.id) {
        return res.status(403).json({ message: "Invalid exam link" });
      }
    }

    const [questions, attempt] = await Promise.all([
      trainerExamModel.getExamQuestions(examId),
      examInvitationModel.getAttemptByExamAndTrainee({ examId, traineeId: req.user.id }),
    ]);

    if (attempt) {
      return res.status(403).json({ message: "This exam attempt is already finished" });
    }

    let activeSessionToken = invitation.exam_session_token;

    if (!invitation.exam_started_at) {
      activeSessionToken = crypto.randomBytes(24).toString("hex");
      await examInvitationModel.startInvitationSession({
        invitationId: invitation.id,
        sessionToken: activeSessionToken,
      });
    } else if (!examSessionToken || examSessionToken !== invitation.exam_session_token) {
      return res.status(403).json({ message: "This exam was already opened and cannot be entered again" });
    } else {
      await examInvitationModel.touchInvitationOpened(invitation.id);
    }

    const safeQuestions = questions.map((question) => ({
      id: question.id,
      question_type: question.question_type,
      question_text: question.question_text,
      points: Number(question.points || 1),
      options: parseQuestionOptions(question),
      explanation: question.explanation,
      visible_test_cases: parseTestCases(question.visible_test_cases_json),
    }));

    return res.json({
      invitation: {
        ...invitation,
        exam_session_token: activeSessionToken,
      },
      attempt: null,
      questions: safeQuestions,
      examSessionToken: activeSessionToken,
    });
  } catch (error) {
    next(error);
  }
}

async function submitAuthorizedExam(req, res, next) {
  try {
    const examId = Number(req.params.examId);
    const { answers, examSessionToken } = req.body || {};

    if (!examId || !Array.isArray(answers)) {
      return res.status(400).json({ message: "examId and answers are required" });
    }

    const invitation = await examInvitationModel.getInvitationForTrainee({
      examId,
      traineeId: req.user.id,
    });

    if (!invitation) {
      return res.status(403).json({ message: "You are not authorized for this exam" });
    }

    if (!invitation.exam_session_token || invitation.exam_session_token !== examSessionToken) {
      return res.status(403).json({ message: "Invalid or expired exam session" });
    }

    const existingAttempt = await examInvitationModel.getAttemptByExamAndTrainee({
      examId,
      traineeId: req.user.id,
    });
    if (existingAttempt) {
      return res.status(409).json({ message: "This exam was already submitted", attempt: existingAttempt });
    }

    const questions = await trainerExamModel.getExamQuestions(examId);
    const grading = await evaluateAttempt({
      questions,
      answers,
      passScore: Number(invitation.pass_score || 60),
    });

    const aiAnalysis = grading.requiresManualReview
      ? null
      : await analyzeExamAttemptWithAI({
          traineeName: req.user.full_name || `Trainee ${req.user.id}`,
          score: grading.score,
          questions,
          answers,
          autoGradedAnswers: grading.autoGradedAnswers,
        });

    const attempt = await examInvitationModel.createAttempt({
      examId,
      traineeId: req.user.id,
      invitationId: invitation.id,
      answers,
      score: grading.score,
      autoEarnedPoints: grading.stats.autoEarnedPoints,
      autoTotalPoints: grading.stats.autoTotalPoints,
      manualTotalPoints: grading.stats.manualReviewPoints,
      status: grading.status,
      recommendation: aiAnalysis?.recommendation || null,
      recommendationSummary: aiAnalysis?.summary || null,
    });

    await examInvitationModel.clearInvitationSession(invitation.id);

    if (invitation.company_id && aiAnalysis?.recommendation) {
      await recommendationModel.createRecommendation({
        traineeId: req.user.id,
        companyId: invitation.company_id,
        source: "ai",
        recommendationType: "exam",
        provider: aiAnalysis.source || null,
        summary: aiAnalysis.summary || null,
        recommendation: aiAnalysis.recommendation,
        examId,
        examInvitationId: invitation.id,
      });
    }

    return res.status(201).json({
      attempt,
      stats: grading.stats,
      analysis: aiAnalysis,
    });
  } catch (error) {
    next(error);
  }
}

async function runCodingQuestionTests(req, res, next) {
  try {
    const examId = Number(req.params.examId);
    const questionId = Number(req.params.questionId);
    const { sourceCode, examSessionToken } = req.body || {};

    if (!examId || !questionId || !String(sourceCode || "").trim()) {
      return res.status(400).json({ message: "examId, questionId, and sourceCode are required" });
    }

    const invitation = await examInvitationModel.getInvitationForTrainee({
      examId,
      traineeId: req.user.id,
    });

    if (!invitation) {
      return res.status(403).json({ message: "You are not authorized for this exam" });
    }

    if (!invitation.exam_session_token || invitation.exam_session_token !== examSessionToken) {
      return res.status(403).json({ message: "Invalid or expired exam session" });
    }

    const existingAttempt = await examInvitationModel.getAttemptByExamAndTrainee({
      examId,
      traineeId: req.user.id,
    });
    if (existingAttempt) {
      return res.status(409).json({ message: "This exam was already submitted", attempt: existingAttempt });
    }

    const questions = await trainerExamModel.getExamQuestions(examId);
    const question = questions.find((item) => Number(item.id) === questionId);

    if (!question || question.question_type !== "coding") {
      return res.status(404).json({ message: "Coding question not found" });
    }

    const results = await runVisibleCodingTests(question, sourceCode);
    return res.json({ results });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getMyProfile,
  getMyExamInvitations,
  getAuthorizedExam,
  submitAuthorizedExam,
  runCodingQuestionTests,
};
