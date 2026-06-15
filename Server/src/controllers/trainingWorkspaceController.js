const userModel = require("../models/userModel");
const progressModel = require("../models/progressModel");
const trainingWorkspaceModel = require("../models/trainingWorkspaceModel");
const trainingReportModel = require("../models/trainingReportModel");
const companyModel = require("../models/companyModel");
const { emitToUser } = require("../services/socketService");
const {
  transcribeTrainingMeetingRecording,
} = require("../services/trainingMeetingTranscriptionService");
const {
  normalizeTrainingAssistantPrompt,
  buildTrainingWorkspaceAssistantAnswer,
} = require("../services/trainingWorkspaceAssistantService");

const onlineWindowMs = 5 * 60 * 1000;
const maxReportedIdleMs = 24 * 60 * 60 * 1000;
const maxSharedProjectFiles = 250;
const maxSharedProjectFileBytes = 300 * 1024;

const weekdayOrder = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

function parseMinutes(value) {
  const [hours, minutes] = String(value || "00:00:00")
    .split(":")
    .map((part) => Number(part || 0));
  return hours * 60 + minutes;
}

function computeWorkedMinutes(day) {
  const start = parseMinutes(day.startTime);
  const end = parseMinutes(day.endTime);
  const breakStart = day.breakStart ? parseMinutes(day.breakStart) : null;
  const breakEnd = day.breakEnd ? parseMinutes(day.breakEnd) : null;
  const raw = Math.max(end - start, 0);
  const breakMinutes =
    breakStart !== null && breakEnd !== null ? Math.max(breakEnd - breakStart, 0) : 0;
  return Math.max(raw - breakMinutes, 0);
}

function formatHours(totalMinutes) {
  return Number((Number(totalMinutes || 0) / 60).toFixed(2));
}

function normalizeDateTime(value) {
  return String(value || "").trim().replace("T", " ");
}

function isPresenceActive(value) {
  return value === true || value === 1 || value === "1";
}

function isDesktopOnline(lastSeenAt, presenceActive = true) {
  if (!isPresenceActive(presenceActive)) {
    return false;
  }
  if (!lastSeenAt) {
    return false;
  }
  const timestamp = new Date(lastSeenAt).getTime();
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return Date.now() - timestamp <= onlineWindowMs;
}

function normalizeIdleMilliseconds(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.min(Math.round(parsed), maxReportedIdleMs);
}

function withDesktopPresence(
  entity,
  columnName = "desktop_last_seen_at",
  activeColumnName = "desktop_presence_active"
) {
  if (!entity) {
    return entity;
  }
  const lastSeenAt = entity[columnName] || null;
  const presenceActive =
    Object.prototype.hasOwnProperty.call(entity, activeColumnName)
      ? entity[activeColumnName]
      : 1;
  return {
    ...entity,
    desktop_last_seen_at: lastSeenAt,
    desktop_presence_active: presenceActive,
    is_desktop_online: isDesktopOnline(lastSeenAt, presenceActive),
  };
}

function withTraineeRowPresence(row) {
  const presenceActive = row.trainee_desktop_presence_active ?? 0;
  return {
    ...row,
    desktop_last_seen_at: row.trainee_desktop_last_seen_at || null,
    desktop_presence_active: presenceActive,
    is_desktop_online: isDesktopOnline(row.trainee_desktop_last_seen_at, presenceActive),
  };
}

async function emitDesktopPresenceUpdate(user) {
  if (!user?.id) return;
  const audienceIds = await trainingWorkspaceModel.getPresenceAudienceUserIds(user.id);
  const payload = {
    userId: Number(user.id),
    user: withDesktopPresence(user),
    onlineWindowSeconds: onlineWindowMs / 1000,
  };

  [...new Set([...audienceIds, Number(user.id)])]
    .filter(Boolean)
    .forEach((recipientId) => emitToUser(recipientId, "desktop_presence:update", payload));
}

function sanitizeSharedProjectPath(value) {
  const normalized = String(value || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .trim();
  const parts = normalized.split("/").filter(Boolean);

  if (!parts.length || normalized.includes("\0")) {
    return null;
  }
  if (parts.some((part) => part === "." || part === ".." || part.includes(":"))) {
    return null;
  }

  return parts.join("/");
}

function normalizeSharedProjectFiles(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .slice(0, maxSharedProjectFiles)
    .map((file) => {
      const relativePath = sanitizeSharedProjectPath(file?.relativePath || file?.relative_path);
      const content = typeof file?.content === "string" ? file.content : "";
      const encoding = file?.encoding === "base64" ? "base64" : "utf8";
      let fileSize = Buffer.byteLength(content, "utf8");
      if (encoding === "base64") {
        try {
          fileSize = Buffer.from(content, "base64").length;
        } catch (_error) {
          return null;
        }
      }
      if (!relativePath || fileSize > maxSharedProjectFileBytes) {
        return null;
      }

      return {
        relativePath,
        content,
        encoding,
        language: encoding === "utf8" && file?.language ? String(file.language).slice(0, 50) : null,
        fileSize,
      };
    })
    .filter(Boolean);
}

function normalizeCodeProjectFiles(value) {
  return normalizeSharedProjectFiles(value);
}

function canAccessCodeProject(project, user) {
  if (!project || !user) {
    return false;
  }
  if (user.role === "trainee") {
    return Number(project.trainee_id) === Number(user.id);
  }
  if (user.role === "trainer") {
    return (
      Number(project.trainer_id) === Number(user.id) ||
      Number(project.owner_user_id) === Number(user.id) ||
      (Number(project.share_with_company_trainers) === 1 &&
        project.company_id &&
        user.company_id &&
        Number(project.company_id) === Number(user.company_id))
    );
  }
  return false;
}

function canManageCodeProjectSharing(project, user) {
  return (
    user?.role === "trainer" &&
    project &&
    (Number(project.trainer_id) === Number(user.id) || Number(project.owner_user_id) === Number(user.id))
  );
}

async function resolveProjectAssignmentForUser(req, traineeId) {
  if (req.user.role === "trainer") {
    return verifyTrainerOwnsTrainee(req.user.id, traineeId);
  }
  if (req.user.role === "trainee" && Number(req.user.id) === Number(traineeId)) {
    return trainingWorkspaceModel.getTraineeAssignment(traineeId);
  }
  return null;
}

function classifyAttachment(file) {
  const mime = String(file?.mimetype || "").toLowerCase();
  const originalName = String(file?.originalname || "").toLowerCase();

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (originalName.endsWith(".zip") || originalName.endsWith(".rar")) return "archive";
  if (
    originalName.endsWith(".csv") ||
    originalName.endsWith(".json") ||
    originalName.endsWith(".md") ||
    originalName.endsWith(".txt")
  ) {
    return "data";
  }
  if (
    mime.includes("pdf") ||
    mime.includes("document") ||
    mime.includes("sheet") ||
    mime.includes("presentation")
  ) {
    return "document";
  }

  return "other";
}

function normalizeTaskKind(value) {
  const allowed = new Set([
    "general",
    "programming",
    "reading",
    "video",
    "research",
    "practice",
    "meeting",
    "documentation",
  ]);
  const normalized = String(value || "general").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : "general";
}

function normalizePriority(value) {
  const allowed = new Set(["low", "medium", "high", "urgent"]);
  const normalized = String(value || "medium").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : "medium";
}

function normalizeResourceType(value) {
  const allowed = new Set([
    "article",
    "video",
    "document",
    "repository",
    "image",
    "checklist",
    "template",
    "other",
  ]);
  const normalized = String(value || "other").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : "other";
}

function normalizeTaskWorkflowStatus(value) {
  const allowed = new Set(["todo", "in_progress", "submitted", "needs_revision", "done", "cancelled"]);
  const normalized = String(value || "").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : null;
}

function normalizeReviewCommentStatus(value) {
  const allowed = new Set(["open", "still_working", "resolved"]);
  const normalized = String(value || "").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : null;
}

function normalizeReviewDecision(value) {
  const allowed = new Set(["pending", "approved", "request_changes", "needs_discussion"]);
  const normalized = String(value || "").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : null;
}

function normalizeReviewCommentScope(value) {
  const allowed = new Set(["line", "block", "file"]);
  const normalized = String(value || "line").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : "line";
}

function normalizeReviewCommentType(value) {
  const allowed = new Set(["note", "suggestion", "warning"]);
  const normalized = String(value || "note").trim().toLowerCase();
  return allowed.has(normalized) ? normalized : "note";
}

function normalizeRating(value) {
  const rating = Number(value || 3);
  if (!Number.isFinite(rating)) return 3;
  return Math.min(5, Math.max(1, Math.round(rating)));
}

function normalizeStudioEventType(value) {
  const normalized = String(value || "workspace").trim().toLowerCase();
  return /^[a-z0-9_-]{1,60}$/.test(normalized) ? normalized : "workspace";
}

function composeSubmissions(submissions, attachments) {
  const attachmentMap = new Map();
  for (const item of attachments) {
    const submissionId = Number(item.submission_id);
    if (!attachmentMap.has(submissionId)) {
      attachmentMap.set(submissionId, []);
    }
    attachmentMap.get(submissionId).push(item);
  }

  return submissions.map((submission) => ({
    ...submission,
    attachments: attachmentMap.get(Number(submission.id)) || [],
  }));
}

async function verifyTrainerOwnsTrainee(trainerId, traineeId) {
  return trainingWorkspaceModel.getTrainerAssignment({ trainerId, traineeId });
}

async function resolveVisibleTrainee(req, traineeId) {
  if (req.user.role === "trainer") {
    return verifyTrainerOwnsTrainee(req.user.id, traineeId);
  }
  if (req.user.role === "trainee" && Number(req.user.id) === Number(traineeId)) {
    return trainingWorkspaceModel.getTraineeAssignment(traineeId);
  }
  return null;
}

async function syncProgressHours({ traineeId, trainerId, companyId }) {
  if (!companyId) {
    return null;
  }

  const hoursSummary = await trainingWorkspaceModel.getAttendanceHoursSummary(traineeId);
  const existing = await progressModel.getProgressRecord({ traineeId, trainerId, companyId });

  return progressModel.upsertTraineeProgress({
    traineeId,
    trainerId,
    companyId,
    trainingHours: formatHours(hoursSummary.total_minutes),
    trainerEvaluation: existing?.trainer_evaluation || null,
  });
}

async function buildTraineeWorkspace(traineeId) {
  const today = new Date().toISOString().slice(0, 10);
  const [assignment, tasks, schedule, attendance, todayAttendance, hoursSummary, meetings, trainee, resources, announcements] = await Promise.all([
    trainingWorkspaceModel.getTraineeAssignment(traineeId),
    trainingWorkspaceModel.getTasksForTrainee(traineeId),
    trainingWorkspaceModel.getWeeklySchedule(traineeId),
    trainingWorkspaceModel.getAttendanceForTrainee(traineeId),
    trainingWorkspaceModel.getAttendanceForDate(traineeId, today),
    trainingWorkspaceModel.getAttendanceHoursSummary(traineeId),
    trainingWorkspaceModel.getMeetingsForTrainee(traineeId),
    userModel.getUserById(traineeId),
    trainingWorkspaceModel.getTrainingResourcesForTrainee(traineeId),
    trainingWorkspaceModel.getAnnouncementsForTrainee(traineeId),
  ]);

  return {
    trainee: withDesktopPresence(trainee),
    assignment: assignment
      ? {
          ...assignment,
          trainee_is_desktop_online: isDesktopOnline(
            assignment.trainee_desktop_last_seen_at,
            assignment.trainee_desktop_presence_active
          ),
          trainer_is_desktop_online: isDesktopOnline(
            assignment.trainer_desktop_last_seen_at,
            assignment.trainer_desktop_presence_active
          ),
        }
      : null,
    tasks,
    schedule,
    attendance,
    todayAttendance,
    hoursSummary: {
      totalMinutes: Number(hoursSummary.total_minutes || 0),
      totalHours: formatHours(hoursSummary.total_minutes),
      attendedDays: Number(hoursSummary.attended_days || 0),
      markedDays: Number(hoursSummary.marked_days || 0),
    },
    meetings,
    resources,
    announcements,
  };
}

function buildWeeklyReportStatusLabel(status) {
  switch (String(status || '').trim().toLowerCase()) {
    case 'viewed':
      return 'Viewed';
    case 'needs_revision':
      return 'Needs Revision';
    default:
      return 'Submitted';
  }
}

async function resolveReportAccess(req, requestedTraineeId) {
  const traineeId = Number(requestedTraineeId || req.query?.traineeId || req.body?.traineeId || req.user.id);
  if (!traineeId) {
    return null;
  }

  const trainee = await userModel.getUserById(traineeId);
  if (!trainee) {
    return null;
  }

  let assignment = null;
  if (req.user.role === "trainer") {
    assignment = await verifyTrainerOwnsTrainee(req.user.id, traineeId);
    if (!assignment) {
      return null;
    }
  } else if (req.user.role === "trainee" && Number(req.user.id) === traineeId) {
    assignment = await trainingWorkspaceModel.getTraineeAssignment(traineeId);
  } else {
    return null;
  }

  let companyId = Number(trainee.company_id || 0) || null;
  if (!companyId && assignment?.trainer_id) {
    const trainer = await userModel.getUserById(assignment.trainer_id);
    companyId = Number(trainer?.company_id || 0) || null;
  }
  if (!companyId && req.user.company_id) {
    companyId = Number(req.user.company_id || 0) || null;
  }
  if (!companyId) {
    return null;
  }

  const company = await companyModel.getCompanyById(companyId);
  if (!company) {
    return null;
  }
  return {
    traineeId,
    trainee,
    assignment,
    company,
  };
}

async function buildReportsOverviewPayload({ trainee, assignment, company }) {
  const weeklyReports = await trainingReportModel.getWeeklyReportsForTrainee(trainee.id);
  const { weekYear, weekNumber } = trainingReportModel.getIsoWeekParts(new Date());
  const currentWeeklyReport =
    weeklyReports.find(
      (item) =>
        Number(item.week_year) === Number(weekYear) &&
        Number(item.week_number) === Number(weekNumber)
    ) || null;
  const hasWeeklyReportForCurrentWeek = Boolean(currentWeeklyReport);
  const canEditCurrentWeeklyReport =
    String(currentWeeklyReport?.status || "").trim().toLowerCase() ===
    "needs_revision";
  const canCreateWeeklyReport = !hasWeeklyReportForCurrentWeek;
  const finalQuestions = await trainingReportModel.getFinalReportQuestionsByCompany(company.id);
  const finalReport = await trainingReportModel.getFinalReportByTrainee(trainee.id);
  const hoursSummary = await trainingWorkspaceModel.getAttendanceHoursSummary(trainee.id);
  const completedHours = formatHours(hoursSummary.total_minutes || 0);
  const requiredHours = Number(company.required_training_hours || 0);

  return {
    weeklyReports: weeklyReports.map((item) => ({
      ...item,
      status_label: buildWeeklyReportStatusLabel(item.status),
    })),
    currentWeeklyReport: currentWeeklyReport
      ? {
          ...currentWeeklyReport,
          status_label: buildWeeklyReportStatusLabel(currentWeeklyReport.status),
        }
      : null,
    currentWeek: {
      weekYear,
      weekNumber,
    },
    hasWeeklyReportForCurrentWeek,
    canCreateWeeklyReport,
    canEditCurrentWeeklyReport,
    finalReportQuestions: finalQuestions,
    finalReport,
    requiredTrainingHours: requiredHours,
    completedTrainingHours: completedHours,
    canSubmitFinalReport:
      finalQuestions.length > 0 &&
      requiredHours > 0 &&
      completedHours >= requiredHours &&
      !finalReport,
    shouldShowFinalReportPrompt:
      finalQuestions.length > 0 && requiredHours > 0 && completedHours >= requiredHours,
    trainee: {
      id: trainee.id,
      full_name: trainee.full_name,
      email: trainee.email,
      university_id: trainee.university_id || null,
    },
    trainer: assignment
      ? {
          id: assignment.trainer_id,
          full_name: assignment.trainer_name,
          email: assignment.trainer_email || null,
        }
      : null,
    company: {
      id: company.id,
      name: company.name,
      required_training_hours: requiredHours,
    },
  };
}

async function buildEmptyReportsOverviewPayload({ trainee, company }) {
  const finalQuestions = await trainingReportModel.getFinalReportQuestionsByCompany(company.id);
  const finalReport = await trainingReportModel.getFinalReportByTrainee(trainee.id);
  const hoursSummary = await trainingWorkspaceModel.getAttendanceHoursSummary(trainee.id);
  const completedHours = formatHours(hoursSummary.total_minutes || 0);
  const requiredHours = Number(company.required_training_hours || 0);

  return {
    weeklyReports: [],
    currentWeeklyReport: null,
    currentWeek: trainingReportModel.getIsoWeekParts(new Date()),
    hasWeeklyReportForCurrentWeek: false,
    canCreateWeeklyReport: false,
    canEditCurrentWeeklyReport: false,
    finalReportQuestions: finalQuestions,
    finalReport,
    requiredTrainingHours: requiredHours,
    completedTrainingHours: completedHours,
    canSubmitFinalReport: false,
    shouldShowFinalReportPrompt:
      finalQuestions.length > 0 && requiredHours > 0 && completedHours >= requiredHours,
    trainee: {
      id: trainee.id,
      full_name: trainee.full_name,
      email: trainee.email,
      university_id: trainee.university_id || null,
    },
    trainer: null,
    company: {
      id: company.id,
      name: company.name,
      required_training_hours: requiredHours,
    },
  };
}

async function getWorkspace(req, res, next) {
  try {
    if (!["trainer", "trainee"].includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden for this role" });
    }

    if (req.user.role === "trainer") {
      const trainees = await trainingWorkspaceModel.getTrainerTrainees(req.user.id);
      return res.json({ role: "trainer", trainees: trainees.map(withTraineeRowPresence) });
    }

    const workspace = await buildTraineeWorkspace(req.user.id);
    return res.json({ role: "trainee", ...workspace });
  } catch (error) {
    return next(error);
  }
}

async function getReportsOverview(req, res, next) {
  try {
    const access = await resolveReportAccess(req, req.query?.traineeId);
    if (!access) {
      if (req.user.role === "trainee") {
        const trainee = await userModel.getUserById(req.user.id);
        if (trainee?.company_id) {
          const company = await companyModel.getCompanyById(trainee.company_id);
          if (company) {
            const payload = await buildEmptyReportsOverviewPayload({ trainee, company });
            return res.json(payload);
          }
        }
      }
      return res.status(404).json({ message: "Trainee report context not found" });
    }

    const payload = await buildReportsOverviewPayload(access);
    return res.json(payload);
  } catch (error) {
    return next(error);
  }
}

async function submitWeeklyReport(req, res, next) {
  try {
    if (req.user.role !== "trainee") {
      return res.status(403).json({ message: "Only trainees can submit weekly reports" });
    }

    const access = await resolveReportAccess(req, req.user.id);
    if (!access) {
      return res.status(404).json({ message: "Assignment not found for this trainee" });
    }
    if (!access.assignment?.trainer_id) {
      return res.status(409).json({ message: "You need an assigned trainer before submitting weekly reports" });
    }

    const summary = String(req.body?.summary || "").trim();
    if (!summary) {
      return res.status(400).json({ message: "summary is required" });
    }

    const { weekYear, weekNumber } = trainingReportModel.getIsoWeekParts(new Date());
    const existing = await trainingReportModel.getWeeklyReportByWeek({
      traineeId: access.traineeId,
      weekYear,
      weekNumber,
    });

    if (existing?.status === "viewed") {
      return res.status(400).json({ message: "This weekly report was already approved and cannot be edited" });
    }
    if (existing?.status === "submitted") {
      return res.status(400).json({ message: "This weekly report was already sent and is waiting for review" });
    }

    const report = await trainingReportModel.upsertWeeklyReport({
      traineeId: access.traineeId,
      trainerId: Number(access.assignment.trainer_id),
      companyId: Number(access.company.id),
      weekYear,
      weekNumber,
      summary,
    });

    return res.status(201).json({
      message: "Weekly report submitted successfully",
      report: {
        ...report,
        status_label: buildWeeklyReportStatusLabel(report.status),
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function reviewWeeklyReport(req, res, next) {
  try {
    if (req.user.role !== "trainer") {
      return res.status(403).json({ message: "Only trainers can review weekly reports" });
    }

    const reportId = Number(req.params.reportId);
    const { decision, trainerComment } = req.body || {};
    if (!reportId) {
      return res.status(400).json({ message: "Valid reportId is required" });
    }
    const normalizedDecision = String(decision || "").trim().toLowerCase();
    if (!["viewed", "needs_revision"].includes(normalizedDecision)) {
      return res.status(400).json({ message: "decision must be viewed or needs_revision" });
    }

    const existing = await trainingReportModel.getWeeklyReportById(reportId);
    if (!existing) {
      return res.status(404).json({ message: "Weekly report not found" });
    }

    const assignment = await verifyTrainerOwnsTrainee(req.user.id, existing.trainee_id);
    if (!assignment) {
      return res.status(403).json({ message: "You can review reports for your trainee only" });
    }
    if (normalizedDecision === "needs_revision" && !String(trainerComment || "").trim()) {
      return res.status(400).json({ message: "trainerComment is required when requesting changes" });
    }

    const report = await trainingReportModel.reviewWeeklyReport({
      reportId,
      trainerId: req.user.id,
      status: normalizedDecision,
      trainerComment:
        normalizedDecision === "needs_revision" ? String(trainerComment).trim() : null,
    });

    return res.json({
      message:
        normalizedDecision === "viewed"
          ? "Weekly report marked as viewed"
          : "Weekly report sent back for revision",
      report: {
        ...report,
        status_label: buildWeeklyReportStatusLabel(report.status),
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function submitFinalReport(req, res, next) {
  try {
    if (req.user.role !== "trainee") {
      return res.status(403).json({ message: "Only trainees can submit final reports" });
    }

    const access = await resolveReportAccess(req, req.user.id);
    if (!access) {
      return res.status(404).json({ message: "Assignment not found for this trainee" });
    }
    if (!access.assignment?.trainer_id) {
      return res.status(409).json({ message: "You need an assigned trainer before submitting the final report" });
    }

    const questions = await trainingReportModel.getFinalReportQuestionsByCompany(access.company.id);
    if (!questions.length) {
      return res.status(400).json({ message: "No final report questions are configured for this company" });
    }

    const hoursSummary = await trainingWorkspaceModel.getAttendanceHoursSummary(access.traineeId);
    const completedHours = formatHours(hoursSummary.total_minutes || 0);
    const requiredHours = Number(access.company.required_training_hours || 0);
    if (completedHours < requiredHours) {
      return res.status(400).json({ message: "The trainee has not completed the required training hours yet" });
    }

    const rawAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const normalizedAnswers = questions.map((question) => {
      const match = rawAnswers.find((item) => Number(item?.questionId) === Number(question.id));
      return {
        questionId: Number(question.id),
        answerText: String(match?.answerText || "").trim(),
      };
    });
    if (normalizedAnswers.some((item) => !item.answerText)) {
      return res.status(400).json({ message: "All final report questions must be answered" });
    }

    const report = await trainingReportModel.submitFinalReport({
      traineeId: access.traineeId,
      trainerId: Number(access.assignment.trainer_id),
      companyId: Number(access.company.id),
      answers: normalizedAnswers,
    });

    return res.status(201).json({
      message: "Final report submitted successfully",
      report,
    });
  } catch (error) {
    return next(error);
  }
}

async function getTraineeWorkspace(req, res, next) {
  try {
    const traineeId = Number(req.params.traineeId);
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === traineeId)) {
      return res.status(403).json({ message: "You cannot access this trainee workspace" });
    }

    const workspace = await buildTraineeWorkspace(traineeId);
    return res.json(workspace);
  } catch (error) {
    return next(error);
  }
}

async function touchPresence(req, res, next) {
  try {
    const idleMilliseconds = normalizeIdleMilliseconds(req.body?.idleMilliseconds);
    const user = await trainingWorkspaceModel.touchDesktopPresence(req.user.id, {
      idleMilliseconds,
    });
    const presenceUser = withDesktopPresence(user);
    await emitDesktopPresenceUpdate(user);
    return res.json({ user: presenceUser, onlineWindowSeconds: onlineWindowMs / 1000 });
  } catch (error) {
    return next(error);
  }
}

async function clearPresence(req, res, next) {
  try {
    const user = await trainingWorkspaceModel.clearDesktopPresence(req.user.id);
    const presenceUser = withDesktopPresence(user);
    await emitDesktopPresenceUpdate(user);
    return res.json({ user: presenceUser, onlineWindowSeconds: onlineWindowMs / 1000 });
  } catch (error) {
    return next(error);
  }
}

async function getTraineePresence(req, res, next) {
  try {
    const traineeId = Number(req.params.traineeId);
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === traineeId)) {
      return res.status(403).json({ message: "You cannot access this trainee presence" });
    }

    const trainee = await trainingWorkspaceModel.getTraineePresence(traineeId);
    if (!trainee) {
      return res.status(404).json({ message: "Trainee not found" });
    }

    return res.json({ trainee: withDesktopPresence(trainee), onlineWindowSeconds: onlineWindowMs / 1000 });
  } catch (error) {
    return next(error);
  }
}

async function getSharedProject(req, res, next) {
  try {
    const traineeId = Number(req.params.traineeId);
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === traineeId)) {
      return res.status(403).json({ message: "You cannot access this shared project" });
    }

    const project = await trainingWorkspaceModel.getSharedProjectForTrainee(traineeId, {
      includeFiles: true,
    });
    return res.json({ project });
  } catch (error) {
    return next(error);
  }
}

async function saveSharedProject(req, res, next) {
  try {
    const traineeId = Number(req.params.traineeId);
    const name = String(req.body?.name || "Shared project").trim();
    const description = req.body?.description ? String(req.body.description).trim() : null;

    if (!traineeId || !name) {
      return res.status(400).json({ message: "Valid traineeId and project name are required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === traineeId)) {
      return res.status(403).json({ message: "You cannot update this shared project" });
    }

    const assignment = visible || (await trainingWorkspaceModel.getTraineeAssignment(traineeId));
    if (!assignment?.trainer_id) {
      return res.status(400).json({ message: "This trainee has no trainer assignment yet" });
    }

    const files = normalizeSharedProjectFiles(req.body?.files);
    if (Array.isArray(req.body?.files) && req.body.files.length > maxSharedProjectFiles) {
      return res.status(400).json({ message: `Shared project can include up to ${maxSharedProjectFiles} text files` });
    }

    const project = await trainingWorkspaceModel.upsertSharedProject({
      traineeId,
      trainerId: assignment.trainer_id,
      name: name.slice(0, 180),
      description,
      updatedByUserId: req.user.id,
      files,
    });

    return res.status(201).json({ project });
  } catch (error) {
    return next(error);
  }
}

async function listCodeProjects(req, res, next) {
  try {
    const currentUser = await userModel.getUserById(req.user.id);
    if (!currentUser) {
      return res.status(404).json({ message: "User not found" });
    }
    const projects = await trainingWorkspaceModel.listCodeProjectsForUser(currentUser);
    return res.json({ projects });
  } catch (error) {
    return next(error);
  }
}

async function createCodeProject(req, res, next) {
  try {
    const traineeId = Number(req.body?.traineeId || (req.user.role === "trainee" ? req.user.id : 0));
    const name = String(req.body?.name || "Shared project").trim().slice(0, 180);
    const description = req.body?.description ? String(req.body.description).trim() : null;
    const files = normalizeCodeProjectFiles(req.body?.files);

    if (!traineeId || !name) {
      return res.status(400).json({ message: "Valid traineeId and project name are required" });
    }

    const assignment = await resolveProjectAssignmentForUser(req, traineeId);
    if (!assignment?.trainer_id) {
      return res.status(403).json({ message: "You cannot create a project for this trainee" });
    }

    if (Array.isArray(req.body?.files) && req.body.files.length > maxSharedProjectFiles) {
      return res.status(400).json({ message: `Project can include up to ${maxSharedProjectFiles} files` });
    }

    const trainer = await userModel.getUserById(assignment.trainer_id);
    const currentUser = await userModel.getUserById(req.user.id);
    const shareWithCompanyTrainers =
      req.user.role === "trainer" && Boolean(req.body?.shareWithCompanyTrainers);

    const project = await trainingWorkspaceModel.createCodeProject({
      traineeId,
      trainerId: assignment.trainer_id,
      ownerUserId: req.user.id,
      companyId: trainer?.company_id || currentUser?.company_id || null,
      name,
      description,
      shareWithCompanyTrainers,
      updatedByUserId: req.user.id,
      files,
    });

    const snapshot = await trainingWorkspaceModel.getCodeProjectSnapshot(project.id);
    return res.status(201).json({ project: snapshot });
  } catch (error) {
    return next(error);
  }
}

async function getCodeProject(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    if (!projectId) {
      return res.status(400).json({ message: "Valid projectId is required" });
    }

    const currentUser = await userModel.getUserById(req.user.id);
    const project = await trainingWorkspaceModel.getCodeProjectSnapshot(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }
    if (!canAccessCodeProject(project, currentUser)) {
      return res.status(403).json({ message: "You cannot access this project" });
    }

    return res.json({ project });
  } catch (error) {
    return next(error);
  }
}

async function replaceCodeProjectSnapshot(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    if (!projectId) {
      return res.status(400).json({ message: "Valid projectId is required" });
    }

    const currentUser = await userModel.getUserById(req.user.id);
    const project = await trainingWorkspaceModel.getCodeProjectById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }
    if (!canAccessCodeProject(project, currentUser)) {
      return res.status(403).json({ message: "You cannot update this project" });
    }

    const files = normalizeCodeProjectFiles(req.body?.files);
    if (Array.isArray(req.body?.files) && req.body.files.length > maxSharedProjectFiles) {
      return res.status(400).json({ message: `Project can include up to ${maxSharedProjectFiles} files` });
    }

    const updatedProject = await trainingWorkspaceModel.replaceCodeProjectSnapshot({
      projectId,
      files,
      updatedByUserId: req.user.id,
    });

    return res.json({ project: updatedProject });
  } catch (error) {
    return next(error);
  }
}

async function updateCodeProjectFile(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    const files = normalizeCodeProjectFiles([req.body || {}]);
    const file = files[0];
    if (!projectId || !file) {
      return res.status(400).json({ message: "Valid projectId and file payload are required" });
    }

    const currentUser = await userModel.getUserById(req.user.id);
    const project = await trainingWorkspaceModel.getCodeProjectById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }
    if (!canAccessCodeProject(project, currentUser)) {
      return res.status(403).json({ message: "You cannot update this project" });
    }

    const updatedFile = await trainingWorkspaceModel.updateCodeProjectFile({
      projectId,
      relativePath: file.relativePath,
      content: file.content,
      encoding: file.encoding,
      language: file.language,
      fileSize: file.fileSize,
      updatedByUserId: req.user.id,
    });

    const updatedProject = await trainingWorkspaceModel.getCodeProjectById(projectId);
    return res.json({ file: updatedFile, project: updatedProject });
  } catch (error) {
    return next(error);
  }
}

async function updateCodeProjectSharing(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    if (!projectId) {
      return res.status(400).json({ message: "Valid projectId is required" });
    }

    const currentUser = await userModel.getUserById(req.user.id);
    const project = await trainingWorkspaceModel.getCodeProjectById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }
    if (!canManageCodeProjectSharing(project, currentUser)) {
      return res.status(403).json({ message: "Only the trainer owner can change company sharing" });
    }

    const updatedProject = await trainingWorkspaceModel.updateCodeProjectSharing({
      projectId,
      shareWithCompanyTrainers: Boolean(req.body?.shareWithCompanyTrainers),
      updatedByUserId: req.user.id,
    });

    return res.json({ project: updatedProject });
  } catch (error) {
    return next(error);
  }
}

async function createTask(req, res, next) {
  try {
    const { traineeId, title, description, taskKind, priority, estimatedMinutes, resourceLink, dueAt } = req.body || {};
    const numericTraineeId = Number(traineeId);

    if (!numericTraineeId || !title || !dueAt) {
      return res.status(400).json({ message: "traineeId, title, and dueAt are required" });
    }

    const assignment = await verifyTrainerOwnsTrainee(req.user.id, numericTraineeId);
    if (!assignment) {
      return res.status(403).json({ message: "This trainee is not assigned to you" });
    }

    const task = await trainingWorkspaceModel.createTask({
      traineeId: numericTraineeId,
      trainerId: req.user.id,
      title: String(title).trim(),
      description: description ? String(description).trim() : null,
      taskKind: normalizeTaskKind(taskKind),
      priority: normalizePriority(priority),
      estimatedMinutes: Math.max(Number(estimatedMinutes || 0), 0),
      resourceLink: resourceLink ? String(resourceLink).trim() : null,
      dueAt: normalizeDateTime(dueAt),
    });

    return res.status(201).json({ task });
  } catch (error) {
    return next(error);
  }
}

async function updateTaskStatus(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    const nextStatus = normalizeTaskWorkflowStatus(req.body?.status);
    if (!taskId || !nextStatus) {
      return res.status(400).json({ message: "Valid taskId and status are required" });
    }

    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    const isTrainerOwner = req.user.role === "trainer" && Number(task.trainer_id) === Number(req.user.id);
    const isTraineeOwner = req.user.role === "trainee" && Number(task.trainee_id) === Number(req.user.id);

    if (!isTrainerOwner && !isTraineeOwner) {
      return res.status(403).json({ message: "You cannot update this task" });
    }

    if (isTraineeOwner && ["cancelled", "done"].includes(nextStatus)) {
      return res.status(403).json({ message: "Trainee cannot set this task status directly" });
    }

    if (isTrainerOwner && nextStatus === "submitted") {
      return res.status(403).json({ message: "Trainer cannot mark a task as submitted" });
    }

    const updatedTask = await trainingWorkspaceModel.updateTaskStatus({
      taskId,
      status: nextStatus,
    });

    return res.json({ task: updatedTask });
  } catch (error) {
    return next(error);
  }
}

async function updateTaskDeadline(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    const dueAt = String(req.body?.dueAt || "").trim();
    if (!taskId || !dueAt) {
      return res.status(400).json({ message: "Valid taskId and dueAt are required" });
    }
    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }
    const isTrainerOwner = req.user.role === "trainer" && Number(task.trainer_id) === Number(req.user.id);
    if (!isTrainerOwner) {
      return res.status(403).json({ message: "Only trainer can update deadline" });
    }
    const status = String(task.status || "").trim().toLowerCase();
    if (!["todo", "in_progress"].includes(status)) {
      return res.status(409).json({ message: "Deadline can be changed only for todo or in_progress tasks" });
    }
    const updatedTask = await trainingWorkspaceModel.updateTaskDeadline({
      taskId,
      dueAt: normalizeDateTime(dueAt),
    });
    return res.json({ task: updatedTask });
  } catch (error) {
    return next(error);
  }
}

async function deleteTask(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    if (!taskId) {
      return res.status(400).json({ message: "Valid taskId is required" });
    }
    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }
    const isTrainerOwner = req.user.role === "trainer" && Number(task.trainer_id) === Number(req.user.id);
    if (!isTrainerOwner) {
      return res.status(403).json({ message: "Only trainer can delete this task" });
    }
    const status = String(task.status || "").trim().toLowerCase();
    if (!["todo", "in_progress"].includes(status)) {
      return res.status(409).json({ message: "Only todo or in_progress task can be deleted" });
    }
    await trainingWorkspaceModel.deleteTask(taskId);
    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
}

async function getTaskDetails(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    if (!taskId) {
      return res.status(400).json({ message: "Valid taskId is required" });
    }

    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    const isTrainerOwner = req.user.role === "trainer" && Number(task.trainer_id) === Number(req.user.id);
    const isTraineeOwner = req.user.role === "trainee" && Number(task.trainee_id) === Number(req.user.id);
    if (!isTrainerOwner && !isTraineeOwner) {
      return res.status(403).json({ message: "You cannot access this task" });
    }

    const [comments, attachments, submissions, submissionAttachments] = await Promise.all([
      trainingWorkspaceModel.getTaskComments(taskId),
      trainingWorkspaceModel.getTaskAttachments(taskId),
      trainingWorkspaceModel.getTaskSubmissions(taskId),
      trainingWorkspaceModel.getSubmissionAttachmentsByTask(taskId),
    ]);

    return res.json({
      task,
      comments,
      attachments,
      submissions: composeSubmissions(submissions, submissionAttachments),
    });
  } catch (error) {
    return next(error);
  }
}

async function addTaskComment(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    const body = String(req.body?.body || "").trim();
    if (!taskId || !body) {
      return res.status(400).json({ message: "Valid taskId and body are required" });
    }

    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    const isTrainerOwner = req.user.role === "trainer" && Number(task.trainer_id) === Number(req.user.id);
    const isTraineeOwner = req.user.role === "trainee" && Number(task.trainee_id) === Number(req.user.id);
    if (!isTrainerOwner && !isTraineeOwner) {
      return res.status(403).json({ message: "You cannot comment on this task" });
    }

    const comment = await trainingWorkspaceModel.createTaskComment({
      taskId,
      authorUserId: req.user.id,
      body,
    });

    return res.status(201).json({ comment });
  } catch (error) {
    return next(error);
  }
}

async function addTaskAttachments(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    if (!taskId) {
      return res.status(400).json({ message: "Valid taskId is required" });
    }

    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    const isTrainerOwner = req.user.role === "trainer" && Number(task.trainer_id) === Number(req.user.id);
    const isTraineeOwner = req.user.role === "trainee" && Number(task.trainee_id) === Number(req.user.id);
    if (!isTrainerOwner && !isTraineeOwner) {
      return res.status(403).json({ message: "You cannot attach files to this task" });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (!files.length) {
      return res.status(400).json({ message: "At least one attachment is required" });
    }

    const attachments = await trainingWorkspaceModel.createTaskAttachments({
      taskId,
      uploadedByUserId: req.user.id,
      attachments: files.map((file) => ({
        filePath: `/uploads/training-task-files/${file.filename}`,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        attachmentKind: classifyAttachment(file),
      })),
    });

    return res.status(201).json({ attachments });
  } catch (error) {
    return next(error);
  }
}

async function submitTaskWork(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    const submissionNote = String(req.body?.submissionNote || "").trim();
    const submissionLink = String(req.body?.submissionLink || "").trim();
    const files = Array.isArray(req.files) ? req.files : [];

    if (!taskId) {
      return res.status(400).json({ message: "Valid taskId is required" });
    }

    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    if (req.user.role !== "trainee" || Number(task.trainee_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "Only the assigned trainee can submit this task" });
    }

    if (!submissionNote && !submissionLink && !files.length) {
      return res.status(400).json({ message: "Add a note, link, or at least one file before submitting" });
    }

    const submission = await trainingWorkspaceModel.createTaskSubmission({
      taskId,
      submittedByUserId: req.user.id,
      submissionNote,
      submissionLink,
    });

    const attachments = await trainingWorkspaceModel.createTaskSubmissionAttachments({
      submissionId: submission.id,
      uploadedByUserId: req.user.id,
      attachments: files.map((file) => ({
        filePath: `/uploads/training-task-files/${file.filename}`,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        attachmentKind: classifyAttachment(file),
      })),
    });

    const updatedTask = await trainingWorkspaceModel.updateTaskStatus({
      taskId,
      status: "submitted",
    });

    return res.status(201).json({
      task: updatedTask,
      submission: {
        ...submission,
        attachments,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function reviewTaskSubmission(req, res, next) {
  try {
    const taskId = Number(req.params.taskId);
    const submissionId = Number(req.params.submissionId);
    const decision = String(req.body?.decision || "").trim().toLowerCase();
    const trainerFeedback = String(req.body?.trainerFeedback || "").trim();

    if (!taskId || !submissionId || !["approved", "needs_revision"].includes(decision)) {
      return res.status(400).json({ message: "Valid taskId, submissionId, and decision are required" });
    }

    const task = await trainingWorkspaceModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    if (req.user.role !== "trainer" || Number(task.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "Only the trainer who owns this task can review it" });
    }

    const submissions = await trainingWorkspaceModel.getTaskSubmissions(taskId);
    const submission = submissions.find((item) => Number(item.id) === submissionId);
    if (!submission) {
      return res.status(404).json({ message: "Submission not found for this task" });
    }

    const reviewedSubmission = await trainingWorkspaceModel.reviewTaskSubmission({
      submissionId,
      status: decision,
      trainerFeedback,
      reviewedByUserId: req.user.id,
    });

    const updatedTask = await trainingWorkspaceModel.updateTaskStatus({
      taskId,
      status: decision === "approved" ? "done" : "needs_revision",
    });

    return res.json({
      task: updatedTask,
      submission: reviewedSubmission,
    });
  } catch (error) {
    return next(error);
  }
}

async function replaceWeeklySchedule(req, res, next) {
  try {
    const traineeId = Number(req.params.traineeId);
    const days = Array.isArray(req.body?.days) ? req.body.days : [];

    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const assignment = await verifyTrainerOwnsTrainee(req.user.id, traineeId);
    if (!assignment) {
      return res.status(403).json({ message: "This trainee is not assigned to you" });
    }

    const normalizedDays = days
      .map((day) => ({
        weekday: String(day.weekday || "").trim().toLowerCase(),
        startTime: String(day.startTime || "").trim(),
        endTime: String(day.endTime || "").trim(),
        breakStart: day.breakStart ? String(day.breakStart).trim() : null,
        breakEnd: day.breakEnd ? String(day.breakEnd).trim() : null,
        notes: day.notes ? String(day.notes).trim() : null,
        active: day.active !== false,
      }))
      .filter((day) => weekdayOrder.includes(day.weekday) && day.startTime && day.endTime);

    const uniqueWeekdays = new Set(normalizedDays.map((day) => day.weekday));
    if (uniqueWeekdays.size !== normalizedDays.length) {
      return res.status(400).json({ message: "Each weekday can appear only once" });
    }

    const schedule = await trainingWorkspaceModel.replaceWeeklySchedule({
      traineeId,
      trainerId: req.user.id,
      days: normalizedDays,
    });

    return res.json({ schedule });
  } catch (error) {
    return next(error);
  }
}

async function markAttendance(req, res, next) {
  try {
    const requestedTraineeId = Number(req.body?.traineeId);
    const attendanceDate = String(req.body?.attendanceDate || "").trim();
    const attended = Boolean(req.body?.attended);
    const notes = req.body?.notes ? String(req.body.notes).trim() : null;
    const workedHoursRaw = String(req.body?.workedHours ?? "").trim();
    const workedHoursOverride = workedHoursRaw === "" ? null : Number(workedHoursRaw);
    let traineeId = requestedTraineeId;
    let assignment = null;
    let trainerId = null;
    let markedByTrainerId = req.user.id;

    if (req.user.role === "trainer") {
      if (!traineeId || !attendanceDate) {
        return res.status(400).json({ message: "traineeId and attendanceDate are required" });
      }
      assignment = await verifyTrainerOwnsTrainee(req.user.id, traineeId);
      if (!assignment) {
        return res.status(403).json({ message: "This trainee is not assigned to you" });
      }
      trainerId = req.user.id;
      markedByTrainerId = req.user.id;
    } else {
      traineeId = Number(req.user.id);
      if (!attendanceDate) {
        return res.status(400).json({ message: "attendanceDate is required" });
      }
      const today = new Date().toISOString().slice(0, 10);
      if (attendanceDate !== today) {
        return res.status(403).json({ message: "Trainees can only mark attendance for today" });
      }
      assignment = await trainingWorkspaceModel.getTraineeAssignment(traineeId);
      if (!assignment?.trainer_id) {
        return res.status(400).json({ message: "This trainee has no trainer assignment yet" });
      }
      trainerId = Number(assignment.trainer_id);
      // Keep the existing schema satisfied while allowing trainee self-check-in.
      markedByTrainerId = trainerId;
    }

    const schedule = await trainingWorkspaceModel.getWeeklySchedule(traineeId);
    const weekday = weekdayOrder[new Date(`${attendanceDate}T12:00:00`).getDay()];
    const scheduleEntry = schedule.find((item) => item.weekday === weekday && Number(item.active) === 1);
    const scheduleWorkedMinutes = attended && scheduleEntry
      ? computeWorkedMinutes({
          startTime: scheduleEntry.start_time,
          endTime: scheduleEntry.end_time,
          breakStart: scheduleEntry.break_start,
          breakEnd: scheduleEntry.break_end,
        })
      : 0;
    const workedMinutes = !attended
      ? 0
      : Number.isFinite(workedHoursOverride) && workedHoursOverride >= 0
        ? Math.round(workedHoursOverride * 60)
        : scheduleWorkedMinutes;

    const attendance = await trainingWorkspaceModel.upsertAttendance({
      traineeId,
      trainerId,
      markedByTrainerId,
      attendanceDate,
      attended,
      workedMinutes,
      notes,
    });

    const trainer = await userModel.getUserById(trainerId);
    await syncProgressHours({
      traineeId,
      trainerId,
      companyId: trainer?.company_id || null,
    });

    return res.status(201).json({
      attendance,
      workedHours: formatHours(workedMinutes),
    });
  } catch (error) {
    return next(error);
  }
}

async function clearAttendance(req, res, next) {
  try {
    const requestedTraineeId = Number(req.body?.traineeId);
    const attendanceDate = String(req.body?.attendanceDate || "").trim();
    let traineeId = requestedTraineeId;
    let trainerId = null;

    if (!attendanceDate) {
      return res.status(400).json({ message: "attendanceDate is required" });
    }

    if (req.user.role === "trainer") {
      if (!traineeId) {
        return res.status(400).json({ message: "traineeId is required" });
      }
      const assignment = await verifyTrainerOwnsTrainee(req.user.id, traineeId);
      if (!assignment) {
        return res.status(403).json({ message: "This trainee is not assigned to you" });
      }
      trainerId = req.user.id;
    } else {
      traineeId = Number(req.user.id);
      const today = new Date().toISOString().slice(0, 10);
      if (attendanceDate !== today) {
        return res.status(403).json({ message: "Trainees can only clear attendance for today" });
      }
      const assignment = await trainingWorkspaceModel.getTraineeAssignment(traineeId);
      if (!assignment?.trainer_id) {
        return res.status(400).json({ message: "This trainee has no trainer assignment yet" });
      }
      trainerId = Number(assignment.trainer_id);
    }

    await trainingWorkspaceModel.deleteAttendanceForDay(traineeId, attendanceDate);

    const trainer = await userModel.getUserById(trainerId);
    await syncProgressHours({
      traineeId,
      trainerId,
      companyId: trainer?.company_id || null,
    });

    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
}

async function createMeeting(req, res, next) {
  try {
    const { traineeId, scheduledAt, durationMinutes, notes } = req.body || {};
    const numericTraineeId = Number(traineeId);
    const duration = Math.max(Number(durationMinutes || 30), 15);

    if (!numericTraineeId || !scheduledAt) {
      return res.status(400).json({ message: "traineeId and scheduledAt are required" });
    }

    const assignment = await verifyTrainerOwnsTrainee(req.user.id, numericTraineeId);
    if (!assignment) {
      return res.status(403).json({ message: "This trainee is not assigned to you" });
    }

    const webBaseUrl = process.env.WEB_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const meeting = await trainingWorkspaceModel.createMeeting({
      traineeId: numericTraineeId,
      trainerId: req.user.id,
      createdByUserId: req.user.id,
      scheduledAt: normalizeDateTime(scheduledAt),
      durationMinutes: duration,
      notes: notes ? String(notes).trim() : null,
      webBaseUrl,
    });

    return res.status(201).json({ meeting });
  } catch (error) {
    return next(error);
  }
}

async function updateMeeting(req, res, next) {
  try {
    const meetingId = Number(req.params.meetingId);
    const existing = await trainingWorkspaceModel.getMeetingById(meetingId);
    if (!meetingId || !existing) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    if (Number(existing.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "You cannot edit this meeting" });
    }

    const scheduledAt = req.body?.scheduledAt ? normalizeDateTime(req.body.scheduledAt) : existing.scheduled_at;
    const duration = Math.max(Number(req.body?.durationMinutes || existing.duration_minutes || 30), 15);
    const notes = req.body?.notes !== undefined ? String(req.body.notes || "").trim() : existing.notes;

    const meeting = await trainingWorkspaceModel.updateMeeting({
      meetingId,
      scheduledAt,
      durationMinutes: duration,
      notes,
    });
    return res.json({ meeting });
  } catch (error) {
    return next(error);
  }
}

async function deleteMeeting(req, res, next) {
  try {
    const meetingId = Number(req.params.meetingId);
    const existing = await trainingWorkspaceModel.getMeetingById(meetingId);
    if (!meetingId || !existing) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    if (Number(existing.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "You cannot delete this meeting" });
    }
    await trainingWorkspaceModel.deleteMeeting(meetingId);
    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
}

async function markMeetingDone(req, res, next) {
  try {
    const meetingId = Number(req.params.meetingId);
    const existing = await trainingWorkspaceModel.getMeetingById(meetingId);
    if (!meetingId || !existing) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    const canAccess =
      Number(existing.trainer_id) === Number(req.user.id) ||
      Number(existing.trainee_id) === Number(req.user.id);
    if (!canAccess) {
      return res.status(403).json({ message: "You cannot update this meeting" });
    }
    const meeting = await trainingWorkspaceModel.updateMeetingStatus({
      meetingId,
      status: "done",
    });
    return res.json({ meeting });
  } catch (error) {
    return next(error);
  }
}

async function uploadMeetingRecordings(req, res, next) {
  try {
    const meetingId = Number(req.params.meetingId);
    const existing = await trainingWorkspaceModel.getMeetingById(meetingId);
    if (!meetingId || !existing) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    const canUpload =
      Number(existing.trainer_id) === Number(req.user.id) ||
      Number(existing.trainee_id) === Number(req.user.id);
    if (!canUpload) {
      return res.status(403).json({ message: "You cannot upload recordings for this meeting" });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ message: "At least one recording file is required" });
    }

    const recordingKey = String(req.body?.recordingKey || Date.now()).trim();
    const recordings = await trainingWorkspaceModel.createMeetingRecordingEntries({
      meetingId,
      uploadedByUserId: req.user.id,
      recordingKey,
      files: files.map((file) => ({
        path: `/uploads/training-meeting-recordings/${file.filename}`,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
      })),
    });

    const storedFiles = await trainingWorkspaceModel.getMeetingRecordingFilesByKey({
      meetingId,
      recordingKey,
    });
    for (const file of storedFiles) {
      if (file.file_role === "audio" && file.file_path) {
        void transcribeTrainingMeetingRecording({
          recordingId: Number(file.id),
          filePath: file.file_path,
        });
      }
    }

    return res.status(201).json({
      recordings,
      meeting: await trainingWorkspaceModel.getMeetingById(meetingId),
    });
  } catch (error) {
    return next(error);
  }
}

async function retryMeetingRecordingTranscript(req, res, next) {
  try {
    const meetingId = Number(req.params.meetingId);
    const recordingKey = String(req.params.recordingKey || "").trim();
    const existing = await trainingWorkspaceModel.getMeetingById(meetingId);
    if (!meetingId || !existing) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    if (!recordingKey) {
      return res.status(400).json({ message: "recordingKey is required" });
    }
    const canAccess =
      Number(existing.trainer_id) === Number(req.user.id) ||
      Number(existing.trainee_id) === Number(req.user.id);
    if (!canAccess) {
      return res.status(403).json({ message: "You cannot retranscribe this meeting recording" });
    }

    const storedFiles = await trainingWorkspaceModel.getMeetingRecordingFilesByKey({
      meetingId,
      recordingKey,
    });
    const audioFiles = storedFiles.filter((file) => file.file_role === "audio" && file.file_path);
    if (audioFiles.length === 0) {
      return res.status(404).json({ message: "No audio file found for this recording" });
    }

    for (const file of audioFiles) {
      void transcribeTrainingMeetingRecording({
        recordingId: Number(file.id),
        filePath: file.file_path,
      });
    }

    return res.json({
      ok: true,
      meeting: await trainingWorkspaceModel.getMeetingById(meetingId),
    });
  } catch (error) {
    return next(error);
  }
}

async function getTrainingResources(req, res, next) {
  try {
    let traineeId = Number(req.query?.traineeId);
    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === traineeId)) {
      return res.status(403).json({ message: "You cannot access resources for this trainee" });
    }

    const resources = await trainingWorkspaceModel.getTrainingResourcesForTrainee(traineeId);
    return res.json({ resources });
  } catch (error) {
    return next(error);
  }
}

async function createTrainingResource(req, res, next) {
  try {
    const traineeId = Number(req.body?.traineeId);
    const title = String(req.body?.title || "").trim();
    const description = req.body?.description ? String(req.body.description).trim() : null;
    const resourceType = normalizeResourceType(req.body?.resourceType);
    const resourceLink = req.body?.resourceLink ? String(req.body.resourceLink).trim() : null;
    const files = Array.isArray(req.files) ? req.files : [];

    if (!traineeId || !title) {
      return res.status(400).json({ message: "traineeId and title are required" });
    }

    const assignment = await verifyTrainerOwnsTrainee(req.user.id, traineeId);
    if (!assignment) {
      return res.status(403).json({ message: "This trainee is not assigned to you" });
    }

    if (!resourceLink && !files.length) {
      return res.status(400).json({ message: "Provide either a resourceLink or at least one file" });
    }

    const created = [];
    if (resourceLink) {
      created.push(
        await trainingWorkspaceModel.createTrainingResource({
          traineeId,
          trainerId: req.user.id,
          title,
          description,
          resourceType,
          resourceLink,
        })
      );
    }

    for (const file of files) {
      created.push(
        await trainingWorkspaceModel.createTrainingResource({
          traineeId,
          trainerId: req.user.id,
          title: files.length > 1 ? `${title} - ${file.originalname}` : title,
          description,
          resourceType: classifyAttachment(file) === "video" ? "video" : resourceType,
          filePath: `/uploads/training-resource-files/${file.filename}`,
          originalName: file.originalname,
          mimeType: file.mimetype,
          fileSize: file.size,
        })
      );
    }

    return res.status(201).json({ resources: created.filter(Boolean) });
  } catch (error) {
    return next(error);
  }
}

async function updateTrainingResource(req, res, next) {
  try {
    const resourceId = Number(req.params.resourceId);
    const existing = await trainingWorkspaceModel.getTrainingResourceById(resourceId);
    if (!resourceId || !existing) {
      return res.status(404).json({ message: "Resource not found" });
    }
    if (Number(existing.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "You cannot edit this resource" });
    }

    const title = String(req.body?.title || existing.title || "").trim();
    if (!title) {
      return res.status(400).json({ message: "title is required" });
    }
    const resource = await trainingWorkspaceModel.updateTrainingResource({
      resourceId,
      title,
      description:
        req.body?.description !== undefined
          ? String(req.body.description || "").trim()
          : existing.description,
      resourceType: req.body?.resourceType || existing.resource_type,
      resourceLink:
        req.body?.resourceLink !== undefined
          ? String(req.body.resourceLink || "").trim()
          : existing.resource_link,
    });
    return res.json({ resource });
  } catch (error) {
    return next(error);
  }
}

async function deleteTrainingResource(req, res, next) {
  try {
    const resourceId = Number(req.params.resourceId);
    const existing = await trainingWorkspaceModel.getTrainingResourceById(resourceId);
    if (!resourceId || !existing) {
      return res.status(404).json({ message: "Resource not found" });
    }
    if (Number(existing.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "You cannot delete this resource" });
    }
    await trainingWorkspaceModel.deleteTrainingResource(resourceId);
    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
}

async function getAnnouncements(req, res, next) {
  try {
    let traineeId = Number(req.query?.traineeId);
    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === traineeId)) {
      return res.status(403).json({ message: "You cannot access announcements for this trainee" });
    }

    const announcements = await trainingWorkspaceModel.getAnnouncementsForTrainee(traineeId);
    return res.json({ announcements });
  } catch (error) {
    return next(error);
  }
}

async function getStudioData(req, res, next) {
  try {
    let traineeId = Number(req.query?.traineeId);
    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }
    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible) {
      return res.status(403).json({ message: "You cannot access this training studio" });
    }

    const studio = await trainingWorkspaceModel.getStudioDataForTrainee(traineeId);
    return res.json({ studio });
  } catch (error) {
    return next(error);
  }
}

async function createStudioReviewComment(req, res, next) {
  try {
    let traineeId = Number(req.body?.traineeId);
    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }
    const taskId = req.body?.taskId ? Number(req.body.taskId) : null;
    const filePath = String(req.body?.filePath || "").trim();
    const lineNumber = Number(req.body?.lineNumber || 1);
    const blockEndLine = req.body?.blockEndLine ? Number(req.body.blockEndLine) : null;
    const commentScope = normalizeReviewCommentScope(req.body?.commentScope);
    const commentType = normalizeReviewCommentType(req.body?.commentType);
    const body = String(req.body?.body || "").trim();

    if (!traineeId || !filePath || !body) {
      return res.status(400).json({ message: "traineeId, filePath, and body are required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible) {
      return res.status(403).json({ message: "You cannot comment on this trainee workspace" });
    }

    if (taskId) {
      const task = await trainingWorkspaceModel.getTaskById(taskId);
      if (!task || Number(task.trainee_id) !== Number(traineeId)) {
        return res.status(400).json({ message: "Task does not belong to this trainee" });
      }
    }

    const comment = await trainingWorkspaceModel.createReviewComment({
      traineeId,
      trainerId: visible.trainer_id || null,
      taskId,
      authorUserId: req.user.id,
      filePath,
      lineNumber: Number.isFinite(lineNumber) && lineNumber > 0 ? lineNumber : 1,
      blockEndLine: Number.isFinite(blockEndLine) && blockEndLine > 0 ? blockEndLine : null,
      commentScope,
      commentType,
      body,
    });

    return res.status(201).json({ comment });
  } catch (error) {
    return next(error);
  }
}

async function updateStudioReviewComment(req, res, next) {
  try {
    const commentId = Number(req.params.commentId);
    const status = normalizeReviewCommentStatus(req.body?.status);
    if (!commentId || !status) {
      return res.status(400).json({ message: "Valid commentId and status are required" });
    }

    const existing = await trainingWorkspaceModel.getReviewCommentById(commentId);
    if (!existing) {
      return res.status(404).json({ message: "Review comment not found" });
    }

    const visible = await resolveVisibleTrainee(req, existing.trainee_id);
    if (!visible) {
      return res.status(403).json({ message: "You cannot update this review comment" });
    }

    const comment = await trainingWorkspaceModel.updateReviewCommentStatus({
      commentId,
      status,
      resolvedByUserId: req.user.id,
    });

    return res.json({ comment });
  } catch (error) {
    return next(error);
  }
}

async function createStudioReviewDecision(req, res, next) {
  try {
    if (req.user.role !== "trainer") {
      return res.status(403).json({ message: "Only trainers can approve or request changes" });
    }

    const traineeId = Number(req.body?.traineeId);
    const taskId = req.body?.taskId ? Number(req.body.taskId) : null;
    const decision = normalizeReviewDecision(req.body?.decision);
    const cleanlinessRating = normalizeRating(req.body?.cleanlinessRating);
    const performanceRating = normalizeRating(req.body?.performanceRating);
    const architectureRating = normalizeRating(req.body?.architectureRating);
    if (!traineeId || !decision) {
      return res.status(400).json({ message: "traineeId and decision are required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible) {
      return res.status(403).json({ message: "You cannot decide this trainee review" });
    }

    if (taskId) {
      const task = await trainingWorkspaceModel.getTaskById(taskId);
      if (!task || Number(task.trainee_id) !== Number(traineeId)) {
        return res.status(400).json({ message: "Task does not belong to this trainee" });
      }
    }

    const reviewDecision = await trainingWorkspaceModel.createReviewDecision({
      traineeId,
      trainerId: req.user.id,
      taskId,
      decidedByUserId: req.user.id,
      decision,
      cleanlinessRating,
      performanceRating,
      architectureRating,
    });

    return res.status(201).json({ reviewDecision });
  } catch (error) {
    return next(error);
  }
}

async function createStudioNote(req, res, next) {
  try {
    let traineeId = Number(req.body?.traineeId);
    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }
    const taskId = req.body?.taskId ? Number(req.body.taskId) : null;
    const title = String(req.body?.title || "").trim();
    const body = req.body?.body ? String(req.body.body).trim() : "";

    if (!traineeId || !title) {
      return res.status(400).json({ message: "traineeId and title are required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible) {
      return res.status(403).json({ message: "You cannot add notes to this trainee workspace" });
    }

    if (taskId) {
      const task = await trainingWorkspaceModel.getTaskById(taskId);
      if (!task || Number(task.trainee_id) !== Number(traineeId)) {
        return res.status(400).json({ message: "Task does not belong to this trainee" });
      }
    }

    const note = await trainingWorkspaceModel.createWorkspaceNote({
      traineeId,
      authorUserId: req.user.id,
      taskId,
      title,
      body,
    });

    return res.status(201).json({ note });
  } catch (error) {
    return next(error);
  }
}

async function createStudioSessionEvent(req, res, next) {
  try {
    let traineeId = Number(req.body?.traineeId);
    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }
    const title = String(req.body?.title || "").trim();
    const detail = req.body?.detail ? String(req.body.detail).trim() : "";
    const eventType = normalizeStudioEventType(req.body?.eventType);

    if (!traineeId || !title) {
      return res.status(400).json({ message: "traineeId and title are required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible) {
      return res.status(403).json({ message: "You cannot record events for this trainee workspace" });
    }

    const event = await trainingWorkspaceModel.createSessionEvent({
      traineeId,
      actorUserId: req.user.id,
      eventType,
      title,
      detail,
    });

    return res.status(201).json({ event });
  } catch (error) {
    return next(error);
  }
}

async function askStudioAssistant(req, res, next) {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    let traineeId = Number(req.body?.traineeId);
    const taskId = req.body?.taskId ? Number(req.body.taskId) : null;
    const assistantContext =
      req.body?.assistantContext && typeof req.body.assistantContext === "object"
        ? req.body.assistantContext
        : null;

    if (!prompt) {
      return res.status(400).json({ message: "prompt is required" });
    }

    if (req.user.role === "trainee") {
      traineeId = req.user.id;
    }

    if (!traineeId) {
      return res.status(400).json({ message: "Valid traineeId is required" });
    }

    const visible = await resolveVisibleTrainee(req, traineeId);
    if (!visible && !(req.user.role === "trainee" && Number(req.user.id) === Number(traineeId))) {
      return res.status(403).json({ message: "You cannot access this trainee workspace" });
    }

    let task = null;
    if (taskId) {
      const existingTask = await trainingWorkspaceModel.getTaskById(taskId);
      if (existingTask && Number(existingTask.trainee_id) === Number(traineeId)) {
        task = existingTask;
      }
    }

    const studio = await trainingWorkspaceModel.getStudioDataForTrainee(traineeId);
    const recentInteractions = await trainingWorkspaceModel.getRecentAssistantInteractions(180);
    const answer = await buildTrainingWorkspaceAssistantAnswer({
      prompt,
      task,
      studio,
      recentInteractions,
      assistantContext,
    });

    const interaction = await trainingWorkspaceModel.createAssistantInteraction({
      traineeId,
      userId: req.user.id,
      taskId,
      promptText: prompt,
      normalizedPrompt: normalizeTrainingAssistantPrompt(prompt),
      answerText: answer,
    });

    return res.json({ answer, interaction });
  } catch (error) {
    return next(error);
  }
}

async function createAnnouncement(req, res, next) {
  try {
    const traineeId = Number(req.body?.traineeId);
    const title = String(req.body?.title || "").trim();
    const body = String(req.body?.body || "").trim();

    if (!traineeId || !title || !body) {
      return res.status(400).json({ message: "traineeId, title, and body are required" });
    }

    const assignment = await verifyTrainerOwnsTrainee(req.user.id, traineeId);
    if (!assignment) {
      return res.status(403).json({ message: "This trainee is not assigned to you" });
    }

    const announcement = await trainingWorkspaceModel.createAnnouncement({
      traineeId,
      trainerId: req.user.id,
      createdByUserId: req.user.id,
      title,
      body,
    });

    return res.status(201).json({ announcement });
  } catch (error) {
    return next(error);
  }
}

async function updateAnnouncement(req, res, next) {
  try {
    const announcementId = Number(req.params.announcementId);
    const existing = await trainingWorkspaceModel.getAnnouncementById(announcementId);
    if (!announcementId || !existing) {
      return res.status(404).json({ message: "Announcement not found" });
    }
    if (Number(existing.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "You cannot edit this announcement" });
    }
    const title = String(req.body?.title || existing.title || "").trim();
    const body = String(req.body?.body || existing.body || "").trim();
    if (!title || !body) {
      return res.status(400).json({ message: "title and body are required" });
    }
    const announcement = await trainingWorkspaceModel.updateAnnouncement({
      announcementId,
      title,
      body,
    });
    return res.json({ announcement });
  } catch (error) {
    return next(error);
  }
}

async function deleteAnnouncement(req, res, next) {
  try {
    const announcementId = Number(req.params.announcementId);
    const existing = await trainingWorkspaceModel.getAnnouncementById(announcementId);
    if (!announcementId || !existing) {
      return res.status(404).json({ message: "Announcement not found" });
    }
    if (Number(existing.trainer_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: "You cannot delete this announcement" });
    }
    await trainingWorkspaceModel.deleteAnnouncement(announcementId);
    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getWorkspace,
  getTraineeWorkspace,
  getReportsOverview,
  submitWeeklyReport,
  reviewWeeklyReport,
  submitFinalReport,
  touchPresence,
  clearPresence,
  getTraineePresence,
  getSharedProject,
  saveSharedProject,
  listCodeProjects,
  createCodeProject,
  getCodeProject,
  replaceCodeProjectSnapshot,
  updateCodeProjectFile,
  updateCodeProjectSharing,
  createTask,
  getTaskDetails,
  addTaskComment,
  addTaskAttachments,
  submitTaskWork,
  reviewTaskSubmission,
  updateTaskStatus,
  updateTaskDeadline,
  deleteTask,
  replaceWeeklySchedule,
  markAttendance,
  clearAttendance,
  createMeeting,
  updateMeeting,
  deleteMeeting,
  markMeetingDone,
  uploadMeetingRecordings,
  retryMeetingRecordingTranscript,
  getTrainingResources,
  createTrainingResource,
  updateTrainingResource,
  deleteTrainingResource,
  getAnnouncements,
  getStudioData,
  createStudioReviewComment,
  updateStudioReviewComment,
  createStudioReviewDecision,
  askStudioAssistant,
  createStudioNote,
  createStudioSessionEvent,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
};
