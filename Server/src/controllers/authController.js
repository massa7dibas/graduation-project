const bcrypt = require("bcryptjs");
const userModel = require("../models/userModel");
const companyModel = require("../models/companyModel");
const membershipRequestModel = require("../models/membershipRequestModel");
const subscriptionModel = require("../models/subscriptionModel");
const universityModel = require("../models/universityModel");
const { createToken } = require("../config/auth");

function toSafeUser(user) {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    phone_number: user.phone_number ?? null,
    role: user.role,
    company_id: user.company_id ?? null,
    company_name: user.company_name ?? null,
    university_id: user.university_id ?? null,
    can_manage_company_exam: Boolean(user.can_manage_company_exam),
    can_conduct_interview: Boolean(user.can_conduct_interview),
    can_review_company_exam: Boolean(user.can_review_company_exam),
    status: user.status,
  };
}

function normalizeDomain(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "");
}

async function buildAccessContext(user) {
  const warnings = [];
  const context = {
    company: null,
    companySubscription: null,
    university: null,
    universitySubscription: null,
    warnings,
  };

  if (user.role === "trainee") {
    const syncedUser = await userModel.syncTraineeUniversityByEmail({
      userId: user.id,
      email: user.email,
    });
    if (syncedUser) {
      user = syncedUser;
    }
  }

  if (user.company_id && ["hr", "trainer"].includes(user.role)) {
    const companyAccess = await companyModel.getCompanyAccessStatus(user.company_id);
    context.company = companyAccess;
    context.companySubscription = companyAccess
      ? {
          id: companyAccess.subscription_id,
          plan_type: companyAccess.plan_type,
          starts_at: companyAccess.starts_at,
          ends_at: companyAccess.ends_at,
          is_active: Boolean(companyAccess.subscription_enabled),
          status: companyAccess.subscription_status,
          notes: companyAccess.notes,
        }
      : null;

    if (companyAccess && !companyAccess.is_active) {
      const message =
        user.role === "hr"
          ? "Your company has been deactivated. Contact the site administrator."
          : "Your company has been deactivated. Contact your HR team.";
      const error = new Error(message);
      error.statusCode = 403;
      throw error;
    }

    if (
      companyAccess?.subscription_status &&
      ["expired", "inactive", "missing"].includes(companyAccess.subscription_status)
    ) {
      warnings.push({
        code: "company_subscription_inactive",
        message: "Your company subscription has expired or is inactive, but access is still available.",
      });
    }
  }

  if (!context.company && user.company_id) {
    context.company = await companyModel.getCompanyById(user.company_id);
  }

  if (user.role === "university" || user.university_id) {
    const university =
      user.role === "university"
        ? await universityModel.getUniversityProfileByAdminUserId(user.id)
        : await universityModel.getUniversityProfileById(user.university_id);

    if (university) {
      context.university = university;
      const subscription = await subscriptionModel.getLatestUniversitySubscription(university.id);
      context.universitySubscription = subscription;

      if (user.role === "university" && ["expired", "inactive"].includes(subscription?.status || "")) {
        warnings.push({
          code: "university_subscription_inactive",
          message: "Your university subscription has expired or is inactive, but access is still available.",
        });
      }
    }
  }

  if (context.company?.name) {
    user.company_name = context.company.name;
  }

  return { user, context };
}

async function createAuthPayload(user) {
  const { user: currentUser, context } = await buildAccessContext(user);
  const safeUser = toSafeUser(currentUser);
  const token = createToken(safeUser);

  return {
    user: safeUser,
    token,
    warnings: context.warnings,
    company: context.company,
    companySubscription: context.companySubscription,
    university: context.university,
    universitySubscription: context.universitySubscription,
  };
}

async function verifyGoogleIdToken(idToken, expectedAudience) {
  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
  );

  if (!response.ok) {
    throw new Error("Google token verification failed");
  }

  const payload = await response.json();
  if (payload.aud !== expectedAudience) {
    throw new Error("Google token audience mismatch");
  }

  if (payload.email_verified !== "true") {
    throw new Error("Google email is not verified");
  }

  return payload;
}

async function signupAccount(req, res, next) {
  try {
    const {
      fullName,
      email,
      password,
      phoneNumber,
      role,
      companyAction,
      companyId,
      companyName,
      companyEmail,
      companyIndustry,
      universityName,
      studentEmailDomain,
      googleIdToken,
    } = req.body || {};

    const requestedName =
      role === "university" ? String(universityName || fullName || "").trim() : String(fullName || "").trim();

    if (!requestedName || !password || !role || !phoneNumber) {
      return res.status(400).json({
        message: "fullName, password, phoneNumber, and role are required",
      });
    }

    let normalizedEmail = String(email || "").trim().toLowerCase();
    if (!normalizedEmail && !googleIdToken) {
      return res.status(400).json({ message: "email is required" });
    }

    if (!["hr", "trainer", "trainee", "university"].includes(role)) {
      return res.status(400).json({ message: "role must be hr, trainer, trainee, or university" });
    }

    if (googleIdToken) {
      const googleClientId = process.env.GOOGLE_CLIENT_ID;
      if (!googleClientId) {
        return res.status(500).json({ message: "GOOGLE_CLIENT_ID is not configured on server" });
      }

      const googlePayload = await verifyGoogleIdToken(googleIdToken, googleClientId);
      const googleEmail = String(googlePayload.email || "").trim().toLowerCase();

      if (!googleEmail) {
        return res.status(400).json({ message: "Google account has no email" });
      }

      if (normalizedEmail && normalizedEmail !== googleEmail) {
        return res.status(400).json({ message: "Email must match your Google account" });
      }

      normalizedEmail = googleEmail;
    }

    const existing = await userModel.findUserAuthByEmail(normalizedEmail);
    if (existing) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    if (role === "trainee") {
      const user = await userModel.createUser({
        fullName: requestedName,
        email: normalizedEmail,
        role: "trainee",
        passwordHash,
        phoneNumber: String(phoneNumber).trim(),
        status: "active",
      });

      const payload = await createAuthPayload(user);
      return res.status(201).json(payload);
    }

    if (role === "university") {
      const normalizedDomain = normalizeDomain(studentEmailDomain);
      if (!universityName || !normalizedDomain) {
        return res.status(400).json({
          message: "universityName and studentEmailDomain are required for university signup",
        });
      }

      const existingUniversity = await universityModel.getUniversityProfileByDomain(normalizedDomain);
      if (existingUniversity) {
        return res.status(409).json({ message: "This student email domain is already linked to another university" });
      }

      const user = await userModel.createUser({
        fullName: requestedName,
        email: normalizedEmail,
        role: "university",
        passwordHash,
        phoneNumber: String(phoneNumber).trim(),
        status: "active",
      });

      const university = await universityModel.createUniversityProfile({
        name: requestedName,
        contactEmail: normalizedEmail,
        contactPhone: String(phoneNumber).trim(),
        studentEmailDomain: normalizedDomain,
        adminUserId: user.id,
      });

      await userModel.updateUserUniversity({ id: user.id, universityId: university.id });
      const startsAt = new Date();
      const endsAt = new Date(startsAt);
      endsAt.setFullYear(endsAt.getFullYear() + 1);

      await subscriptionModel.createUniversitySubscription({
        universityId: university.id,
        startsAt,
        endsAt,
        notes: "First year free, then monthly subscription",
      });

      const updatedUser = await userModel.getUserById(user.id);
      const payload = await createAuthPayload(updatedUser);
      return res.status(201).json(payload);
    }

    if (role === "hr") {
      if (companyAction === "create") {
        if (!companyName || !companyEmail || !companyIndustry) {
          return res.status(400).json({
            message: "companyName, companyEmail, companyIndustry are required to create company",
          });
        }

        const hrUser = await userModel.createUser({
          fullName: requestedName,
          email: normalizedEmail,
          role: "hr",
          passwordHash,
          phoneNumber: String(phoneNumber).trim(),
          status: "active",
        });

        const company = await companyModel.createCompany({
          name: String(companyName).trim(),
          email: String(companyEmail).trim().toLowerCase(),
          contactPhone: String(phoneNumber).trim(),
          industry: String(companyIndustry).trim(),
          createdByHrUserId: hrUser.id,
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

        await userModel.updateUserStatusAndCompany({
          id: hrUser.id,
          status: "active",
          companyId: company.id,
          role: "hr",
        });

        const updatedHr = await userModel.getUserById(hrUser.id);
        const payload = await createAuthPayload(updatedHr);
        return res.status(201).json(payload);
      }

      if (companyAction === "join") {
        if (!companyId) {
          return res.status(400).json({ message: "companyId is required" });
        }

        const company = await companyModel.getCompanyById(Number(companyId));
        if (!company) {
          return res.status(404).json({ message: "Company not found" });
        }
        if (!company.created_by_hr_user_id) {
          return res.status(400).json({
            message: "This company has no managing HR yet. Please choose another company.",
          });
        }

        const hrUser = await userModel.createUser({
          fullName: String(fullName).trim(),
          email: normalizedEmail,
          role: "hr",
          passwordHash,
          phoneNumber: String(phoneNumber).trim(),
          status: "inactive",
        });

        await membershipRequestModel.createMembershipRequest({
          userId: hrUser.id,
          companyId: company.id,
          requestedRole: "hr",
        });

        return res.status(201).json({
          message: "Account created and join request sent. Wait for HR approval.",
          pendingApproval: true,
        });
      }

      return res.status(400).json({ message: "companyAction must be create or join for HR" });
    }

    if (!companyId) {
      return res.status(400).json({ message: "companyId is required for trainer" });
    }

    const company = await companyModel.getCompanyById(Number(companyId));
    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }
    if (!company.created_by_hr_user_id) {
      return res.status(400).json({
        message: "This company has no managing HR yet. Please choose another company.",
      });
    }

    const trainerUser = await userModel.createUser({
      fullName: requestedName,
      email: normalizedEmail,
      role: "trainer",
      passwordHash,
      phoneNumber: String(phoneNumber).trim(),
      status: "inactive",
    });

    await membershipRequestModel.createMembershipRequest({
      userId: trainerUser.id,
      companyId: company.id,
      requestedRole: "trainer",
    });

    return res.status(201).json({
      message: "Account created and join request sent. Wait for HR approval.",
      pendingApproval: true,
    });
  } catch (error) {
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ message: "email and password are required" });
    }

    const user = await userModel.findUserAuthByEmail(String(email).trim().toLowerCase());
    if (!user || !user.password_hash) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        message: "Your account is pending HR approval or has been rejected.",
      });
    }

    const payload = await createAuthPayload(user);
    return res.json(payload);
  } catch (error) {
    return next(error);
  }
}

async function googleAuth(req, res, next) {
  try {
    const { idToken } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ message: "idToken is required" });
    }

    const googleClientId = process.env.GOOGLE_CLIENT_ID;
    if (!googleClientId) {
      return res.status(500).json({ message: "GOOGLE_CLIENT_ID is not configured on server" });
    }

    const googlePayload = await verifyGoogleIdToken(idToken, googleClientId);
    const email = String(googlePayload.email || "").trim().toLowerCase();

    const existing = await userModel.findUserAuthByEmail(email);
    if (!existing) {
      return res.status(404).json({ message: "No account found. Please create account first." });
    }

    if (existing.status !== "active") {
      return res.status(403).json({
        message: "Your account is pending HR approval or has been rejected.",
      });
    }

    const payload = await createAuthPayload(existing);
    return res.json(payload);
  } catch (error) {
    return next(error);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body || {};

    if (!email) {
      return res.status(400).json({ message: "email is required" });
    }

    const user = await userModel.findUserAuthByEmail(email);
    if (!user) {
      return res.json({ message: "If this email exists, a reset token was generated" });
    }

    const resetToken = Math.random().toString(36).slice(2, 10).toUpperCase();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await userModel.saveResetToken({
      email,
      resetToken,
      expiresAt,
    });

    return res.json({
      message: "Reset token generated. In production, send this by email.",
      resetToken,
      expiresAt,
    });
  } catch (error) {
    return next(error);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { email, resetToken, newPassword } = req.body || {};

    if (!email || !resetToken || !newPassword) {
      return res.status(400).json({ message: "email, resetToken, newPassword are required" });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const ok = await userModel.resetPassword({ email, resetToken, passwordHash });

    if (!ok) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    return res.json({ message: "Password has been reset successfully" });
  } catch (error) {
    return next(error);
  }
}

async function getMe(req, res, next) {
  try {
    const user = await userModel.getUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const payload = await createAuthPayload(user);
    return res.json({
      ...payload.user,
      warnings: payload.warnings,
      company: payload.company,
      companySubscription: payload.companySubscription,
      university: payload.university,
      universitySubscription: payload.universitySubscription,
    });
  } catch (error) {
    return next(error);
  }
}

async function updateMe(req, res, next) {
  try {
    const { fullName, phoneNumber } = req.body || {};

    if (!fullName) {
      return res.status(400).json({ message: "fullName is required" });
    }

    const updated = await userModel.updateUserProfile({
      id: req.user.id,
      fullName: String(fullName).trim(),
      phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
    });

    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

async function changeMyPassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword) {
      return res.status(400).json({ message: "newPassword is required" });
    }

    const user = await userModel.getUserAuthById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.password_hash) {
      if (!currentPassword) {
        return res.status(400).json({ message: "currentPassword is required" });
      }

      const ok = await bcrypt.compare(currentPassword, user.password_hash);
      if (!ok) {
        return res.status(401).json({ message: "Current password is incorrect" });
      }
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await userModel.updateUserPasswordHash({ id: req.user.id, passwordHash: newHash });

    return res.json({ message: "Password updated successfully" });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  signupAccount,
  login,
  googleAuth,
  forgotPassword,
  resetPassword,
  getMe,
  updateMe,
  changeMyPassword,
};
