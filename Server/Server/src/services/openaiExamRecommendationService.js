function normalizeAnswer(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function detectDomain(text) {
  const source = String(text || "").toLowerCase();

  if (/(sql|query|join|index|database|normalization|transaction|foreign key|primary key|group by|having)/.test(source)) {
    return "SQL";
  }

  if (/(stack|queue|tree|graph|hash|linked list|array|binary search|heap|data structure)/.test(source)) {
    return "Data Structures";
  }

  if (/(oop|object|class|inheritance|encapsulation|polymorphism|abstraction|interface|constructor)/.test(source)) {
    return "OOP";
  }

  return "General";
}

function buildHeuristicAnalysis({ autoGradedAnswers, score }) {
  const domainStats = new Map();
  const codingEntry = (autoGradedAnswers || []).find((item) => item.type === "coding");

  for (const item of autoGradedAnswers || []) {
    const domain = detectDomain(`${item.question || ""} ${item.explanation || ""}`);
    const current = domainStats.get(domain) || { earned: 0, total: 0 };
    current.total += Number(item.points || 0);
    current.earned += Number(item.earnedPoints || 0);
    domainStats.set(domain, current);
  }

  const ranked = [...domainStats.entries()].map(([domain, stats]) => ({
    domain,
    ratio: stats.total ? stats.earned / stats.total : 0,
    ...stats,
  }));

  ranked.sort((a, b) => b.ratio - a.ratio);

  const strengths = ranked.filter((item) => item.ratio >= 0.7).map((item) => item.domain);
  const weaknesses = ranked.filter((item) => item.ratio < 0.5).map((item) => item.domain);
  const recommendation = score >= 60 ? "Pass" : "Fail";
  const summaryParts = [
    `Automatic score: ${Number(score).toFixed(2)}%`,
    strengths.length ? `Strong areas: ${strengths.join(", ")}` : null,
    weaknesses.length ? `Needs improvement in: ${weaknesses.join(", ")}` : null,
    codingEntry?.hiddenTests
      ? `Coding hidden tests passed: ${codingEntry.hiddenTests.passed} of ${codingEntry.hiddenTests.total}`
      : null,
  ].filter(Boolean);

  return {
    recommendation,
    summary: summaryParts.join("\n"),
    strengths: strengths.join(", ") || "No strong area detected yet",
    weaknesses: weaknesses.join(", ") || "No major weak area detected",
    source: "heuristic",
  };
}

function buildAutoAnswerSheet({ questions, answers, autoGradedAnswers }) {
  if (Array.isArray(autoGradedAnswers) && autoGradedAnswers.length) {
    return autoGradedAnswers.map((item) => ({
      id: item.questionId,
      type: item.questionType,
      points: Number(item.points || 1),
      earnedPoints: Number(item.earnedPoints || 0),
      question: item.question || "",
      explanation: item.explanation || "",
      actual: item.submittedAnswer || "",
      expected: item.expectedAnswer || "",
      result: item.correct === true ? "correct" : item.correct === false ? "incorrect" : "partial",
      hiddenTests:
        item.questionType === "coding"
          ? {
              passed: item.hiddenSummary?.passedCount || 0,
              total: item.hiddenSummary?.totalCount || 0,
            }
          : null,
    }));
  }

  return (questions || [])
    .filter((question) => ["mcq", "true_false", "coding"].includes(question.question_type))
    .map((question) => {
      const submitted = (answers || []).find((item) => Number(item.questionId) === Number(question.id));
      const correct = normalizeAnswer(submitted?.answer) === normalizeAnswer(question.correct_answer_text);
      return {
        id: question.id,
        type: question.question_type,
        points: Number(question.points || 1),
        earnedPoints: correct ? Number(question.points || 1) : 0,
        question: question.question_text,
        explanation: question.explanation || "",
        actual: submitted?.answer || "",
        expected: question.correct_answer_text || "",
        result: correct ? "correct" : "incorrect",
        hiddenTests: null,
      };
    });
}

async function analyzeExamAttemptWithAI({ traineeName, score, questions, answers, autoGradedAnswers }) {
  const answerSheet = buildAutoAnswerSheet({ questions, answers, autoGradedAnswers });
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return buildHeuristicAnalysis({ autoGradedAnswers: answerSheet, score });
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_ANALYSIS_MODEL || "gpt-5-mini",
      input: [
        {
          role: "system",
          content: [
            {
              type: "input_text",
              text:
                "You evaluate trainee exam results for internship hiring. Return strict JSON only. recommendation must be either 'Pass' or 'Fail'. summary must be professional English written as 2 to 4 short lines separated by newline characters. Mention concrete strengths, weak areas, and coding hidden-test performance when available. Base the recommendation only on the provided auto-graded evidence. Do not invent facts.",
            },
          ],
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text:
                `Trainee: ${traineeName}\n` +
                `Auto score: ${score}\n` +
                "Evaluate whether the trainee is currently suitable to proceed based on this exam alone.\n" +
                "Focus on SQL, OOP, Data Structures, and coding execution results when present.\n" +
                `Auto-graded results:\n${JSON.stringify(answerSheet, null, 2)}`,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "exam_recommendation",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              recommendation: { type: "string", enum: ["Pass", "Fail"] },
              summary: { type: "string" },
              strengths: { type: "string" },
              weaknesses: { type: "string" },
            },
            required: ["recommendation", "summary", "strengths", "weaknesses"],
          },
        },
      },
    }),
  });

  const payload = await response.json();
  if (!response.ok) {
    return buildHeuristicAnalysis({ autoGradedAnswers: answerSheet, score });
  }

  const rawOutput =
    payload.output_text ||
    payload.output?.flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text ||
    "{}";

  const parsed = JSON.parse(rawOutput);
  return {
    ...parsed,
    source: "openai",
  };
}

module.exports = {
  analyzeExamAttemptWithAI,
};
