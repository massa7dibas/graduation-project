import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../../services/api";

const questionTypes = [
  { value: "mcq", label: "Multiple Choice" },
  { value: "true_false", label: "True / False" },
  { value: "short_answer", label: "Short Answer" },
  { value: "debugging", label: "Debugging" },
  { value: "fill_blank", label: "Fill in the Blank" },
  { value: "coding", label: "Coding Problem" },
  { value: "code_analysis", label: "Code Analysis" },
  { value: "logic_scenario", label: "Logic / Scenario" },
];

const defaultMcqOptions = ["", "", "", ""];

const defaultForm = {
  questionType: "mcq",
  points: 1,
  questionText: "",
  correctAnswer: "",
  explanation: "",
  visibleTestCases: "[]",
  hiddenTestCases: "[]",
  fillBlankBefore: "",
  fillBlankAfter: "",
  shortAnswerPrompt: "",
  debuggingPrompt: "",
  debuggingCode: "",
  codeAnalysisPrompt: "",
  codeAnalysisCode: "",
  logicScenarioContext: "",
  logicScenarioQuestion: "",
  codingPrompt: "",
  codingStarterCode: "",
  codingLanguage: "javascript",
};

function parseJsonValue(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "object") return value;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function splitBlankQuestion(text) {
  const source = String(text || "");
  const [before = "", after = ""] = source.split(/_{3,}/);
  return {
    before: before.trim(),
    after: after.trim(),
  };
}

function buildQuestionText(form) {
  switch (form.questionType) {
    case "fill_blank": {
      const before = form.fillBlankBefore.trim();
      const after = form.fillBlankAfter.trim();
      if (before && after) return `${before} ___ ${after}`;
      if (before) return `${before} ___`;
      if (after) return `___ ${after}`;
      return "";
    }
    case "short_answer":
      return form.shortAnswerPrompt.trim();
    case "debugging":
      return [form.debuggingPrompt.trim(), form.debuggingCode.trim() ? `Code:\n${form.debuggingCode.trim()}` : ""]
        .filter(Boolean)
        .join("\n\n");
    case "code_analysis":
      return [
        form.codeAnalysisPrompt.trim(),
        form.codeAnalysisCode.trim() ? `Code:\n${form.codeAnalysisCode.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    case "logic_scenario":
      return [
        form.logicScenarioContext.trim() ? `Scenario:\n${form.logicScenarioContext.trim()}` : "",
        form.logicScenarioQuestion.trim() ? `Question:\n${form.logicScenarioQuestion.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    case "coding":
      return [
        form.codingPrompt.trim(),
        form.codingStarterCode.trim() ? `Starter Code:\n${form.codingStarterCode.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    default:
      return form.questionText.trim();
  }
}

function buildOptionsPayload(form, mcqOptions) {
  switch (form.questionType) {
    case "mcq":
      return mcqOptions.filter((item) => item.trim());
    case "fill_blank":
      return {
        beforeText: form.fillBlankBefore.trim(),
        afterText: form.fillBlankAfter.trim(),
      };
    case "short_answer":
      return {
        prompt: form.shortAnswerPrompt.trim(),
      };
    case "debugging":
      return {
        prompt: form.debuggingPrompt.trim(),
        code: form.debuggingCode,
      };
    case "code_analysis":
      return {
        prompt: form.codeAnalysisPrompt.trim(),
        code: form.codeAnalysisCode,
      };
    case "logic_scenario":
      return {
        context: form.logicScenarioContext.trim(),
        question: form.logicScenarioQuestion.trim(),
      };
    case "coding":
      return {
        prompt: form.codingPrompt.trim(),
        starterCode: form.codingStarterCode,
        language: form.codingLanguage || "javascript",
      };
    default:
      return [];
  }
}

function hydrateFormFromQuestion(question, optionsValue) {
  const nextForm = {
    ...defaultForm,
    questionType: question.question_type || "mcq",
    points: Number(question.points || 1),
    questionText: question.question_text || "",
    correctAnswer: question.correct_answer_text || "",
    explanation: question.explanation || "",
    visibleTestCases: JSON.stringify(parseJsonValue(question.visible_test_cases_json, []), null, 2),
    hiddenTestCases: JSON.stringify(parseJsonValue(question.hidden_test_cases_json, []), null, 2),
  };

  switch (question.question_type) {
    case "fill_blank": {
      const blankMeta = optionsValue && !Array.isArray(optionsValue) ? optionsValue : {};
      const split = splitBlankQuestion(question.question_text);
      nextForm.fillBlankBefore = blankMeta.beforeText || split.before;
      nextForm.fillBlankAfter = blankMeta.afterText || split.after;
      nextForm.correctAnswer = String(question.correct_answer_text || "").toLowerCase();
      break;
    }
    case "short_answer": {
      nextForm.shortAnswerPrompt =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.prompt
          ? optionsValue.prompt
          : question.question_text || "";
      break;
    }
    case "debugging": {
      nextForm.debuggingPrompt =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.prompt
          ? optionsValue.prompt
          : question.question_text || "";
      nextForm.debuggingCode =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.code ? optionsValue.code : "";
      break;
    }
    case "code_analysis": {
      nextForm.codeAnalysisPrompt =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.prompt
          ? optionsValue.prompt
          : question.question_text || "";
      nextForm.codeAnalysisCode =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.code ? optionsValue.code : "";
      break;
    }
    case "logic_scenario": {
      nextForm.logicScenarioContext =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.context ? optionsValue.context : "";
      nextForm.logicScenarioQuestion =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.question
          ? optionsValue.question
          : question.question_text || "";
      break;
    }
    case "coding": {
      nextForm.codingPrompt =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.prompt
          ? optionsValue.prompt
          : question.question_text || "";
      nextForm.codingStarterCode =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.starterCode ? optionsValue.starterCode : "";
      nextForm.codingLanguage =
        optionsValue && !Array.isArray(optionsValue) && optionsValue.language ? optionsValue.language : "javascript";
      break;
    }
    default:
      break;
  }

  return nextForm;
}

function isLowercaseFillBlankAnswer(value) {
  return /^[a-z\s]+$/.test(String(value || "").trim());
}

function TrainerQuestionFormPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const examId = searchParams.get("examId");
  const questionId = searchParams.get("questionId");

  const [form, setForm] = useState(defaultForm);
  const [mcqOptions, setMcqOptions] = useState(defaultMcqOptions);
  const [trueFalseAnswer, setTrueFalseAnswer] = useState("true");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const selectedType = form.questionType;

  useEffect(() => {
    if (!examId || !questionId) return;

    api.get(`/trainers/company-exams/${examId}/questions`).then((response) => {
      const question = (response.data.questions || []).find((item) => Number(item.id) === Number(questionId));
      if (!question) return;

      const optionsValue = parseJsonValue(question.options_json, []);
      const normalizedOptions = Array.isArray(optionsValue) ? [...optionsValue, "", "", "", ""].slice(0, 4) : defaultMcqOptions;

      setForm(hydrateFormFromQuestion(question, optionsValue));
      setMcqOptions(normalizedOptions);

      if (question.question_type === "true_false") {
        setTrueFalseAnswer((question.correct_answer_text || "true").toLowerCase() === "false" ? "false" : "true");
      }
    });
  }, [examId, questionId]);

  function handleTypeChange(nextType) {
    setForm((prev) => ({
      ...prev,
      questionType: nextType,
      questionText: nextType === "mcq" || nextType === "true_false" ? prev.questionText : "",
      correctAnswer: "",
    }));

    if (nextType === "mcq") {
      setMcqOptions(defaultMcqOptions);
    }

    if (nextType === "true_false") {
      setTrueFalseAnswer("true");
    }
  }

  function updateMcqOption(index, value) {
    const copy = [...mcqOptions];
    copy[index] = value;
    setMcqOptions(copy);
  }

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function validatePayload(payload) {
    if (!payload.questionText.trim()) {
      return "Question text is required";
    }

    if (!Number.isFinite(Number(payload.points)) || Number(payload.points) < 1) {
      return "Question points must be at least 1";
    }

    if (payload.questionType === "mcq") {
      const filtered = payload.options.filter((item) => item.trim());
      if (filtered.length < 2) {
        return "MCQ needs at least 2 options";
      }
      if (!payload.correctAnswer.trim()) {
        return "Please choose the correct MCQ answer";
      }
    }

    if (payload.questionType === "true_false" && !payload.correctAnswer) {
      return "Please choose True or False";
    }

    if (payload.questionType === "fill_blank") {
      if (!form.fillBlankBefore.trim()) return "Fill in the blank needs text before the blank";
      if (!form.fillBlankAfter.trim()) return "Fill in the blank needs text after the blank";
      if (!payload.correctAnswer.trim()) return "Correct answer is required for fill in the blank";
      if (!isLowercaseFillBlankAnswer(payload.correctAnswer)) {
        return "Fill in the blank answer must use lowercase English letters only";
      }
    }

    if (payload.questionType === "short_answer" && !payload.correctAnswer.trim()) {
      return "Short answer needs the expected correct answer";
    }

    if (payload.questionType === "debugging") {
      if (!form.debuggingPrompt.trim()) return "Debugging question needs a prompt";
      if (!form.debuggingCode.trim()) return "Debugging question needs code to debug";
      if (!payload.correctAnswer.trim()) return "Debugging question needs the expected fix or answer";
    }

    if (payload.questionType === "code_analysis") {
      if (!form.codeAnalysisPrompt.trim()) return "Code analysis needs a prompt";
      if (!form.codeAnalysisCode.trim()) return "Code analysis needs a code snippet";
      if (!payload.correctAnswer.trim()) return "Code analysis needs the expected answer";
    }

    if (payload.questionType === "logic_scenario") {
      if (!form.logicScenarioContext.trim()) return "Logic / scenario question needs a scenario";
      if (!form.logicScenarioQuestion.trim()) return "Logic / scenario question needs a direct question";
      if (!payload.correctAnswer.trim()) return "Logic / scenario question needs the expected answer";
    }

    if (payload.questionType === "coding") {
      if (!form.codingPrompt.trim()) return "Coding problem needs a problem statement";
      let visibleCases;
      let hiddenCases;
      try {
        visibleCases = JSON.parse(payload.visibleTestCases);
        hiddenCases = JSON.parse(payload.hiddenTestCases);
      } catch {
        return "Visible/hidden test cases must be valid JSON arrays";
      }
      if (!Array.isArray(visibleCases) || visibleCases.length < 1) {
        return "Coding problem needs at least 1 example test case";
      }
      if (!Array.isArray(hiddenCases) || hiddenCases.length !== 5) {
        return "Coding problem needs exactly 5 hidden test cases";
      }
      const allCases = [...visibleCases, ...hiddenCases];
      const invalidCase = allCases.find(
        (item) => !item || typeof item !== "object" || typeof item.input !== "string" || typeof item.expected !== "string"
      );
      if (invalidCase) {
        return "Each test case must include string input and expected fields";
      }
    }

    if (["short_answer", "debugging", "code_analysis", "logic_scenario"].includes(payload.questionType)) {
      if (!payload.correctAnswer.trim()) {
        return "Correct answer is required for this question type";
      }
    }

    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!examId) {
      setError("Missing examId");
      return;
    }

    const questionText = buildQuestionText(form);
    const optionsPayload = buildOptionsPayload(form, mcqOptions);
    const correctAnswer =
      form.questionType === "true_false"
        ? trueFalseAnswer
        : form.questionType === "fill_blank"
          ? form.correctAnswer.toLowerCase().trim()
          : form.correctAnswer;

    const payload = {
      questionType: form.questionType,
      points: Math.max(Number(form.points || 1), 1),
      questionText,
      correctAnswer,
      explanation: form.explanation,
      options: optionsPayload,
      visibleTestCases: form.questionType === "coding" ? form.visibleTestCases : "[]",
      hiddenTestCases: form.questionType === "coding" ? form.hiddenTestCases : "[]",
    };

    const validationError = validatePayload(payload);
    if (validationError) {
      setError(validationError);
      return;
    }

    try {
      if (questionId) {
        await api.put(`/trainers/questions/${questionId}`, payload);
        setMessage("Question updated");
      } else {
        await api.post(`/trainers/company-exams/${examId}/questions`, payload);
        setMessage("Question added");
      }

      setTimeout(() => navigate("/trainer-exams", { replace: true }), 500);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save question");
    }
  }

  function renderTypeSpecificFields() {
    if (selectedType === "mcq") {
      return (
        <>
          <label className="auth-field">
            <span>Question Text</span>
            <textarea
              className="text-area"
              placeholder="Write the full MCQ question"
              value={form.questionText}
              onChange={(e) => updateField("questionText", e.target.value)}
              required
            />
          </label>

          <p>Enter options, then choose the correct one.</p>
          {mcqOptions.map((option, index) => (
            <input
              key={index}
              placeholder={`Option ${index + 1}`}
              value={option}
              onChange={(e) => updateMcqOption(index, e.target.value)}
            />
          ))}

          <label className="auth-field">
            <span>Correct Answer</span>
            <select value={form.correctAnswer} onChange={(e) => updateField("correctAnswer", e.target.value)} required>
              <option value="">Select correct option</option>
              {mcqOptions
                .filter((option) => option.trim())
                .map((option, idx) => (
                  <option key={`${option}-${idx}`} value={option}>
                    {option}
                  </option>
                ))}
            </select>
          </label>
        </>
      );
    }

    if (selectedType === "true_false") {
      return (
        <>
          <label className="auth-field">
            <span>Question Text</span>
            <textarea
              className="text-area"
              placeholder="Write the statement clearly"
              value={form.questionText}
              onChange={(e) => updateField("questionText", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Correct Answer</span>
            <select value={trueFalseAnswer} onChange={(e) => setTrueFalseAnswer(e.target.value)}>
              <option value="true">True</option>
              <option value="false">False</option>
            </select>
          </label>
        </>
      );
    }

    if (selectedType === "fill_blank") {
      return (
        <>
          <label className="auth-field">
            <span>Text Before Blank</span>
            <textarea
              className="text-area"
              placeholder="Example: JavaScript uses"
              value={form.fillBlankBefore}
              onChange={(e) => updateField("fillBlankBefore", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Text After Blank</span>
            <textarea
              className="text-area"
              placeholder="Example: to declare variables"
              value={form.fillBlankAfter}
              onChange={(e) => updateField("fillBlankAfter", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Correct Answer</span>
            <input
              placeholder="small letters only"
              value={form.correctAnswer}
              onChange={(e) => updateField("correctAnswer", e.target.value.toLowerCase())}
              required
            />
          </label>
        </>
      );
    }

    if (selectedType === "short_answer") {
      return (
        <>
          <label className="auth-field">
            <span>Question Prompt</span>
            <textarea
              className="text-area"
              placeholder="Write the short answer question"
              value={form.shortAnswerPrompt}
              onChange={(e) => updateField("shortAnswerPrompt", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Expected Correct Answer</span>
            <textarea
              className="text-area"
              placeholder="Write the expected answer"
              value={form.correctAnswer}
              onChange={(e) => updateField("correctAnswer", e.target.value)}
              required
            />
          </label>
        </>
      );
    }

    if (selectedType === "debugging") {
      return (
        <>
          <label className="auth-field">
            <span>Debugging Prompt</span>
            <textarea
              className="text-area"
              placeholder="Explain the bug or ask what needs to be fixed"
              value={form.debuggingPrompt}
              onChange={(e) => updateField("debuggingPrompt", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Broken Code</span>
            <textarea
              className="text-area"
              placeholder="Paste the code that contains the bug"
              value={form.debuggingCode}
              onChange={(e) => updateField("debuggingCode", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Expected Fix / Answer</span>
            <textarea
              className="text-area"
              placeholder="Describe the correct fix"
              value={form.correctAnswer}
              onChange={(e) => updateField("correctAnswer", e.target.value)}
              required
            />
          </label>
        </>
      );
    }

    if (selectedType === "code_analysis") {
      return (
        <>
          <label className="auth-field">
            <span>Analysis Prompt</span>
            <textarea
              className="text-area"
              placeholder="Ask what the code does or what its output is"
              value={form.codeAnalysisPrompt}
              onChange={(e) => updateField("codeAnalysisPrompt", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Code Snippet</span>
            <textarea
              className="text-area"
              placeholder="Paste the code to analyze"
              value={form.codeAnalysisCode}
              onChange={(e) => updateField("codeAnalysisCode", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Expected Correct Answer</span>
            <textarea
              className="text-area"
              placeholder="Write the correct explanation or output"
              value={form.correctAnswer}
              onChange={(e) => updateField("correctAnswer", e.target.value)}
              required
            />
          </label>
        </>
      );
    }

    if (selectedType === "logic_scenario") {
      return (
        <>
          <label className="auth-field">
            <span>Scenario</span>
            <textarea
              className="text-area"
              placeholder="Describe the scenario or situation"
              value={form.logicScenarioContext}
              onChange={(e) => updateField("logicScenarioContext", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Question</span>
            <textarea
              className="text-area"
              placeholder="Ask the exact question based on the scenario"
              value={form.logicScenarioQuestion}
              onChange={(e) => updateField("logicScenarioQuestion", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Expected Correct Answer</span>
            <textarea
              className="text-area"
              placeholder="Write the expected answer"
              value={form.correctAnswer}
              onChange={(e) => updateField("correctAnswer", e.target.value)}
              required
            />
          </label>
        </>
      );
    }

    if (selectedType === "coding") {
      return (
        <>
          <label className="auth-field">
            <span>Problem Statement</span>
            <textarea
              className="text-area"
              placeholder="Write the exact problem the trainee must solve"
              value={form.codingPrompt}
              onChange={(e) => updateField("codingPrompt", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Programming Language</span>
            <select value={form.codingLanguage} onChange={(e) => updateField("codingLanguage", e.target.value)}>
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
              <option value="java">Java</option>
              <option value="cpp">C++</option>
              <option value="c">C</option>
              <option value="csharp">C#</option>
            </select>
          </label>

          <label className="auth-field">
            <span>Starter Code / Template</span>
            <textarea
              className="text-area"
              placeholder="Starter code shown to the trainee inside the coding editor"
              value={form.codingStarterCode}
              onChange={(e) => updateField("codingStarterCode", e.target.value)}
            />
          </label>

          <label className="auth-field">
            <span>Reference Solution / Notes (optional)</span>
            <textarea
              className="text-area"
              placeholder="Optional reference solution or notes for the reviewer"
              value={form.correctAnswer}
              onChange={(e) => updateField("correctAnswer", e.target.value)}
            />
          </label>

          <label className="auth-field">
            <span>Example Test Cases (JSON)</span>
            <textarea
              className="text-area"
              placeholder={'[\n  {\n    "input": "3\\n1 5 2",\n    "expected": "5"\n  }\n]'}
              value={form.visibleTestCases}
              onChange={(e) => updateField("visibleTestCases", e.target.value)}
            />
          </label>

          <label className="auth-field">
            <span>Hidden Test Cases (JSON, exactly 5)</span>
            <textarea
              className="text-area"
              placeholder={'[\n  {\n    "input": "5\\n9 1 4 7 3",\n    "expected": "9"\n  }\n]'}
              value={form.hiddenTestCases}
              onChange={(e) => updateField("hiddenTestCases", e.target.value)}
            />
          </label>
        </>
      );
    }

    return null;
  }

  return (
    <section>
      <h2>{questionId ? "Edit Question" : "Add Question"}</h2>
      <p>Each question type now uses its own dedicated fields.</p>

      <article className="panel">
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-field">
            <span>Question Type</span>
            <select value={form.questionType} onChange={(e) => handleTypeChange(e.target.value)}>
              {questionTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>

          {renderTypeSpecificFields()}

          <label className="auth-field">
            <span>Question Points</span>
            <input
              type="number"
              min="1"
              value={form.points}
              onChange={(e) => updateField("points", e.target.value)}
              required
            />
          </label>

          <label className="auth-field">
            <span>Explanation (optional)</span>
            <textarea
              className="text-area"
              placeholder="Optional explanation for reviewers"
              value={form.explanation}
              onChange={(e) => updateField("explanation", e.target.value)}
            />
          </label>

          <button type="submit">{questionId ? "Update Question" : "Add Question"}</button>
        </form>

        <div className="auth-links">
          <Link to="/trainer-exams">Back to exam manager</Link>
        </div>

        {message ? <p className="success-text">{message}</p> : null}
        {error ? <p className="error-text">{error}</p> : null}
      </article>
    </section>
  );
}

export default TrainerQuestionFormPage;
