const examModel = require("../models/examModel");
const submissionModel = require("../models/submissionModel");
const recommendationModel = require("../models/recommendationModel");
const userModel = require("../models/userModel");

async function getExams(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    const exams = await examModel.getAllExams(user?.company_id || null);
    res.json(exams);
  } catch (error) {
    next(error);
  }
}

async function createExam(req, res, next) {
  try {
    const { title, examType, scheduledAt, durationMinutes } = req.body || {};
    const user = await userModel.getUserById(req.user.id);
    const effectiveTrainerId = req.user.id;

    if (!title || !examType || !scheduledAt || !durationMinutes || !effectiveTrainerId || !user?.company_id) {
      return res
        .status(400)
        .json({ message: "title, examType, scheduledAt, durationMinutes are required" });
    }

    const exam = await examModel.createExam({
      title,
      examType,
      scheduledAt,
      durationMinutes,
      companyId: user.company_id,
      trainerId: effectiveTrainerId,
    });

    return res.status(201).json(exam);
  } catch (error) {
    return next(error);
  }
}

async function getSubmissions(_req, res, next) {
  try {
    const submissions = await submissionModel.getAllSubmissions();
    res.json(submissions);
  } catch (error) {
    next(error);
  }
}

async function createSubmission(req, res, next) {
  try {
    const { examId, traineeId, score, aiTrack, aiDecision, summary, recommendation } = req.body || {};

    if (!examId || !traineeId || score === undefined || !aiTrack || !aiDecision) {
      return res
        .status(400)
        .json({ message: "examId, traineeId, score, aiTrack, aiDecision are required" });
    }

    const submission = await submissionModel.createSubmission({
      examId,
      traineeId,
      score,
      aiTrack,
      aiDecision,
    });

    if (recommendation && submission.company_id) {
      await recommendationModel.createRecommendation({
        traineeId: submission.trainee_id,
        companyId: submission.company_id,
        source: "ai",
        recommendationType: "exam",
        provider: "openai",
        summary: summary || null,
        recommendation,
        examId: submission.exam_id,
        examSubmissionId: submission.id,
      });
    }

    return res.status(201).json(submission);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getExams,
  createExam,
  getSubmissions,
  createSubmission,
};
