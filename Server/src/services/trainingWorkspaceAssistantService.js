const https = require("https");
const { codingKnowledge } = require("./trainingWorkspaceAssistantKnowledge");
const { typoAliases } = require("./assistantKnowledge/typoAliases");

function normalizeAliasTypos(text) {
  let normalized = String(text || "").toLowerCase();
  for (const [wrong, correct] of typoAliases) {
    normalized = normalized.replace(new RegExp(`\\b${wrong}\\b`, "g"), correct);
  }
  return normalized;
}

function containsArabic(text) {
  return /[\u0600-\u06FF]/.test(String(text || ""));
}

function normalizeTrainingAssistantPrompt(prompt) {
  return normalizeAliasTypos(String(prompt || ""))
    .replace(/[`"'.,:;!?()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizePrompt(prompt) {
  return normalizeTrainingAssistantPrompt(prompt)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function similarityScore(leftPrompt, rightPrompt) {
  const left = new Set(tokenizePrompt(leftPrompt));
  const right = new Set(tokenizePrompt(rightPrompt));
  if (!left.size || !right.size) {
    return 0;
  }

  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) {
      intersection += 1;
    }
  }

  return intersection / Math.max(left.size, right.size);
}

function isWeakAssistantAnswer(answer) {
  const normalized = normalizeAliasTypos(String(answer || "")).trim();
  if (!normalized) {
    return true;
  }

  return (
    normalized.includes("i need the full snippet") ||
    normalized.includes("send 5 to 15 lines around it") ||
    normalized.includes("send the code itself") ||
    normalized.includes("make the question a bit more specific")
  );
}

function findBestMemoryMatch(prompt, interactions) {
  let bestMatch = null;
  let bestScore = 0;

  for (const item of Array.isArray(interactions) ? interactions : []) {
    if (isWeakAssistantAnswer(item.answer_text)) {
      continue;
    }

    const score = similarityScore(prompt, item.normalized_prompt || item.prompt_text);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = item;
    }
  }

  if (!bestMatch || bestScore < 0.92) {
    return null;
  }

  return String(bestMatch.answer_text || "").trim() || null;
}

function looksLikeGreeting(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return [
    "hi",
    "hello",
    "hey",
    "مرحبا",
    "هلا",
    "السلام",
    "صباح",
    "مساء",
  ].some((word) => lower === word || lower.startsWith(`${word} `));
}

function wantsRiskAnalysis(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("risk") ||
    lower.includes("risky") ||
    lower.includes("pitfall") ||
    lower.includes("problem") ||
    lower.includes("danger") ||
    lower.includes("bug") ||
    lower.includes("issue") ||
    lower.includes("wrong") ||
    lower.includes("strange") ||
    lower.includes("مخاطر") ||
    lower.includes("مشكلة") ||
    lower.includes("مشاكل") ||
    lower.includes("غلط") ||
    lower.includes("اخطاء")
  );
}

function wantsTests(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("test") ||
    lower.includes("tests") ||
    lower.includes("unit test") ||
    lower.includes("generate tests") ||
    lower.includes("اختبار") ||
    lower.includes("اختبارات")
  );
}

function wantsFixes(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("fix") ||
    lower.includes("fixes") ||
    lower.includes("suggest") ||
    lower.includes("improve") ||
    lower.includes("bad practice") ||
    lower.includes("review") ||
    lower.includes("اصلح") ||
    lower.includes("حسن")
  );
}

function wantsExplanation(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("explain") ||
    lower.includes("what is") ||
    lower.includes("how does") ||
    lower.includes("meaning") ||
    lower.includes("اشرح") ||
    lower.includes("شو") ||
    lower.includes("ما هو")
  );
}

function shouldUseWebLookup(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("what is") ||
    lower.includes("difference between") ||
    lower.includes("documentation") ||
    lower.includes("best practice") ||
    lower.includes("example") ||
    lower.includes("algorithm") ||
    lower.includes("protocol") ||
    lower.includes("ما هو") ||
    lower.includes("الفرق بين")
  );
}

function looksLikeCode(text) {
  return /[;{}()[\]=><]|=>|\.|#include|SELECT |UPDATE |DELETE |INSERT |\bfor\b|\bif\b|\bclass\b|\bfunction\b/i.test(
    normalizeAliasTypos(String(text || ""))
  );
}

function stripPromptPrefixes(text) {
  return normalizeAliasTypos(String(text || ""))
    .replace(/^\s*(please\s+)?(explain|describe|analyze|review)\s+(this\s+)?(code\s*)?:?/i, "")
    .replace(/^\s*(اشرح|فسر|حلل)\s*:?\s*/i, "")
    .trim();
}

function extractCandidateLines(prompt) {
  const cleaned = stripPromptPrefixes(String(prompt || "").trim());
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => stripPromptPrefixes(line.trim()))
    .filter(Boolean);

  if (!lines.length) {
    return [];
  }

  return lines;
}

function extractCodeSnippet(prompt) {
  const lines = extractCandidateLines(prompt);
  const prioritizedPatterns = [
    ".sort(",
    ".map(",
    ".filter(",
    ".reduce(",
    ".find(",
    ".firstwhere(",
    ".foreach(",
    ".includes(",
    ".indexof(",
    ".slice(",
    ".splice(",
    ".push(",
    ".pop(",
    ".shift(",
    ".unshift(",
    ".split(",
    ".join(",
    ".trim(",
    ".replace(",
    ".replaceall(",
    "json.parse(",
    "json.stringify(",
    "fetch(",
    "await ",
    "promise.all(",
    "setstate(",
    "initstate(",
    "dispose(",
    "futurebuilder(",
    "streambuilder(",
    "listview.builder(",
    "navigator.push(",
    "navigator.pop(",
    "console.log(",
    "print(",
    ".getfirst(",
    ".gethead(",
    ".first",
  ];

  for (const pattern of prioritizedPatterns) {
    const found = lines.find((line) => line.toLowerCase().includes(pattern));
    if (found) {
      return found;
    }
  }

  const codeLines = lines.filter((line) => looksLikeCode(line));
  if (codeLines.length > 0) {
    return codeLines.join("\n");
  }

  return lines.join("\n");
}

function normalizeAssistantContext(input) {
  const context = input && typeof input === "object" ? input : {};
  const activeContent = String(context.activeContent || "").trim();
  return {
    projectName: String(context.projectName || "").trim(),
    activeFilePath: String(context.activeFilePath || "").trim(),
    activeRelativePath: String(context.activeRelativePath || "").trim(),
    activeFileName: String(context.activeFileName || "").trim(),
    activeLanguage: String(context.activeLanguage || "").trim().toLowerCase(),
    activeContent,
    openFiles: Array.isArray(context.openFiles) ? context.openFiles.slice(0, 12) : [],
    workspaceFiles: Array.isArray(context.workspaceFiles)
      ? context.workspaceFiles.slice(0, 200).map((item) => String(item || "").trim()).filter(Boolean)
      : [],
  };
}

function promptMentionsCurrentFile(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("this file") ||
    lower.includes("current file") ||
    lower.includes("open file") ||
    lower.includes("current code") ||
    lower.includes("this code") ||
    lower.includes("هذا الملف") ||
    lower.includes("الكود الحالي") ||
    lower.includes("هذا الكود")
  );
}

function detectProgrammingLanguage({ assistantContext, prompt = "", codeSnippet = "" }) {
  const context = normalizeAssistantContext(assistantContext);
  if (context.activeLanguage) {
    return context.activeLanguage;
  }

  const path = `${context.activeFilePath || context.activeRelativePath || ""}`.toLowerCase();
  const extension = path.includes(".") ? path.split(".").pop() : "";
  const fromExtension = {
    js: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    dart: "dart",
    py: "python",
    c: "c",
    h: "c",
    cpp: "cpp",
    cxx: "cpp",
    cc: "cpp",
    hpp: "cpp",
    java: "java",
    sql: "sql",
  }[extension];
  if (fromExtension) {
    return fromExtension;
  }

  const haystack = normalizeAliasTypos(`${prompt}` + "\n" + `${codeSnippet}` + "\n" + `${context.activeContent}`);

  if (/\bselect\b|\binsert into\b|\bupdate\b|\bdelete from\b|\bjoin\b/.test(haystack)) {
    return "sql";
  }
  if (haystack.includes("import 'package:") || haystack.includes("setstate(") || haystack.includes("futurebuilder(") || haystack.includes("widget build(") || haystack.includes("@override")) {
    return "dart";
  }
  if (haystack.includes("system.out.println") || haystack.includes("public static void main") || haystack.includes("public class")) {
    return "java";
  }
  if (haystack.includes("#include <iostream>") || haystack.includes("std::") || haystack.includes("cout <<") || haystack.includes("vector<")) {
    return "cpp";
  }
  if (haystack.includes("#include <stdio.h>") || haystack.includes("printf(") || haystack.includes("scanf(")) {
    return "c";
  }
  if (haystack.includes("def ") || haystack.includes("print(") || haystack.includes("elif ") || haystack.includes("self.") || haystack.includes("none")) {
    return "python";
  }
  if (haystack.includes("const ") || haystack.includes("let ") || haystack.includes("console.log(") || haystack.includes("fetch(") || haystack.includes("=>")) {
    return "javascript";
  }

  return "unknown";
}

function languageLabel(language) {
  return {
    javascript: "JavaScript",
    typescript: "TypeScript",
    dart: "Dart",
    python: "Python",
    c: "C",
    cpp: "C++",
    java: "Java",
    sql: "SQL",
    unknown: "unknown",
  }[language || "unknown"] || "unknown";
}

function findRelevantLineIndex(prompt, lines) {
  const lowerPrompt = normalizeTrainingAssistantPrompt(prompt);
  const promptTokens = lowerPrompt.split(" ").filter((token) => token.length >= 3);
  const prioritizedPatterns = [
    ...promptTokens,
    ...codingKnowledge.flatMap((item) => item.patterns).map((item) => String(item).toLowerCase()),
  ];

  for (const pattern of prioritizedPatterns) {
    if (!pattern) {
      continue;
    }
    const index = lines.findIndex((line) => line.toLowerCase().includes(pattern));
    if (index >= 0) {
      return index;
    }
  }

  return -1;
}

function extractFocusLineFromContent(prompt, content) {
  const text = String(content || "").trim();
  if (!text) {
    return "";
  }

  const lines = text.split(/\r?\n/);
  const targetIndex = findRelevantLineIndex(prompt, lines);
  if (targetIndex < 0) {
    return "";
  }

  return lines[targetIndex].trim();
}

function extractRelevantSnippetFromContent(prompt, content) {
  const text = String(content || "").trim();
  if (!text) {
    return "";
  }

  const lines = text.split(/\r?\n/);
  const targetIndex = findRelevantLineIndex(prompt, lines);

  if (targetIndex < 0) {
    const nonEmpty = lines.filter((line) => line.trim().length > 0).slice(0, 18);
    return nonEmpty.join("\n");
  }

  const start = Math.max(0, targetIndex - 4);
  const end = Math.min(lines.length, targetIndex + 5);
  return lines.slice(start, end).join("\n").trim();
}

function resolveCodeContext(prompt, assistantContext) {
  const context = normalizeAssistantContext(assistantContext);
  const promptSnippet = extractCodeSnippet(prompt);
  if (promptSnippet && looksLikeCode(promptSnippet)) {
    return {
      source: "prompt",
      codeSnippet: promptSnippet,
      filePath: context.activeRelativePath || context.activeFilePath || "",
    };
  }

  if (context.activeContent && (promptMentionsCurrentFile(prompt) || wantsExplanation(prompt) || wantsRiskAnalysis(prompt))) {
    return {
      source: "active_file",
      codeSnippet: extractRelevantSnippetFromContent(prompt, context.activeContent),
      focusLine: extractFocusLineFromContent(prompt, context.activeContent),
      filePath: context.activeRelativePath || context.activeFilePath || context.activeFileName || "",
    };
  }

  return {
    source: "none",
    codeSnippet: "",
    focusLine: "",
    filePath: context.activeRelativePath || context.activeFilePath || "",
  };
}

function entryMatchesLanguage(entry, language) {
  const id = String(entry?.id || "").toLowerCase();
  if (!language || language === "unknown") {
    return true;
  }

  if (language === "dart") {
    return id.startsWith("dart-") || id.startsWith("flutter-");
  }
  if (language === "javascript" || language === "typescript") {
    return (
      id.startsWith("js-") ||
      id.startsWith("ts-") ||
      id.startsWith("node-") ||
      id.startsWith("express-") ||
      id.startsWith("auth-") ||
      id.startsWith("validation-") ||
      id.startsWith("db-") ||
      id.startsWith("api-") ||
      id.startsWith("http-") ||
      id.startsWith("null-")
    );
  }
  if (language === "python") {
    return id.startsWith("python-");
  }
  if (language === "c") {
    return id.startsWith("c-");
  }
  if (language === "cpp") {
    return id.startsWith("cpp-");
  }
  if (language === "java") {
    return id.startsWith("java-");
  }
  if (language === "sql") {
    return id.startsWith("sql-");
  }

  return true;
}

function findKnowledgeMatch(text, preferredLanguage = "unknown") {
  const haystack = normalizeAliasTypos(String(text || "")).toLowerCase();
  let bestEntry = null;
  let bestPatternLength = 0;
  let bestLanguageScore = -1;

  for (const item of codingKnowledge) {
    for (const pattern of item.patterns) {
      const needle = String(pattern || "").toLowerCase();
      if (!needle) {
        continue;
      }

      const languageScore = entryMatchesLanguage(item, preferredLanguage) ? 1 : 0;
      if (
        haystack.includes(needle) &&
        (languageScore > bestLanguageScore ||
          (languageScore === bestLanguageScore && needle.length > bestPatternLength))
      ) {
        bestEntry = item;
        bestPatternLength = needle.length;
        bestLanguageScore = languageScore;
      }
    }
  }

  return bestEntry;
}

function buildWorkspaceHints({ task, studio }) {
  const taskTitle = String(task?.title || "").trim();
  const openReviewComments = Array.isArray(studio?.reviewComments)
    ? studio.reviewComments.filter((item) => item.status !== "resolved").length
    : 0;

  return {
    taskTitle,
    openReviewComments,
  };
}

function buildKnowledgeAnswer(prompt, codeSnippet, entry) {
  if (!entry) {
    return "";
  }

  const includeRisk = wantsRiskAnalysis(prompt);
  if (includeRisk) {
    return entry.answer;
  }

  const parts = entry.answer.split(" Risk:");
  return parts[0].trim();
}

function answerUnknownFirstMethod(detectedLanguage) {
  if (detectedLanguage === "dart") {
    return "This is not a standard Dart method with that exact name. For the first item in a Dart list or iterable, the common property is `.first`. If the collection may be empty, guard with `isNotEmpty` first.";
  }
  if (detectedLanguage === "python") {
    return "This is not a standard Python built-in method with that exact name. For the first item of a list, use `items[0]` after making sure the list is not empty.";
  }
  return "This is not a standard JavaScript built-in method with that exact name. If you want the first array item in JavaScript, use `arr[0]` or `arr.at(0)`. If this is Dart, the common property is `list.first`.";
}

function answerTests(prompt, hints) {
  if (hints.taskTitle) {
    return `For "${hints.taskTitle}", start with one success case, one invalid input case, one permission or network failure case, and then edge cases. Assert visible behavior first, not internal implementation details.`;
  }

  return "Start with one success case, one invalid or missing input case, one permission or network failure case, and then edge cases. Assert behavior, not just implementation details.";
}

function answerFixes(hints) {
  if (hints.openReviewComments > 0) {
    return `Start with the unresolved review comments first. You currently have ${hints.openReviewComments} open comments, and they are usually the highest-value fixes. After that, inspect duplicated logic, weak naming, missing null guards, and heavy work inside build methods or loops.`;
  }

  return "Start with the highest-value fixes first: duplicated logic, weak naming, missing null guards, unclear API response handling, and heavy work inside build methods or loops.";
}

function answerProjectSpecificPrompt(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);

  if (
    lower.includes("controller model route") ||
    lower.includes("route controller model") ||
    lower.includes("controller route") ||
    lower.includes("model route")
  ) {
    return "In this backend, the healthiest split is: route decides endpoint and middleware, controller handles request validation and response flow, and model or service handles database work and domain logic. The main risk is letting controllers become too big or letting routes contain business logic directly.";
  }

  if (
    lower.includes("workspace") &&
    (lower.includes("task") || lower.includes("submission") || lower.includes("review"))
  ) {
    return "In this project, workspace flows are tied to trainee ownership and trainer assignment. The main rule is: verify role first, verify assignment or ownership second, then validate the task or submission actually belongs to that trainee before reading or updating anything.";
  }

  if (lower.includes("submission flow") || (lower.includes("submission") && lower.includes("approved"))) {
    return "The submission flow should stay explicit: a trainee submits work, a trainer reviews it, and then the status becomes approved or needs revision. The main risk is allowing status changes without checking who is allowed to perform that transition.";
  }

  if (lower.includes("review flow") || (lower.includes("review") && lower.includes("resolved"))) {
    return "Review flows should keep clear states such as open, still_working, and resolved. The main risk is skipping state checks and allowing comments to move into resolved without the right actor or context.";
  }

  if (lower.includes("pool query") || lower.includes("transaction") || lower.includes("role checks")) {
    return "For this backend, a safe pattern is: validate input, verify role or ownership, open a transaction only when several related writes must stay atomic, run parameterized queries, and always release or rollback in failure paths.";
  }

  return "";
}

function isArchitecturePrompt(prompt) {
  const lower = normalizeTrainingAssistantPrompt(prompt);
  return (
    lower.includes("controller model route") ||
    lower.includes("route controller model") ||
    lower.includes("workspace task review submission") ||
    lower.includes("workspace review flow") ||
    lower.includes("submission flow") ||
    lower.includes("pool query") ||
    lower.includes("transaction") ||
    lower.includes("role checks")
  );
}

function answerCodeSnippet(prompt, codeSnippet, detectedLanguage, codeContext) {
  const normalizedCode = String(codeSnippet || "").toLowerCase();
  if (normalizedCode.includes(".getfirst(") || normalizedCode.includes(".gethead(")) {
    return answerUnknownFirstMethod(detectedLanguage);
  }

  const promptAnswer = buildKnowledgeAnswer(
    prompt,
    codeSnippet,
    findKnowledgeMatch(prompt, detectedLanguage)
  );
  if (promptAnswer && prompt.trim().split(/\s+/).length <= 10) {
    return promptAnswer;
  }

  const focusTarget = codeContext?.focusLine || codeSnippet;
  const codeAnswer = buildKnowledgeAnswer(
    prompt,
    codeSnippet,
    findKnowledgeMatch(focusTarget, detectedLanguage)
  );
  if (codeAnswer) {
    if (codeContext?.source === "active_file" && codeContext.filePath) {
      return `Detected language: ${languageLabel(detectedLanguage)}. Active file: ${codeContext.filePath}. ${codeAnswer}`;
    }
    return codeAnswer;
  }

  if (promptAnswer) {
    return promptAnswer;
  }

  if (wantsRiskAnalysis(prompt)) {
    return `This code needs a more specific rule than the current knowledge base has. Inspect these areas first: null or empty values, mutation of shared state, async order, error handling, and whether the return value is actually used. Code received: \`${codeSnippet}\``;
  }

  return `This is code, but I do not have a strong direct rule for this snippet yet. The code received is: \`${codeSnippet}\`. Send more surrounding lines if you want a deeper explanation.`;
}

function summarizeActiveFileContext(assistantContext, detectedLanguage) {
  const context = normalizeAssistantContext(assistantContext);
  if (!context.activeContent) {
    return "";
  }

  const matches = [];
  const seen = new Set();
  for (const item of codingKnowledge) {
    if (matches.length >= 4) {
      break;
    }
    if (item.patterns.some((pattern) => context.activeContent.toLowerCase().includes(String(pattern).toLowerCase()))) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        matches.push(item.id.replace(/-/g, " "));
      }
    }
  }

  const fileLabel = context.activeRelativePath || context.activeFileName || context.activeFilePath;
  if (!matches.length) {
    return fileLabel
      ? `Detected language: ${languageLabel(detectedLanguage)}. Active file: ${fileLabel}.`
      : `Detected language: ${languageLabel(detectedLanguage)}.`;
  }

  return `Detected language: ${languageLabel(detectedLanguage)}.${fileLabel ? ` Active file: ${fileLabel}.` : ""} The file appears to use: ${matches.join(", ")}.`;
}

function httpsGetJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "User-Agent": "Internova-Assistant" } }, (response) => {
        let raw = "";
        response.on("data", (chunk) => {
          raw += chunk;
        });
        response.on("end", () => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            return resolve(null);
          }

          try {
            resolve(JSON.parse(raw));
          } catch (error) {
            reject(error);
          }
        });
      })
      .on("error", reject);
  });
}

async function searchWikipedia(prompt) {
  const searchUrl =
    "https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&namespace=0&format=json&search=" +
    encodeURIComponent(prompt);
  const searchBody = await httpsGetJson(searchUrl).catch(() => null);
  if (!Array.isArray(searchBody) || !Array.isArray(searchBody[1]) || !searchBody[1].length) {
    return null;
  }

  const title = String(searchBody[1][0] || "").trim();
  if (!title) {
    return null;
  }

  const summaryUrl =
    "https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(title);
  const summaryBody = await httpsGetJson(summaryUrl).catch(() => null);
  const extract = String(summaryBody?.extract || "").trim();
  return extract || null;
}

async function searchDuckDuckGo(prompt) {
  const url =
    "https://api.duckduckgo.com/?format=json&no_redirect=1&no_html=1&skip_disambig=1&q=" +
    encodeURIComponent(prompt);
  const body = await httpsGetJson(url).catch(() => null);
  if (!body) {
    return null;
  }

  const abstractText = String(body.AbstractText || "").trim();
  if (abstractText) {
    return abstractText;
  }

  const related = Array.isArray(body.RelatedTopics) ? body.RelatedTopics : [];
  for (const item of related) {
    const text = String(item?.Text || "").trim();
    if (text) {
      return text;
    }

    const nestedTopics = Array.isArray(item?.Topics) ? item.Topics : [];
    for (const nested of nestedTopics) {
      const nestedText = String(nested?.Text || "").trim();
      if (nestedText) {
        return nestedText;
      }
    }
  }

  return null;
}

async function lookupPublicAnswer(prompt) {
  const wiki = await searchWikipedia(prompt);
  if (wiki) {
    return wiki;
  }

  return searchDuckDuckGo(prompt);
}

async function buildTrainingWorkspaceAssistantAnswer({
  prompt,
  task = null,
  studio = null,
  recentInteractions = [],
  assistantContext = null,
}) {
  const trimmedPrompt = String(prompt || "").trim();

  const memoryAnswer = findBestMemoryMatch(trimmedPrompt, recentInteractions);
  if (memoryAnswer) {
    return memoryAnswer;
  }

  if (looksLikeGreeting(trimmedPrompt)) {
    return containsArabic(trimmedPrompt)
      ? "مرحبا. أرسل السؤال أو الكود مباشرة وسأجيب بشكل مباشر."
      : "Hi. Send the question or code directly and I will answer directly.";
  }

  const hints = buildWorkspaceHints({ task, studio });
  const projectSpecificAnswer = answerProjectSpecificPrompt(trimmedPrompt);
  if (projectSpecificAnswer.length > 0 && (!looksLikeCode(trimmedPrompt) || isArchitecturePrompt(trimmedPrompt))) {
    return projectSpecificAnswer;
  }
  const codeContext = resolveCodeContext(trimmedPrompt, assistantContext);
  const detectedLanguage = detectProgrammingLanguage({
    assistantContext,
    prompt: trimmedPrompt,
    codeSnippet: codeContext.codeSnippet,
  });

  if (codeContext.codeSnippet && looksLikeCode(codeContext.codeSnippet) && !wantsTests(trimmedPrompt)) {
    return answerCodeSnippet(trimmedPrompt, codeContext.codeSnippet, detectedLanguage, codeContext);
  }

  if (wantsTests(trimmedPrompt)) {
    return answerTests(trimmedPrompt, hints);
  }

  if (projectSpecificAnswer.length > 0) {
    return projectSpecificAnswer;
  }

  if (wantsFixes(trimmedPrompt)) {
    return answerFixes(hints);
  }

  const promptKnowledge = findKnowledgeMatch(trimmedPrompt, detectedLanguage);
  if (promptKnowledge) {
    return buildKnowledgeAnswer(trimmedPrompt, "", promptKnowledge);
  }

  if (shouldUseWebLookup(trimmedPrompt)) {
    const webAnswer = await lookupPublicAnswer(trimmedPrompt);
    if (webAnswer) {
      return webAnswer;
    }
  }

  if (wantsExplanation(trimmedPrompt)) {
    const activeFileSummary = summarizeActiveFileContext(assistantContext, detectedLanguage);
    if (hints.taskTitle) {
      return `${activeFileSummary} If this is related to the current task "${hints.taskTitle}", send the file name, function name, or the exact code and I will explain the behavior and likely risks directly.`;
    }

    return activeFileSummary.isEmpty
      ? "Send the code itself, the file name, or the exact error message and I will explain it directly."
      : `${activeFileSummary} Send the function name, exact code, or exact error message and I will explain it directly.`;
  }

  return "Ask the question more specifically or send the exact code snippet. If there is an error, send the exact message and the file name.";
}

module.exports = {
  normalizeTrainingAssistantPrompt,
  buildTrainingWorkspaceAssistantAnswer,
};


