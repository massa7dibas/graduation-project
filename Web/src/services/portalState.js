const PORTAL_STATE_KEY = "internova_portal_state_v1";

const DEFAULT_PORTAL_STATE = {
  companies: [
    {
      id: 1,
      name: "Najah Tech",
      email: "hr@najahtech.com",
      industry: "Software Services",
      ownerEmail: "hr@internova.ai",
      hrPhone: "+970-59-700-1101",
      trainerEmails: ["trainer.mona@internova.ai"],
      rating: 4.8,
      trainerCount: 14,
      traineeCount: 52,
      completedCount: 31,
      subscriptionModel: "annual",
      subscriptionEndsAt: "2026-02-28",
      isActive: true,
    },
    {
      id: 2,
      name: "Future Soft",
      email: "hr@futuresoft.ai",
      industry: "Cloud Solutions",
      ownerEmail: "future.hr@internova.ai",
      hrPhone: "+970-59-700-2211",
      trainerEmails: ["trainer.omar@internova.ai"],
      rating: 4.5,
      trainerCount: 9,
      traineeCount: 33,
      completedCount: 18,
      subscriptionModel: "annual",
      subscriptionEndsAt: "2026-11-12",
      isActive: true,
    },
    {
      id: 3,
      name: "Delta Systems",
      email: "hr@delta.systems",
      industry: "Enterprise Platforms",
      ownerEmail: "delta.hr@internova.ai",
      hrPhone: "+970-59-700-4412",
      trainerEmails: ["trainer.delta@internova.ai"],
      rating: 3.9,
      trainerCount: 6,
      traineeCount: 21,
      completedCount: 11,
      subscriptionModel: "annual",
      subscriptionEndsAt: "2026-07-10",
      isActive: false,
    },
  ],
  universities: [
    {
      id: 1,
      name: "An-Najah National University",
      ownerEmail: "najah.admin@internova.ai",
      password: "123456",
      contactPhone: "+970-59-100-7000",
      studentEmailDomain: "stu.najah.edu",
      subscriptionModel: "monthly",
      subscriptionEndsAt: "2026-03-20",
      isActive: true,
    },
  ],
  contractRequests: [
    {
      id: 1,
      universityId: 1,
      companyId: 2,
      status: "active",
      requestedAt: "2026-02-10",
      trainingPlan:
        "12-week training plan covering onboarding, weekly mentor checkpoints, practical tasks, and final evaluation.",
      activatedAt: "2026-02-15",
    },
    {
      id: 2,
      universityId: 1,
      companyId: 1,
      status: "pending",
      requestedAt: "2026-03-26",
      trainingPlan: "",
      activatedAt: "",
    },
  ],
  traineeDirectory: [
    {
      id: 501,
      fullName: "Alaa Samer",
      email: "s12116027@stu.najah.edu",
      finalEvaluation: "Pending",
      trainingCompleted: false,
      companyId: 2,
      weeklyReports: [
        {
          weekNumber: 1,
          summary: "Completed 14 training hours and passed the HTML and CSS checkpoint.",
          universityNote: "Strong start. Follow up on practical frontend tasks next week.",
          viewedByUniversity: true,
          viewedAt: "2026-03-03",
        },
        {
          weekNumber: 2,
          summary: "Started responsive layout tasks and submitted a basic landing page.",
          universityNote: "",
          viewedByUniversity: false,
          viewedAt: "",
        },
      ],
    },
    {
      id: 502,
      fullName: "Yousef Nasser",
      email: "s12116661@stu.najah.edu",
      finalEvaluation: "Very Good",
      trainingCompleted: true,
      companyId: 2,
      weeklyReports: [
        {
          weekNumber: 1,
          summary: "Completed API integration tasks and submitted the weekly reflection report.",
          universityNote: "Good progress and clear communication.",
          viewedByUniversity: true,
          viewedAt: "2026-03-04",
        },
        {
          weekNumber: 2,
          summary: "Worked on authentication fixes and documented backend endpoints.",
          universityNote: "Seen by university. Ask for more code samples in the next report.",
          viewedByUniversity: true,
          viewedAt: "2026-03-11",
        },
      ],
    },
    {
      id: 503,
      fullName: "Mira Taha",
      email: "s12117711@stu.najah.edu",
      finalEvaluation: "Not started",
      trainingCompleted: false,
      companyId: null,
      weeklyReports: [],
    },
  ],
};

function createEmptyWeeklyReport(weekNumber) {
  return {
    weekNumber,
    summary: "",
    universityNote: "",
    viewedByUniversity: false,
    viewedAt: "",
  };
}

function normalizeWeeklyReports(reports = []) {
  const normalized = Array.from({ length: 20 }, (_, index) => {
    const weekNumber = index + 1;
    const existing = reports.find((item) => Number(item.weekNumber) === weekNumber);
    if (!existing) {
      return createEmptyWeeklyReport(weekNumber);
    }

    return {
      weekNumber,
      summary: existing.summary || "",
      universityNote: existing.universityNote || "",
      viewedByUniversity: Boolean(existing.viewedByUniversity),
      viewedAt: existing.viewedAt || "",
    };
  });

  return normalized;
}

function normalizeTraineeDirectoryEntry(entry) {
  const weeklyReports = normalizeWeeklyReports(
    entry.weeklyReports ||
      (entry.weeklyReport
        ? [
            {
              weekNumber: 1,
              summary: entry.weeklyReport,
              universityNote: "",
              viewedByUniversity: false,
              viewedAt: "",
            },
          ]
        : []),
  );

  const latestFilledReport = [...weeklyReports].reverse().find((item) => item.summary.trim());

  return {
    ...entry,
    weeklyReports,
    weeklyReport: latestFilledReport?.summary || "No weekly report submitted yet.",
  };
}

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_PORTAL_STATE));
}

export function getPortalState() {
  const raw = localStorage.getItem(PORTAL_STATE_KEY);
  const parsed = raw ? safeJsonParse(raw) : null;
  if (parsed?.companies && parsed?.universities && parsed?.contractRequests) {
    return {
      ...parsed,
      traineeDirectory: (parsed.traineeDirectory || []).map(normalizeTraineeDirectoryEntry),
    };
  }

  const initial = cloneDefaultState();
  const normalizedInitial = {
    ...initial,
    traineeDirectory: initial.traineeDirectory.map(normalizeTraineeDirectoryEntry),
  };
  localStorage.setItem(PORTAL_STATE_KEY, JSON.stringify(normalizedInitial));
  return normalizedInitial;
}

export function savePortalState(nextState) {
  localStorage.setItem(PORTAL_STATE_KEY, JSON.stringify(nextState));
  return nextState;
}

export function getAdminSession() {
  return {
    token: "local-admin-token",
    user: {
      id: 9001,
      full_name: "Site Administrator",
      email: "admin@internova.ai",
      role: "admin",
      status: "active",
    },
  };
}

export function authenticateSpecialPortalUser(email, password) {
  const normalizedEmail = email.trim().toLowerCase();
  const state = getPortalState();

  if (normalizedEmail === "admin@internova.ai" && password === "123456") {
    return getAdminSession();
  }

  const university = state.universities.find(
    (item) =>
      item.ownerEmail.toLowerCase() === normalizedEmail && item.password === password,
  );

  if (!university) {
    return null;
  }

  return {
    token: `local-university-${university.id}`,
    user: {
      id: 10000 + university.id,
      full_name: university.name,
      email: university.ownerEmail,
      role: "university",
      status: "active",
      university_id: university.id,
    },
  };
}

export function createUniversityAccount({
  universityName,
  email,
  password,
  phoneNumber,
  studentEmailDomain,
}) {
  const state = getPortalState();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedDomain = studentEmailDomain.trim().toLowerCase().replace(/^@/, "");

  if (
    state.universities.some(
      (item) =>
        item.ownerEmail.toLowerCase() === normalizedEmail ||
        item.studentEmailDomain.toLowerCase() === normalizedDomain ||
        item.name.toLowerCase() === universityName.trim().toLowerCase(),
    )
  ) {
    throw new Error("A university with the same email, name, or student domain already exists.");
  }

  const nextUniversity = {
    id: Date.now(),
    name: universityName.trim(),
    ownerEmail: normalizedEmail,
    password,
    contactPhone: phoneNumber.trim(),
    studentEmailDomain: normalizedDomain,
    subscriptionModel: "monthly",
    subscriptionEndsAt: "2027-04-03",
    isActive: true,
  };

  savePortalState({
    ...state,
    universities: [...state.universities, nextUniversity],
  });

  return {
    token: `local-university-${nextUniversity.id}`,
    user: {
      id: 10000 + nextUniversity.id,
      full_name: nextUniversity.name,
      email: nextUniversity.ownerEmail,
      role: "university",
      status: "active",
      university_id: nextUniversity.id,
    },
  };
}

export function registerCompanyFromHrSignup({
  ownerEmail,
  phoneNumber,
  companyName,
  companyEmail,
  companyIndustry,
}) {
  const state = getPortalState();
  const normalizedOwnerEmail = ownerEmail.trim().toLowerCase();
  const normalizedCompanyEmail = companyEmail.trim().toLowerCase();

  const exists = state.companies.some(
    (item) =>
      item.ownerEmail.toLowerCase() === normalizedOwnerEmail ||
      item.email.toLowerCase() === normalizedCompanyEmail ||
      item.name.toLowerCase() === companyName.trim().toLowerCase(),
  );

  if (exists) {
    return;
  }

  const nextCompany = {
    id: Date.now(),
    name: companyName.trim(),
    email: normalizedCompanyEmail,
    industry: companyIndustry.trim(),
    ownerEmail: normalizedOwnerEmail,
    hrPhone: phoneNumber.trim(),
    trainerEmails: [],
    rating: 0,
    trainerCount: 0,
    traineeCount: 0,
    completedCount: 0,
    subscriptionModel: "annual",
    subscriptionEndsAt: "2027-04-03",
    isActive: true,
  };

  savePortalState({
    ...state,
    companies: [...state.companies, nextCompany],
  });
}

export function getResolvedCompanyForUser(user, state = getPortalState()) {
  if (!user?.email) return null;

  const email = user.email.toLowerCase();
  return (
    state.companies.find((company) => company.ownerEmail.toLowerCase() === email) ||
    state.companies.find((company) =>
      company.trainerEmails.some((trainerEmail) => trainerEmail.toLowerCase() === email),
    ) ||
    null
  );
}

export function getUniversityForSessionUser(user, state = getPortalState()) {
  if (!user?.email) return null;

  const email = user.email.toLowerCase();
  return (
    state.universities.find((item) => item.ownerEmail.toLowerCase() === email) || null
  );
}

export function getUniversityForTraineeEmail(email, state = getPortalState()) {
  if (!email) return null;
  const normalizedEmail = email.toLowerCase();
  return (
    state.universities.find((item) =>
      normalizedEmail.endsWith(`@${item.studentEmailDomain.toLowerCase()}`),
    ) || null
  );
}

export function enrichSessionWithPortalData(session) {
  if (!session?.user) return session;

  const state = getPortalState();
  const company = getResolvedCompanyForUser(session.user, state);
  const university = getUniversityForSessionUser(session.user, state);

  return {
    ...session,
    user: {
      ...session.user,
      company_id: company?.id ?? session.user.company_id,
      company_name: company?.name ?? session.user.company_name,
      university_id: university?.id ?? session.user.university_id,
      university_name: university?.name ?? session.user.university_name,
    },
  };
}

export function getLoginAccessIssue(session) {
  if (!session?.user) return "";

  const state = getPortalState();
  const role = session.user.role;
  const company = getResolvedCompanyForUser(session.user, state);

  if ((role === "hr" || role === "trainer") && company && !company.isActive) {
    if (role === "hr") {
      return "Your company has been deactivated. Please contact the site administrator.";
    }
    return "Your company has been deactivated. Please contact your HR team.";
  }

  return "";
}

function isExpired(dateValue) {
  if (!dateValue) return false;
  return new Date(dateValue).getTime() < Date.now();
}

export function getPortalAlertsForSession(session) {
  if (!session?.user) return [];

  if (Array.isArray(session.warnings) && session.warnings.length > 0) {
    return session.warnings.map((warning) => ({
      tone: warning.code?.includes("inactive") ? "warning" : "warning",
      text: warning.message,
    }));
  }

  const state = getPortalState();
  const role = session.user.role;
  const alerts = [];
  const company = getResolvedCompanyForUser(session.user, state);
  const university = getUniversityForSessionUser(session.user, state);

  if (role === "hr" && company) {
    if (isExpired(company.subscriptionEndsAt)) {
      alerts.push({
        tone: "warning",
        text:
          "Your company's subscription has ended. Access remains available, but annual renewal is required.",
      });
    }
    if (!company.isActive) {
      alerts.push({
        tone: "danger",
        text: "Your company account is currently deactivated. Contact the site administrator.",
      });
    }
  }

  if (role === "trainer" && company) {
    if (isExpired(company.subscriptionEndsAt)) {
      alerts.push({
        tone: "warning",
        text:
          "The subscription for your company has ended. You can continue using the portal while HR renews it.",
      });
    }
    if (!company.isActive) {
      alerts.push({
        tone: "danger",
        text: "Your company account is currently deactivated.",
      });
    }
  }

  if (role === "university" && university) {
    if (isExpired(university.subscriptionEndsAt)) {
      alerts.push({
        tone: "warning",
        text:
          "Your university subscription has ended. Access remains available, but monthly renewal is required.",
      });
    }
  }

  return alerts;
}

export function getCompanySubscriptionStatus(company) {
  return isExpired(company?.subscriptionEndsAt) ? "expired" : "active";
}

export function toggleCompanyActivation(companyId, nextValue) {
  const state = getPortalState();
  const companies = state.companies.map((company) =>
    company.id === companyId ? { ...company, isActive: nextValue } : company,
  );
  return savePortalState({ ...state, companies });
}

export function createUniversityContractRequest(universityId, companyId) {
  const state = getPortalState();
  const duplicate = state.contractRequests.find(
    (item) =>
      item.universityId === universityId &&
      item.companyId === companyId &&
      item.status !== "declined",
  );

  if (duplicate) {
    throw new Error("A contract request for this company already exists.");
  }

  const nextRequest = {
    id: Date.now(),
    universityId,
    companyId,
    status: "pending",
    requestedAt: new Date().toISOString().slice(0, 10),
    trainingPlan: "",
    activatedAt: "",
  };

  return savePortalState({
    ...state,
    contractRequests: [...state.contractRequests, nextRequest],
  });
}

export function approveUniversityContractRequest(requestId, trainingPlan) {
  const state = getPortalState();
  const contractRequests = state.contractRequests.map((request) =>
    request.id === requestId
      ? {
          ...request,
          status: "active",
          trainingPlan: trainingPlan.trim(),
          activatedAt: new Date().toISOString().slice(0, 10),
        }
      : request,
  );

  return savePortalState({ ...state, contractRequests });
}

export function getContractRequestsForCompany(companyId) {
  const state = getPortalState();
  return state.contractRequests
    .filter((item) => item.companyId === companyId)
    .map((request) => ({
      ...request,
      university: state.universities.find((uni) => uni.id === request.universityId) || null,
    }));
}

export function getContractsForUniversity(universityId) {
  const state = getPortalState();
  return state.contractRequests
    .filter((item) => item.universityId === universityId)
    .map((request) => ({
      ...request,
      company: state.companies.find((company) => company.id === request.companyId) || null,
    }));
}

export function getAvailableCompaniesForTraineeEmail(email) {
  const state = getPortalState();
  const university = getUniversityForTraineeEmail(email, state);
  if (!university) return [];

  const activeCompanyIds = state.contractRequests
    .filter((item) => item.universityId === university.id && item.status === "active")
    .map((item) => item.companyId);

  return state.companies.filter((company) => activeCompanyIds.includes(company.id));
}

export function getUniversityTrainees(universityId) {
  const state = getPortalState();
  const university = state.universities.find((item) => item.id === universityId);
  if (!university) return [];

  return state.traineeDirectory.filter((item) =>
    item.email.toLowerCase().endsWith(`@${university.studentEmailDomain.toLowerCase()}`),
  );
}

export function updateUniversityWeeklyReportReview({
  traineeId,
  weekNumber,
  universityNote,
  viewedByUniversity,
}) {
  const state = getPortalState();

  const traineeDirectory = state.traineeDirectory.map((trainee) => {
    if (Number(trainee.id) !== Number(traineeId)) {
      return trainee;
    }

    const weeklyReports = normalizeWeeklyReports(trainee.weeklyReports).map((report) =>
      Number(report.weekNumber) === Number(weekNumber)
        ? {
            ...report,
            universityNote: universityNote ?? report.universityNote,
            viewedByUniversity:
              typeof viewedByUniversity === "boolean"
                ? viewedByUniversity
                : report.viewedByUniversity,
            viewedAt:
              typeof viewedByUniversity === "boolean"
                ? viewedByUniversity
                  ? new Date().toISOString().slice(0, 10)
                  : ""
                : report.viewedAt,
          }
        : report,
    );

    return normalizeTraineeDirectoryEntry({
      ...trainee,
      weeklyReports,
    });
  });

  return savePortalState({
    ...state,
    traineeDirectory,
  });
}
