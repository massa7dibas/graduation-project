const { executeCode } = require("./codeExecutionService");

const AUTO_GRADED_TYPES = new Set(["mcq", "true_false", "coding"]);
const MANUAL_REVIEW_TYPES = new Set([
  "fill_blank",
  "short_answer",
  "debugging",
  "code_analysis",
  "logic_scenario",
]);

function parseJson(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch (_error) {
    return fallback;
  }
}

function normalizeAnswer(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizeExecutionOutput(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .trim();
}

function getQuestionPoints(question) {
  return Math.max(Number(question.points || 1), 1);
}

function getSubmittedAnswer(answers, questionId) {
  return answers.find((item) => Number(item.questionId) === Number(questionId))?.answer || "";
}

function parseQuestionOptions(question) {
  return parseJson(question.options_json || question.options, []);
}

function parseTestCases(value) {
  const parsed = parseJson(value, []);
  return Array.isArray(parsed)
    ? parsed
        .map((testCase) => ({
          input: String(testCase?.input || ""),
          expected: String(testCase?.expected || ""),
        }))
        .filter((testCase) => testCase.expected !== "")
    : [];
}

function getCodingConfig(question) {
  const options = parseQuestionOptions(question);
  const config = options && !Array.isArray(options) ? options : {};
  return {
    language: String(config.language || "javascript").trim().toLowerCase(),
    prompt: config.prompt || question.question_text || "",
    starterCode: config.starterCode || "",
  };
}

async function runCodeAgainstTestCases({ sourceCode, language, testCases, includeDetails }) {
  const results = [];

  for (const testCase of testCases) {
    const execution = await executeCode({
      sourceCode,
      language,
      stdinText: testCase.input,
    });

    const actualOutput = normalizeExecutionOutput(execution.stdout || execution.stderr || execution.compileOutput || "");
    const expectedOutput = normalizeExecutionOutput(testCase.expected);
    const passed =
      !execution.stderr &&
      !execution.compileOutput &&
      normalizeExecutionOutput(execution.stdout) === expectedOutput;

    results.push({
      passed,
      input: testCase.input,
      expected: testCase.expected,
      actual: execution.stdout || "",
      stderr: execution.stderr || "",
      compileOutput: execution.compileOutput || "",
      status: execution.status || "Finished",
      ...(includeDetails ? {} : { input: undefined, expected: undefined, actual: undefined }),
      normalizedActualOutput: actualOutput,
      normalizedExpectedOutput: expectedOutput,
    });
  }

  const passedCount = results.filter((item) => item.passed).length;
  return {
    passedCount,
    totalCount: results.length,
    allPassed: results.length > 0 && passedCount === results.length,
    results,
  };
}

async function evaluateCodingQuestion(question, submittedAnswer) {
  const points = getQuestionPoints(question);
  const codingConfig = getCodingConfig(question);
  const visibleTestCases = parseTestCases(question.visible_test_cases_json || question.visible_test_cases);
  const hiddenTestCases = parseTestCases(question.hidden_test_cases_json || question.hidden_test_cases);
  const gradingTestCases = hiddenTestCases.length ? hiddenTestCases : visibleTestCases;

  if (!submittedAnswer.trim() || !gradingTestCases.length) {
    return {
      type: "coding",
      points,
      earnedPoints: 0,
      autoGradable: true,
      requiresManualReview: false,
      correct: false,
      language: codingConfig.language,
      visibleTestCases,
      hiddenSummary: { passedCount: 0, totalCount: gradingTestCases.length, allPassed: false },
    };
  }

  const hiddenRun = await runCodeAgainstTestCases({
    sourceCode: submittedAnswer,
    language: codingConfig.language,
    testCases: gradingTestCases,
    includeDetails: false,
  });

  const earnedPoints = gradingTestCases.length
    ? Number(((hiddenRun.passedCount / gradingTestCases.length) * points).toFixed(2))
    : 0;

  return {
    type: "coding",
    points,
    earnedPoints,
    autoGradable: true,
    requiresManualReview: false,
    correct: hiddenRun.allPassed,
    language: codingConfig.language,
    visibleTestCases,
    hiddenSummary: {
      passedCount: hiddenRun.passedCount,
      totalCount: hiddenRun.totalCount,
      allPassed: hiddenRun.allPassed,
    },
  };
}

async function runVisibleCodingTests(question, submittedAnswer) {
  const codingConfig = getCodingConfig(question);
  const visibleTestCases = parseTestCases(question.visible_test_cases_json || question.visible_test_cases);
  const hiddenTestCases = parseTestCases(question.hidden_test_cases_json || question.hidden_test_cases);

  const visibleRun = await runCodeAgainstTestCases({
    sourceCode: String(submittedAnswer || ""),
    language: codingConfig.language,
    testCases: visibleTestCases,
    includeDetails: true,
  });

  const hiddenRun = hiddenTestCases.length
    ? await runCodeAgainstTestCases({
        sourceCode: String(submittedAnswer || ""),
        language: codingConfig.language,
        testCases: hiddenTestCases,
        includeDetails: false,
      })
    : { passedCount: 0, totalCount: 0, allPassed: false, results: [] };

  return {
    language: codingConfig.language,
    visible: {
      passedCount: visibleRun.passedCount,
      totalCount: visibleRun.totalCount,
      results: visibleRun.results.map((item) => ({
        passed: item.passed,
        input: item.input,
        expected: item.expected,
        actual: item.actual,
        stderr: item.stderr,
        compileOutput: item.compileOutput,
        status: item.status,
      })),
    },
    hidden: {
      passedCount: hiddenRun.passedCount,
      totalCount: hiddenRun.totalCount,
      allPassed: hiddenRun.allPassed,
    },
  };
}

async function evaluateAttempt({ questions, answers, passScore }) {
  let autoEarnedPoints = 0;
  let autoTotalPoints = 0;
  let manualReviewPoints = 0;
  const evaluations = [];

  for (const question of questions) {
    const points = getQuestionPoints(question);
    const submittedAnswer = getSubmittedAnswer(answers, question.id);
    const questionType = question.question_type;

    if (MANUAL_REVIEW_TYPES.has(questionType)) {
      manualReviewPoints += points;
      evaluations.push({
        questionId: question.id,
        questionType,
        points,
        earnedPoints: 0,
        autoGradable: false,
        requiresManualReview: true,
        question: question.question_text,
        explanation: question.explanation || "",
        expectedAnswer: question.correct_answer_text || "",
        submittedAnswer,
      });
      continue;
    }

    if (questionType === "coding") {
      autoTotalPoints += points;
      const codingEvaluation = await evaluateCodingQuestion(question, submittedAnswer);
      autoEarnedPoints += codingEvaluation.earnedPoints;
      evaluations.push({
        questionId: question.id,
        questionType,
        submittedAnswer,
        question: question.question_text,
        explanation: question.explanation || "",
        expectedAnswer: question.correct_answer_text || "",
        ...codingEvaluation,
      });
      continue;
    }

    if (AUTO_GRADED_TYPES.has(questionType)) {
      autoTotalPoints += points;
      const isCorrect = normalizeAnswer(submittedAnswer) === normalizeAnswer(question.correct_answer_text);
      const earnedPoints = isCorrect ? points : 0;
      autoEarnedPoints += earnedPoints;
      evaluations.push({
        questionId: question.id,
        questionType,
        points,
        earnedPoints,
        autoGradable: true,
        requiresManualReview: false,
        correct: isCorrect,
        question: question.question_text,
        explanation: question.explanation || "",
        expectedAnswer: question.correct_answer_text || "",
        submittedAnswer,
      });
      continue;
    }
  }

  const roundedAutoEarned = Number(autoEarnedPoints.toFixed(2));
  const score = autoTotalPoints ? Number(((roundedAutoEarned / autoTotalPoints) * 100).toFixed(2)) : 0;
  const requiresManualReview = manualReviewPoints > 0;
  const status = requiresManualReview ? "under_review" : score >= passScore ? "passed" : "failed";

  return {
    score,
    status,
    requiresManualReview,
    stats: {
      autoEarnedPoints: roundedAutoEarned,
      autoTotalPoints,
      manualReviewPoints,
    },
    evaluations,
    autoGradedAnswers: evaluations.filter((item) => item.autoGradable),
  };
}

module.exports = {
  AUTO_GRADED_TYPES,
  MANUAL_REVIEW_TYPES,
  parseJson,
  parseQuestionOptions,
  parseTestCases,
  getCodingConfig,
  runVisibleCodingTests,
  evaluateAttempt,
};
