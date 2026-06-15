const assignmentModel = require("../models/assignmentModel");
const userModel = require("../models/userModel");
const trainerExamModel = require("../models/trainerExamModel");
const progressModel = require("../models/progressModel");
const recommendationModel = require("../models/recommendationModel");
const examInvitationModel = require("../models/examInvitationModel");
const { MANUAL_REVIEW_TYPES, parseQuestionOptions, evaluateAttempt } = require("../services/examEvaluationService");
const { analyzeExamAttemptWithAI } = require("../services/openaiExamRecommendationService");

function tryParseJson(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch (_error) {
    return fallback;
  }
}

function normalizeTopics(topics) {
  if (Array.isArray(topics)) {
    return topics.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(topics || "")
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function ensureExamManager(user, res) {
  if (!user?.can_manage_company_exam) {
    res.status(403).json({ message: "You are not allowed to manage the company exam" });
    return false;
  }
  return true;
}

function ensureExamReviewer(user, res) {
  if (!user?.can_review_company_exam) {
    res.status(403).json({ message: "You are not allowed to review company exams" });
    return false;
  }
  return true;
}

async function getTrainerDashboard(_req, res, next) {
  try {
    const user = await userModel.getUserById(_req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "User is not linked to a company" });
    }

    const [trainers, assignments] = await Promise.all([
      userModel.getUsersByRoleAndCompany("trainer", user.company_id),
      assignmentModel.getAssignmentsByCompany(user.company_id),
    ]);

    res.json({ trainers, assignments });
  } catch (error) {
    next(error);
  }
}

async function getMyTrainees(req, res, next) {
  try {
    const trainees = await assignmentModel.getAssignmentsByTrainer(req.user.id);
    res.json({ trainees });
  } catch (error) {
    next(error);
  }
}

async function getReviewableExamAttempts(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "Trainer is not linked to a company" });
    }
    if (!ensureExamReviewer(user, res)) return;

    const attempts = await examInvitationModel.getUnderReviewAttemptsByTrainer({
      trainerId: req.user.id,
      companyId: user.company_id,
    });

    return res.json({ attempts });
  } catch (error) {
    return next(error);
  }
}

async function getReviewableExamAttemptDetails(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "Trainer is not linked to a company" });
    }
    if (!ensureExamReviewer(user, res)) return;

    const attemptId = Number(req.params.attemptId);
    const attempt = await examInvitationModel.getAttemptForTrainerReview({
      attemptId,
      trainerId: req.user.id,
      companyId: user.company_id,
    });

    if (!attempt) {
      return res.status(404).json({ message: "Under-review attempt not found" });
    }

    const [questions, manualReviews] = await Promise.all([
      trainerExamModel.getExamQuestions(attempt.exam_id),
      examInvitationModel.getManualReviewsByAttempt(attemptId),
    ]);

    const answersByQuestion = new Map((attempt.answers || []).map((item) => [Number(item.questionId), item.answer || ""]));
    const reviewsByQuestion = new Map(manualReviews.map((item) => [Number(item.question_id), item]));

    const manualQuestions = questions
      .filter((question) => MANUAL_REVIEW_TYPES.has(question.question_type))
      .map((question) => ({
        id: question.id,
        question_type: question.question_type,
        question_text: question.question_text,
        points: Number(question.points || 1),
        options: parseQuestionOptions(question),
        explanation: question.explanation || "",
        answer: answersByQuestion.get(Number(question.id)) || "",
        review: reviewsByQuestion.get(Number(question.id)) || null,
      }));

    return res.json({
      attempt,
      manualQuestions,
    });
  } catch (error) {
    return next(error);
  }
}

async function submitExamAttemptReview(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "Trainer is not linked to a company" });
    }
    if (!ensureExamReviewer(user, res)) return;

    const attemptId = Number(req.params.attemptId);
    const { reviews } = req.body || {};

    if (!attemptId || !Array.isArray(reviews) || !reviews.length) {
      return res.status(400).json({ message: "attemptId and reviews are required" });
    }

    const attempt = await examInvitationModel.getAttemptForTrainerReview({
      attemptId,
      trainerId: req.user.id,
      companyId: user.company_id,
    });

    if (!attempt) {
      return res.status(404).json({ message: "Under-review attempt not found" });
    }

    const questions = await trainerExamModel.getExamQuestions(attempt.exam_id);
    const manualQuestions = questions.filter((question) => MANUAL_REVIEW_TYPES.has(question.question_type));
    const questionMap = new Map(manualQuestions.map((question) => [Number(question.id), question]));

    let awardedManualPoints = 0;

    for (const reviewItem of reviews) {
      const questionId = Number(reviewItem.questionId);
      const question = questionMap.get(questionId);
      if (!question) {
        return res.status(400).json({ message: `Question ${questionId} is not reviewable` });
      }

      const maxPoints = Math.max(Number(question.points || 1), 1);
      const awardedPoints = Number(reviewItem.awardedPoints);
      if (!Number.isFinite(awardedPoints) || awardedPoints < 0 || awardedPoints > maxPoints) {
        return res.status(400).json({ message: `Question ${questionId} points must be between 0 and ${maxPoints}` });
      }

      awardedManualPoints += awardedPoints;
      await examInvitationModel.upsertManualReview({
        attemptId,
        questionId,
        trainerId: req.user.id,
        awardedPoints,
        feedback: reviewItem.feedback ? String(reviewItem.feedback).trim() : null,
      });
    }

    const totalPoints = Number(attempt.auto_total_points || 0) + Number(attempt.manual_total_points || 0);
    const earnedPoints = Number(attempt.auto_earned_points || 0) + awardedManualPoints;
    const finalScore = totalPoints ? Number(((earnedPoints / totalPoints) * 100).toFixed(2)) : 0;
    const finalStatus = finalScore >= Number(attempt.pass_score || 60) ? "passed" : "failed";
    const autoEvaluation = await evaluateAttempt({
      questions,
      answers: attempt.answers || [],
      passScore: Number(attempt.pass_score || 60),
    });
    const aiAnalysis = await analyzeExamAttemptWithAI({
      traineeName: attempt.trainee_name || `Trainee ${attempt.trainee_id}`,
      score: autoEvaluation.score,
      questions,
      answers: attempt.answers || [],
      autoGradedAnswers: autoEvaluation.autoGradedAnswers,
    });

    const updatedAttempt = await examInvitationModel.finalizeAttemptReview({
      attemptId,
      score: finalScore,
      status: finalStatus,
      trainerId: req.user.id,
      recommendation: aiAnalysis?.recommendation || null,
      recommendationSummary: aiAnalysis?.summary || null,
    });

    if (attempt.invitation_id && user.company_id && aiAnalysis?.recommendation) {
      await recommendationModel.deleteExamRecommendationsByInvitation(attempt.invitation_id);
      await recommendationModel.createRecommendation({
        traineeId: attempt.trainee_id,
        companyId: user.company_id,
        source: "ai",
        recommendationType: "exam",
        provider: aiAnalysis.source || null,
        summary: aiAnalysis.summary || null,
        recommendation: aiAnalysis.recommendation,
        examId: attempt.exam_id,
        examInvitationId: attempt.invitation_id,
      });
    }

    return res.json({
      attempt: updatedAttempt,
      stats: {
        autoEarnedPoints: Number(attempt.auto_earned_points || 0),
        manualAwardedPoints: awardedManualPoints,
        totalPoints,
      },
      analysis: aiAnalysis,
    });
  } catch (error) {
    return next(error);
  }
}

async function getCompanyExams(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "User is not linked to a company" });
    }
    if (!ensureExamManager(user, res)) return;

    let exams = await trainerExamModel.getCompanyExams(user.company_id);

    // Auto-bootstrap a single empty company exam so trainer can start adding questions directly.
    if (!exams.length) {
      const now = new Date();
      const scheduledAt = now.toISOString().slice(0, 19).replace("T", " ");
      try {
        await trainerExamModel.createCompanyExam({
          title: "Company Exam",
          examType: "coding",
          scheduledAt,
          durationMinutes: 60,
          overviewText: null,
          topics: [],
          allowBackNavigation: true,
          companyId: user.company_id,
          trainerId: req.user.id,
        });
      } catch (error) {
        // If another request created it first, continue and fetch latest.
        if (error.code !== "COMPANY_EXAM_EXISTS") {
          throw error;
        }
      }

      exams = await trainerExamModel.getCompanyExams(user.company_id);
    }

    return res.json({ exams });
  } catch (error) {
    return next(error);
  }
}

async function createCompanyExam(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "User is not linked to a company" });
    }
    if (!ensureExamManager(user, res)) return;

    const { title, examType, scheduledAt, durationMinutes, overviewText, topics, allowBackNavigation } = req.body || {};
    if (!title || !examType || !scheduledAt || !durationMinutes) {
      return res.status(400).json({
        message: "title, examType, scheduledAt, durationMinutes are required",
      });
    }

    const exam = await trainerExamModel.createCompanyExam({
      title,
      examType,
      scheduledAt,
      durationMinutes: Number(durationMinutes),
      overviewText: overviewText ? String(overviewText).trim() : null,
      topics: normalizeTopics(topics),
      allowBackNavigation: allowBackNavigation !== false,
      companyId: user.company_id,
      trainerId: req.user.id,
    });

    return res.status(201).json(exam);
  } catch (error) {
    return next(error);
  }
}

async function updateCompanyExam(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!ensureExamManager(user, res)) return;
    const examId = Number(req.params.examId);
    const exam = await trainerExamModel.getExamById(examId);

    if (!user?.company_id || !exam || exam.company_id !== user.company_id) {
      return res.status(404).json({ message: "Exam not found for your company" });
    }

    const { title, examType, scheduledAt, durationMinutes, overviewText, topics, allowBackNavigation } = req.body || {};
    if (!title || !examType || !scheduledAt || !durationMinutes) {
      return res.status(400).json({
        message: "title, examType, scheduledAt, durationMinutes are required",
      });
    }

    const updated = await trainerExamModel.updateCompanyExam({
      examId,
      title,
      examType,
      scheduledAt,
      durationMinutes: Number(durationMinutes),
      overviewText: overviewText ? String(overviewText).trim() : null,
      topics: normalizeTopics(topics),
      allowBackNavigation: allowBackNavigation !== false,
    });

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

async function getExamQuestions(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!ensureExamManager(user, res)) return;
    const examId = Number(req.params.examId);
    const exam = await trainerExamModel.getExamById(examId);

    if (!user?.company_id || !exam || exam.company_id !== user.company_id) {
      return res.status(404).json({ message: "Exam not found for your company" });
    }

    const questions = await trainerExamModel.getExamQuestions(examId);
    return res.json({ questions });
  } catch (error) {
    return next(error);
  }
}

async function createExamQuestion(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!ensureExamManager(user, res)) return;
    const examId = Number(req.params.examId);
    const exam = await trainerExamModel.getExamById(examId);

    if (!user?.company_id || !exam || exam.company_id !== user.company_id) {
      return res.status(404).json({ message: "Exam not found for your company" });
    }

    const {
      questionType,
      questionText,
      points,
      options,
      correctAnswer,
      explanation,
      visibleTestCases,
      hiddenTestCases,
    } = req.body || {};

    if (!questionType || !questionText) {
      return res.status(400).json({ message: "questionType and questionText are required" });
    }

    const question = await trainerExamModel.createExamQuestion({
      examId,
      questionType,
      questionText,
      points: Math.max(Number(points || 1), 1),
      optionsJson: JSON.stringify(tryParseJson(options, null)),
      correctAnswerText: correctAnswer || null,
      explanation: explanation || null,
      visibleTestCasesJson: JSON.stringify(tryParseJson(visibleTestCases, null)),
      hiddenTestCasesJson: JSON.stringify(tryParseJson(hiddenTestCases, null)),
      trainerId: req.user.id,
    });

    return res.status(201).json(question);
  } catch (error) {
    return next(error);
  }
}

async function updateExamQuestion(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!ensureExamManager(user, res)) return;
    const questionId = Number(req.params.questionId);
    const question = await trainerExamModel.getQuestionById(questionId);
    if (!question) {
      return res.status(404).json({ message: "Question not found" });
    }

    const exam = await trainerExamModel.getExamById(question.exam_id);
    if (!user?.company_id || !exam || exam.company_id !== user.company_id) {
      return res.status(403).json({ message: "Forbidden for this company" });
    }

    const {
      questionType,
      questionText,
      points,
      options,
      correctAnswer,
      explanation,
      visibleTestCases,
      hiddenTestCases,
    } = req.body || {};

    if (!questionType || !questionText) {
      return res.status(400).json({ message: "questionType and questionText are required" });
    }

    const updated = await trainerExamModel.updateExamQuestion({
      questionId,
      questionType,
      questionText,
      points: Math.max(Number(points || 1), 1),
      optionsJson: JSON.stringify(tryParseJson(options, null)),
      correctAnswerText: correctAnswer || null,
      explanation: explanation || null,
      visibleTestCasesJson: JSON.stringify(tryParseJson(visibleTestCases, null)),
      hiddenTestCasesJson: JSON.stringify(tryParseJson(hiddenTestCases, null)),
    });

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

async function deleteExamQuestion(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!ensureExamManager(user, res)) return;
    const questionId = Number(req.params.questionId);
    const question = await trainerExamModel.getQuestionById(questionId);
    if (!question) {
      return res.status(404).json({ message: "Question not found" });
    }

    const exam = await trainerExamModel.getExamById(question.exam_id);
    if (!user?.company_id || !exam || exam.company_id !== user.company_id) {
      return res.status(403).json({ message: "Forbidden for this company" });
    }

    await trainerExamModel.deleteExamQuestion(questionId);
    return res.json({ message: "Question deleted" });
  } catch (error) {
    return next(error);
  }
}

async function upsertMyTraineeProgress(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "Trainer is not linked to a company" });
    }

    const { traineeId, trainingHours, trainerEvaluation, recommendation, summary } = req.body || {};
    if (!traineeId || trainingHours === undefined) {
      return res.status(400).json({ message: "traineeId and trainingHours are required" });
    }

    const progress = await progressModel.upsertTraineeProgress({
      traineeId: Number(traineeId),
      trainerId: req.user.id,
      companyId: user.company_id,
      trainingHours: Number(trainingHours),
      trainerEvaluation: trainerEvaluation || null,
    });

    if (recommendation) {
      await recommendationModel.createRecommendation({
        traineeId: Number(traineeId),
        companyId: user.company_id,
        source: "trainer",
        recommendationType: "progress",
        provider: "trainer",
        summary: summary || null,
        recommendation,
        trainerId: req.user.id,
      });
    }

    return res.status(201).json(progress);
  } catch (error) {
    return next(error);
  }
}

async function getCompanyProgress(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user?.company_id) {
      return res.status(400).json({ message: "User is not linked to a company" });
    }

    const progress = await progressModel.getProgressByCompany(user.company_id);
    return res.json({ progress });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getTrainerDashboard,
  getMyTrainees,
  getReviewableExamAttempts,
  getReviewableExamAttemptDetails,
  submitExamAttemptReview,
  getCompanyExams,
  createCompanyExam,
  updateCompanyExam,
  getExamQuestions,
  createExamQuestion,
  updateExamQuestion,
  deleteExamQuestion,
  upsertMyTraineeProgress,
  getCompanyProgress,
};
