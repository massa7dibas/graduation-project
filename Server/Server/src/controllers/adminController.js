const adminModel = require("../models/adminModel");
const companyModel = require("../models/companyModel");

async function getAdminDashboard(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const subscriptionStatus = String(req.query.subscriptionStatus || "all").trim().toLowerCase();

    const [companies, universities] = await Promise.all([
      adminModel.getCompaniesOverview({ search, subscriptionStatus }),
      adminModel.getUniversitiesOverview({ search, subscriptionStatus }),
    ]);

    return res.json({ companies, universities });
  } catch (error) {
    return next(error);
  }
}

async function getCompanies(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const subscriptionStatus = String(req.query.subscriptionStatus || "all").trim().toLowerCase();
    const companies = await adminModel.getCompaniesOverview({ search, subscriptionStatus });
    return res.json({ companies });
  } catch (error) {
    return next(error);
  }
}

async function getUniversities(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const subscriptionStatus = String(req.query.subscriptionStatus || "all").trim().toLowerCase();
    const universities = await adminModel.getUniversitiesOverview({ search, subscriptionStatus });
    return res.json({ universities });
  } catch (error) {
    return next(error);
  }
}

async function updateCompanyActivation(req, res, next) {
  try {
    const companyId = Number(req.params.companyId);
    const { isActive } = req.body || {};

    if (!companyId || typeof isActive !== "boolean") {
      return res.status(400).json({ message: "companyId and boolean isActive are required" });
    }

    const company = await companyModel.getCompanyById(companyId);
    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    const updated = await companyModel.setCompanyActivation({ companyId, isActive });
    return res.json({
      message: isActive ? "Company activated successfully" : "Company deactivated successfully",
      company: updated,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getAdminDashboard,
  getCompanies,
  getUniversities,
  updateCompanyActivation,
};
