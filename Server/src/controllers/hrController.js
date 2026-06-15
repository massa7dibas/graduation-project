const assignmentModel = require("../models/assignmentModel");
const submissionModel = require("../models/submissionModel");
const userModel = require("../models/userModel");
const companyModel = require("../models/companyModel");
const membershipRequestModel = require("../models/membershipRequestModel");
const recommendationModel = require("../models/recommendationModel");
const progressModel = require("../models/progressModel");
const trainerExamModel = require("../models/trainerExamModel");
const examInvitationModel = require("../models/examInvitationModel");
const interviewInvitationModel = require("../models/interviewInvitationModel");
const universityModel = require("../models/universityModel");
const messageModel = require("../models/messageModel");
const trainingReportModel = require("../models/trainingReportModel");
const { sendExamInvitationEmail, sendInterviewInvitationEmail } = require("../services/emailService");
const { emitToConversation } = require("../services/socketService");
const bcrypt = require("bcryptjs");

async function getHrDashboard(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const [submissions, trainees, trainers, assignments, pendingMembershipRequests, exams] = await Promise.all([
      submissionModel.getAllSubmissions(),
      userModel.getTraineesForHrCompany(hrUser.company_id),
      userModel.getUsersByRoleAndCompany("trainer", hrUser.company_id),
      assignmentModel.getAssignmentsByCompany(hrUser.company_id),
      membershipRequestModel.getRequestsForCompanyCreator(req.user.id),
      trainerExamModel.getCompanyExams(hrUser.company_id),
    ]);
    const [applications, pendingApplications] = await Promise.all([
      companyModel.getApplicationsByCompany(hrUser.company_id),
      companyModel.getPendingApplicationsByCompany(hrUser.company_id),
    ]);
    const [companyAccess, pendingContractRequests, finalReportQuestions, finalReports] = await Promise.all([
      companyModel.getCompanyAccessStatus(hrUser.company_id),
      universityModel.getPendingContractsByCompanyId(hrUser.company_id),
      trainingReportModel.getFinalReportQuestionsByCompany(hrUser.company_id),
      trainingReportModel.getCompanyFinalReports(hrUser.company_id),
    ]);

    res.json({
      submissions,
      trainees,
      trainers,
      assignments,
      pendingMembershipRequests,
      exams,
      applications,
      pendingApplications,
      companyAccess,
      pendingContractRequests,
      reportSettings: {
        requiredTrainingHours: Number(companyAccess?.required_training_hours || 0),
        finalReportQuestions,
      },
      finalReports,
    });
  } catch (error) {
    next(error);
  }
}

async function assignTrainee(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const { traineeId, trainerId, track } = req.body || {};

    if (!traineeId || !trainerId || !track) {
      return res.status(400).json({ message: "traineeId, trainerId, track are required" });
    }

    const [trainee, trainer] = await Promise.all([
      userModel.getUserById(Number(traineeId)),
      userModel.getUserById(Number(trainerId)),
    ]);

    if (!trainee || trainee.role !== "trainee") {
      return res.status(400).json({ message: "Invalid traineeId" });
    }

    if (!trainer || trainer.role !== "trainer" || trainer.company_id !== hrUser.company_id) {
      return res.status(400).json({ message: "Invalid trainerId for your company" });
    }

    if (trainee.company_id !== hrUser.company_id) {
      return res.status(400).json({ message: "Trainee is not in your company" });
    }

    const assignment = await assignmentModel.createAssignment({
      traineeId,
      trainerId,
      hrId: req.user.id,
      track,
    });

    return res.status(201).json(assignment);
  } catch (error) {
    return next(error);
  }
}

async function createTrainer(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const { fullName, email, password } = req.body || {};
    if (!fullName || !email || !password) {
      return res.status(400).json({ message: "fullName, email, password are required" });
    }

    const existing = await userModel.findUserAuthByEmail(email);
    if (existing) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const trainer = await userModel.createUser({
      fullName,
      email,
      role: "trainer",
      passwordHash,
      companyId: hrUser.company_id,
    });

    return res.status(201).json(trainer);
  } catch (error) {
    return next(error);
  }
}

async function promoteTrainee(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const { traineeId } = req.body || {};
    if (!traineeId) {
      return res.status(400).json({ message: "traineeId is required" });
    }

    const trainee = await userModel.getUserById(Number(traineeId));
    if (!trainee || trainee.role !== "trainee") {
      return res.status(404).json({ message: "Trainee not found" });
    }

    if (trainee.company_id && trainee.company_id !== hrUser.company_id) {
      return res.status(403).json({ message: "You can promote trainees in your company only" });
    }

    const trainer = await userModel.promoteTraineeToTrainer({
      traineeId: Number(traineeId),
      companyId: hrUser.company_id,
    });

    if (!trainer) {
      return res.status(404).json({ message: "Trainee not found" });
    }

    return res.status(200).json(trainer);
  } catch (error) {
    return next(error);
  }
}

async function reviewMembershipRequest(req, res, next) {
  try {
    const requestId = Number(req.params.requestId);
    const { decision } = req.body || {};

    if (!requestId || !["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Valid requestId and decision are required" });
    }

    const request = await membershipRequestModel.getRequestById(requestId);
    if (!request || request.status !== "pending") {
      return res.status(404).json({ message: "Pending request not found" });
    }

    const company = await companyModel.getCompanyById(request.company_id);
    if (!company || company.created_by_hr_user_id !== req.user.id) {
      return res.status(403).json({ message: "Only company creator HR can review this request" });
    }

    await membershipRequestModel.reviewRequest({
      requestId,
      decision,
      hrUserId: req.user.id,
    });

    if (decision === "approved") {
      await userModel.updateUserStatusAndCompany({
        id: request.user_id,
        status: "active",
        companyId: request.company_id,
        role: request.requested_role,
      });
    }

    return res.json({ message: `Request ${decision}` });
  } catch (error) {
    return next(error);
  }
}

async function getCompanyRecommendations(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const recommendations = await recommendationModel.getRecommendationsByCompany(hrUser.company_id);
    return res.json({ recommendations });
  } catch (error) {
    return next(error);
  }
}

async function getCompanyProgress(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const [progress, company] = await Promise.all([
      progressModel.getProgressByCompany(hrUser.company_id),
      companyModel.getCompanyById(hrUser.company_id),
    ]);
    return res.json({
      progress,
      requiredTrainingHours: Number(company?.required_training_hours || 0),
    });
  } catch (error) {
    return next(error);
  }
}

async function updateReportSettings(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const requiredTrainingHours = Number(req.body?.requiredTrainingHours);
    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const questions = rawQuestions
      .map((item) => String(item || "").trim())
      .filter(Boolean);

    if (!Number.isFinite(requiredTrainingHours) || requiredTrainingHours <= 0) {
      return res.status(400).json({ message: "requiredTrainingHours must be a positive number" });
    }
    if (questions.length === 0) {
      return res.status(400).json({ message: "At least one final report question is required" });
    }

    const [company, finalReportQuestions] = await Promise.all([
      companyModel.updateCompanyRequiredTrainingHours({
        companyId: hrUser.company_id,
        requiredTrainingHours,
      }),
      trainingReportModel.replaceFinalReportQuestions({
        companyId: hrUser.company_id,
        questions,
      }),
    ]);

    return res.json({
      message: "Final report settings updated successfully",
      reportSettings: {
        requiredTrainingHours: Number(company.required_training_hours || 0),
        finalReportQuestions,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function markFinalReportViewed(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const traineeId = Number(req.params.traineeId);
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }
    const trainee = await userModel.getUserById(traineeId);
    if (!trainee || Number(trainee.company_id) !== Number(hrUser.company_id)) {
      return res.status(404).json({ message: "Trainee not found in your company" });
    }

    const report = await trainingReportModel.markFinalReportViewed({ traineeId });
    if (!report) {
      return res.status(404).json({ message: "Final report not found" });
    }

    return res.json({
      message: "Final report marked as viewed",
      report,
    });
  } catch (error) {
    return next(error);
  }
}

async function setTrainerExamPermission(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const trainerId = Number(req.params.trainerId);
    const { canManageCompanyExam } = req.body || {};
    if (!trainerId || typeof canManageCompanyExam !== "boolean") {
      return res.status(400).json({ message: "trainerId and boolean canManageCompanyExam are required" });
    }

    const trainer = await userModel.getUserById(trainerId);
    if (!trainer || trainer.role !== "trainer" || trainer.company_id !== hrUser.company_id) {
      return res.status(404).json({ message: "Trainer not found in your company" });
    }

    const updated = await userModel.setTrainerExamPermission({
      trainerId,
      canManage: canManageCompanyExam,
    });

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

async function setTrainerInterviewPermission(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const trainerId = Number(req.params.trainerId);
    const { canConductInterview } = req.body || {};
    if (!trainerId || typeof canConductInterview !== "boolean") {
      return res.status(400).json({ message: "trainerId and boolean canConductInterview are required" });
    }

    const trainer = await userModel.getUserById(trainerId);
    if (!trainer || trainer.role !== "trainer" || trainer.company_id !== hrUser.company_id) {
      return res.status(404).json({ message: "Trainer not found in your company" });
    }

    const updated = await userModel.setTrainerInterviewPermission({
      trainerId,
      canConduct: canConductInterview,
    });

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

async function setTrainerExamReviewPermission(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const trainerId = Number(req.params.trainerId);
    const { canReviewCompanyExam } = req.body || {};
    if (!trainerId || typeof canReviewCompanyExam !== "boolean") {
      return res.status(400).json({ message: "trainerId and boolean canReviewCompanyExam are required" });
    }

    const trainer = await userModel.getUserById(trainerId);
    if (!trainer || trainer.role !== "trainer" || trainer.company_id !== hrUser.company_id) {
      return res.status(404).json({ message: "Trainer not found in your company" });
    }

    const updated = await userModel.setTrainerExamReviewPermission({
      trainerId,
      canReview: canReviewCompanyExam,
    });

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

async function inviteTraineeToExam(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const { traineeId, examId } = req.body || {};
    if (!traineeId || !examId) {
      return res.status(400).json({ message: "traineeId and examId are required" });
    }

    const [trainee, exam] = await Promise.all([
      userModel.getUserById(Number(traineeId)),
      trainerExamModel.getExamById(Number(examId)),
    ]);

    const application = await companyModel.getApplicationsByCompany(hrUser.company_id).then((items) =>
      items.find((item) => Number(item.trainee_id) === Number(traineeId))
    );

    const isCompanyTrainee = trainee && trainee.role === "trainee" && trainee.company_id === hrUser.company_id;
    const isApplicant = trainee && trainee.role === "trainee" && application;

    if (!isCompanyTrainee && !isApplicant) {
      return res.status(400).json({ message: "Trainee is not in your company and has not applied to it" });
    }

    if (!exam || exam.company_id !== hrUser.company_id) {
      return res.status(404).json({ message: "Exam not found for your company" });
    }

    const invitation = await examInvitationModel.createOrUpdateInvitation({
      examId: Number(examId),
      traineeId: Number(traineeId),
      hrId: req.user.id,
      overviewText: exam.overview_text || null,
      topics: exam.topics || [],
    });

    const webBaseUrl = process.env.WEB_APP_URL || "http://localhost:5173";
    const examLink = `${webBaseUrl}/my-exams/${exam.id}?token=${invitation.invitation_token}`;

    await sendExamInvitationEmail({
      to: trainee.email,
      companyName: invitation.company_name,
      hrName: invitation.hr_name,
      traineeName: invitation.trainee_name,
      examTitle: invitation.exam_title,
      scheduledAt: invitation.scheduled_at,
      durationMinutes: invitation.duration_minutes,
      topics: invitation.topics,
      overviewText: invitation.overview_text,
      examLink,
    });

    return res.status(201).json({
      message: "Exam invitation sent",
      invitation: {
        ...invitation,
        exam_link: examLink,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function getPassedExamResults(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const { startDate, endDate } = req.query || {};
    const results = await examInvitationModel.getPassedAttemptsByCompany({
      companyId: hrUser.company_id,
      startDate: startDate || null,
      endDate: endDate || null,
    });

    return res.json({ results });
  } catch (error) {
    return next(error);
  }
}

async function getPendingUniversityContracts(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const contracts = await universityModel.getPendingContractsByCompanyId(hrUser.company_id);
    return res.json({ contracts });
  } catch (error) {
    return next(error);
  }
}

async function reviewUniversityContract(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const contractId = Number(req.params.contractId);
    const { decision, trainingPlan } = req.body || {};
    if (!contractId || !["active", "declined"].includes(String(decision))) {
      return res.status(400).json({
        message: "contractId and decision (active or declined) are required",
      });
    }

    const contract = await universityModel.getContractById(contractId);
    if (!contract || Number(contract.company_id) !== Number(hrUser.company_id)) {
      return res.status(404).json({ message: "Contract request not found for your company" });
    }

    if (!["pending", "change_requested"].includes(contract.status)) {
      return res.status(409).json({ message: "This contract request cannot be reviewed now" });
    }

    if (decision === "active" && !String(trainingPlan || "").trim()) {
      return res.status(400).json({ message: "trainingPlan is required when activating a contract" });
    }

    const updated = await universityModel.reviewContractRequest({
      contractId,
      reviewedByHrUserId: req.user.id,
      decision: String(decision),
      trainingPlan: decision === "active" ? String(trainingPlan).trim() : null,
    });

    if (decision === "active" && Array.isArray(req.files) && req.files.length > 0) {
      await universityModel.createContractAttachments({
        contractId,
        uploadedByHrUserId: req.user.id,
        files: req.files.map((file) => ({
          path: `/uploads/contract-attachments/${file.filename}`,
          originalName: file.originalname,
          mimeType: file.mimetype,
          fileSize: file.size,
        })),
      });
    }

    const contractWithAttachments = await universityModel.getContractById(contractId);

    const conversationId = await messageModel.ensureContractConversation({
      contractId,
      universityUserId: Number(contract.requested_by_university_user_id),
      hrUserId: req.user.id,
      createdByUserId: req.user.id,
    });

    const systemText =
      decision === "active"
        ? contract.status === "change_requested"
          ? "تم إرسال خطة تدريب محدثة من الشركة واعتمادها."
          : "تمت الموافقة على التعاقد وإرسال خطة التدريب من الشركة."
        : "تم رفض طلب التعاقد من الشركة.";

    const systemMessage = await messageModel.createMessage({
      conversationId,
      senderUserId: req.user.id,
      textContent: systemText,
    });
    emitToConversation(conversationId, "message:new", { conversationId, message: systemMessage });

    return res.json({
      message:
        decision === "active"
          ? "University contract activated successfully"
          : "University contract request declined",
      contract: contractWithAttachments || updated,
    });
  } catch (error) {
    return next(error);
  }
}

async function inviteTraineeToInterview(req, res, next) {
  try {
    const hrUser = await userModel.getUserById(req.user.id);
    if (!hrUser?.company_id) {
      return res.status(400).json({ message: "HR account is not linked to a company" });
    }

    const { traineeId, trainerId, scheduledAt, durationMinutes, notes } = req.body || {};
    if (!traineeId || !trainerId || !scheduledAt || !durationMinutes) {
      return res.status(400).json({
        message: "traineeId, trainerId, scheduledAt, durationMinutes are required",
      });
    }

    const [trainee, trainer] = await Promise.all([
      userModel.getUserById(Number(traineeId)),
      userModel.getUserById(Number(trainerId)),
    ]);
    const application = await companyModel.getPendingApplicationsByCompany(hrUser.company_id).then((items) =>
      items.find((item) => Number(item.trainee_id) === Number(traineeId))
    );

    const isCompanyTrainee = trainee && trainee.role === "trainee" && trainee.company_id === hrUser.company_id;
    const isApplicant = trainee && trainee.role === "trainee" && application;

    if (!isCompanyTrainee && !isApplicant) {
      return res.status(400).json({ message: "Trainee is not in your company and has no pending application" });
    }

    if (
      !trainer ||
      trainer.role !== "trainer" ||
      trainer.company_id !== hrUser.company_id ||
      !trainer.can_conduct_interview
    ) {
      return res.status(400).json({ message: "Trainer is not allowed to conduct interviews" });
    }

    const webBaseUrl = process.env.WEB_APP_URL || "http://localhost:5173";
    const invitation = await interviewInvitationModel.createInterviewInvitation({
      traineeId: Number(traineeId),
      trainerId: Number(trainerId),
      hrId: req.user.id,
      scheduledAt,
      durationMinutes: Number(durationMinutes),
      notes: notes ? String(notes).trim() : null,
      webBaseUrl,
    });

    await sendInterviewInvitationEmail({
      to: trainee.email,
      companyName: invitation.company_name,
      hrName: invitation.hr_name,
      traineeName: invitation.trainee_name,
      trainerName: invitation.trainer_name,
      scheduledAt: invitation.scheduled_at,
      durationMinutes: invitation.duration_minutes,
      notes: invitation.notes,
      meetingLink: invitation.meeting_link,
    });

    return res.status(201).json({
      message: "Interview invitation sent",
      invitation,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getHrDashboard,
  assignTrainee,
  createTrainer,
  promoteTrainee,
  reviewMembershipRequest,
  getCompanyRecommendations,
  getCompanyProgress,
  updateReportSettings,
  markFinalReportViewed,
  setTrainerExamPermission,
  setTrainerInterviewPermission,
  setTrainerExamReviewPermission,
  inviteTraineeToExam,
  getPassedExamResults,
  inviteTraineeToInterview,
  getPendingUniversityContracts,
  reviewUniversityContract,
};
