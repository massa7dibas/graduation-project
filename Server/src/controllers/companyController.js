const companyModel = require("../models/companyModel");
const subscriptionModel = require("../models/subscriptionModel");

async function getCompanies(req, res, next) {
  try {
    const traineeId = req.user?.role === "trainee" ? req.user.id : null;
    const data = await companyModel.getAllCompanies(traineeId);
    res.json(data);
  } catch (error) {
    next(error);
  }
}

async function getPublicCompanies(_req, res, next) {
  try {
    const data = await companyModel.getPublicCompanies();
    res.json(data);
  } catch (error) {
    next(error);
  }
}

async function createCompany(req, res, next) {
  try {
    const { name, email, industry } = req.body || {};

    if (!name || !email || !industry) {
      return res.status(400).json({ message: "name, email, industry are required" });
    }

    const company = await companyModel.createCompany({
      name,
      email,
      contactPhone: req.user.phone_number || null,
      industry,
      createdByHrUserId: req.user.id,
    });

    const startsAt = new Date();
    const endsAt = new Date(startsAt);
    endsAt.setFullYear(endsAt.getFullYear() + 1);

    await subscriptionModel.createCompanySubscription({
      companyId: company.id,
      startsAt,
      endsAt,
      notes: "First year free, then annual subscription",
    });

    return res.status(201).json(company);
  } catch (error) {
    return next(error);
  }
}

async function applyToCompany(req, res, next) {
  try {
    const companyId = Number(req.params.companyId);
    const { fullName, gpaValue, gpaScale, message } = req.body || {};
    const cvPath = req.file ? `/uploads/cvs/${req.file.filename}` : "";

    if (!companyId) {
      return res.status(400).json({ message: "Invalid company id" });
    }

    const canApply = await companyModel.isCompanyAvailableToTrainee({
      companyId,
      traineeId: req.user.id,
    });
    if (!canApply) {
      return res.status(403).json({
        message: "You can apply only to active companies available for your account.",
      });
    }

    if (!fullName || !gpaValue || !gpaScale || !message || !cvPath) {
      return res.status(400).json({
        message: "fullName, gpaValue, gpaScale, message, and cv are required",
      });
    }

    if (!["4", "100"].includes(String(gpaScale))) {
      return res.status(400).json({ message: "gpaScale must be 4 or 100" });
    }

    const numericGpa = Number(gpaValue);
    if (Number.isNaN(numericGpa)) {
      return res.status(400).json({ message: "gpaValue must be numeric" });
    }

    const fullNameParts = String(fullName)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (fullNameParts.length < 4) {
      return res.status(400).json({ message: "fullName must include at least 4 names" });
    }

    const maxGpa = String(gpaScale) === "4" ? 4 : 100;
    if (numericGpa < 0 || numericGpa > maxGpa) {
      return res.status(400).json({ message: `gpaValue must be between 0 and ${maxGpa}` });
    }

    const application = await companyModel.createOrUpdateApplication({
      companyId,
      traineeId: req.user.id,
      fullName: String(fullName).trim(),
      gpaValue: numericGpa,
      gpaScale: String(gpaScale),
      message: String(message).trim(),
      cvPath,
    });

    if (!application) {
      return res.status(409).json({
        message: "You already applied to this company. You can reapply only after rejection.",
      });
    }

    return res.status(201).json(application);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getCompanies,
  getPublicCompanies,
  createCompany,
  applyToCompany,
};
