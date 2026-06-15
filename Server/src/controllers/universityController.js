const companyModel = require("../models/companyModel");
const subscriptionModel = require("../models/subscriptionModel");
const universityModel = require("../models/universityModel");
const userModel = require("../models/userModel");
const messageModel = require("../models/messageModel");
const trainingReportModel = require("../models/trainingReportModel");
const { emitToConversation } = require("../services/socketService");

async function resolveUniversityForRequest(userId) {
  return universityModel.getUniversityProfileByAdminUserId(userId);
}

async function resolveCompanyHrUserId(companyId) {
  const company = await companyModel.getCompanyById(companyId);
  if (company?.created_by_hr_user_id) {
    return Number(company.created_by_hr_user_id);
  }

  const hrUsers = await userModel.getUsersByRoleAndCompany("hr", companyId);
  return Number(hrUsers[0]?.id || 0);
}

async function getUniversityDashboard(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const [subscription, trainees, contracts, companies] = await Promise.all([
      subscriptionModel.getLatestUniversitySubscription(university.id),
      universityModel.getTraineesByUniversityId(university.id),
      universityModel.getContractsByUniversityId(university.id),
      companyModel.getPublicCompanies(),
    ]);

    return res.json({
      university,
      subscription,
      trainees,
      contracts,
      companies,
    });
  } catch (error) {
    return next(error);
  }
}

async function getUniversityTrainees(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const trainees = await universityModel.getTraineesByUniversityId(university.id);
    return res.json({ university, trainees });
  } catch (error) {
    return next(error);
  }
}

async function getUniversityContracts(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const [contracts, companies, subscription] = await Promise.all([
      universityModel.getContractsByUniversityId(university.id),
      companyModel.getPublicCompanies(),
      subscriptionModel.getLatestUniversitySubscription(university.id),
    ]);
    return res.json({ university, subscription, contracts, companies });
  } catch (error) {
    return next(error);
  }
}

async function createContractRequest(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const companyId = Number(req.body?.companyId);
    if (!companyId) {
      return res.status(400).json({ message: "companyId is required" });
    }

    const company = await companyModel.getCompanyById(companyId);
    if (!company || !company.is_active) {
      return res.status(404).json({ message: "Active company not found" });
    }

    const contract = await universityModel.createContractRequest({
      universityId: university.id,
      companyId,
      requestedByUniversityUserId: req.user.id,
    });

    if (!contract) {
      return res.status(409).json({
        message: "There is already a pending or active contract with this company.",
      });
    }

    const hrUserId = await resolveCompanyHrUserId(companyId);
    let conversation = null;

    if (hrUserId) {
      const conversationId = await messageModel.ensureContractConversation({
        contractId: contract.id,
        universityUserId: req.user.id,
        hrUserId,
        createdByUserId: req.user.id,
      });

      const systemMessage = await messageModel.createMessage({
        conversationId,
        senderUserId: req.user.id,
        textContent: `تم إرسال طلب تعاقد جديد من الجامعة إلى الشركة ${company.name}.`,
      });
      emitToConversation(conversationId, "message:new", { conversationId, message: systemMessage });
      conversation = await messageModel.getConversationByIdForUser({
        conversationId,
        userId: req.user.id,
      });
    }

    return res.status(201).json({
      message: "Contract request sent successfully",
      contract,
      conversation,
    });
  } catch (error) {
    return next(error);
  }
}

async function getTraineeWeeklyReports(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const traineeId = Number(req.params.traineeId);
    if (!traineeId) {
      return res.status(400).json({ message: "traineeId is required" });
    }

    const trainees = await universityModel.getTraineesByUniversityId(university.id);
    const trainee = trainees.find((item) => Number(item.id) === traineeId);
    if (!trainee) {
      return res.status(404).json({ message: "Trainee not found for this university" });
    }

    const weeklyReports = await universityModel.getWeeklyReportsByTrainee({
      universityId: university.id,
      traineeId,
    });

    return res.json({ trainee, weeklyReports });
  } catch (error) {
    return next(error);
  }
}

async function updateWeeklyReportReview(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const traineeId = Number(req.params.traineeId);
    const weekNumber = Number(req.params.weekNumber);
    const { universityNote, viewedByUniversity } = req.body || {};

    if (!traineeId || !weekNumber || weekNumber < 1 || weekNumber > 20) {
      return res.status(400).json({ message: "Valid traineeId and weekNumber (1-20) are required" });
    }

    const trainees = await universityModel.getTraineesByUniversityId(university.id);
    const trainee = trainees.find((item) => Number(item.id) === traineeId);
    if (!trainee) {
      return res.status(404).json({ message: "Trainee not found for this university" });
    }

    const report = await universityModel.updateWeeklyReportReview({
      universityId: university.id,
      traineeId,
      weekNumber,
      universityNote: universityNote !== undefined ? String(universityNote) : undefined,
      viewedByUniversity:
        typeof viewedByUniversity === "boolean" ? viewedByUniversity : undefined,
    });

    return res.json({
      message: `Weekly report ${weekNumber} updated successfully`,
      report,
    });
  } catch (error) {
    return next(error);
  }
}

async function getTraineeFinalReport(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const traineeId = Number(req.params.traineeId);
    if (!traineeId) {
      return res.status(400).json({ message: "traineeId is required" });
    }

    const trainees = await universityModel.getTraineesByUniversityId(university.id);
    const trainee = trainees.find((item) => Number(item.id) === traineeId);
    if (!trainee) {
      return res.status(404).json({ message: "Trainee not found for this university" });
    }

    const report = await trainingReportModel.getFinalReportByTrainee(traineeId);
    return res.json({ trainee, report });
  } catch (error) {
    return next(error);
  }
}

async function requestContractPlanChange(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const contractId = Number(req.params.contractId);
    const comment = String(req.body?.comment || "").trim();
    if (!contractId || !comment) {
      return res.status(400).json({ message: "Valid contractId and comment are required" });
    }

    const contract = await universityModel.getContractById(contractId);
    if (!contract || Number(contract.university_id) !== Number(university.id)) {
      return res.status(404).json({ message: "Contract not found for this university" });
    }

    if (contract.status !== "active") {
      return res.status(409).json({ message: "Only active contracts can request a plan change" });
    }

    const updatedContract = await universityModel.requestContractPlanChange({
      contractId,
      requestedByUserId: req.user.id,
      comment,
    });

    const hrUserId = await resolveCompanyHrUserId(contract.company_id);
    if (hrUserId) {
      const conversationId = await messageModel.ensureContractConversation({
        contractId,
        universityUserId: req.user.id,
        hrUserId,
        createdByUserId: req.user.id,
      });

      const systemMessage = await messageModel.createMessage({
        conversationId,
        senderUserId: req.user.id,
        textContent: `طلبت الجامعة تعديل الخطة: ${comment}`,
      });
      emitToConversation(conversationId, "message:new", { conversationId, message: systemMessage });
    }

    return res.json({
      message: "Plan change request sent successfully",
      contract: updatedContract,
    });
  } catch (error) {
    return next(error);
  }
}

async function cancelUniversityContract(req, res, next) {
  try {
    const university = await resolveUniversityForRequest(req.user.id);
    if (!university) {
      return res.status(404).json({ message: "University profile not found" });
    }

    const contractId = Number(req.params.contractId);
    const reason = String(req.body?.reason || "").trim();
    if (!contractId || !reason) {
      return res.status(400).json({ message: "Valid contractId and reason are required" });
    }

    const contract = await universityModel.getContractById(contractId);
    if (!contract || Number(contract.university_id) !== Number(university.id)) {
      return res.status(404).json({ message: "Contract not found for this university" });
    }

    if (!["pending", "active", "change_requested"].includes(contract.status)) {
      return res.status(409).json({ message: "This contract cannot be cancelled in its current status" });
    }

    const updatedContract = await universityModel.cancelContract({
      contractId,
      cancelledByUserId: req.user.id,
      reason,
    });

    const hrUserId = await resolveCompanyHrUserId(contract.company_id);
    if (hrUserId) {
      const conversationId = await messageModel.ensureContractConversation({
        contractId,
        universityUserId: req.user.id,
        hrUserId,
        createdByUserId: req.user.id,
      });

      const systemMessage = await messageModel.createMessage({
        conversationId,
        senderUserId: req.user.id,
        textContent: `تم إلغاء التعاقد من جهة الجامعة. السبب: ${reason}`,
      });
      emitToConversation(conversationId, "message:new", { conversationId, message: systemMessage });
    }

    return res.json({
      message: "Contract cancelled successfully",
      contract: updatedContract,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getUniversityDashboard,
  getUniversityTrainees,
  getUniversityContracts,
  createContractRequest,
  requestContractPlanChange,
  cancelUniversityContract,
  getTraineeWeeklyReports,
  getTraineeFinalReport,
  updateWeeklyReportReview,
};
