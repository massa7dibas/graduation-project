import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { exitSecureFullscreen, requestSecureFullscreen } from "../services/secureExam";

function normalizeQuestion(question) {
  const questionType = question.question_type || "short_answer";
  const options = question.options;

  if (questionType === "true_false") {
    return {
      ...question,
      question_type: questionType,
      resolvedOptions: ["true", "false"],
      resolvedMeta: {},
    };
  }

  return {
    ...question,
    question_type: questionType,
    resolvedOptions: Array.isArray(options) ? options : [],
    resolvedMeta: !Array.isArray(options) && options ? options : {},
  };
}

function formatRemainingTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function renderQuestionPrompt(question) {
  const meta = question.resolvedMeta || {};

  if (question.question_type === "fill_blank") {
    return (
      <div className="exam-rich-question">
        <p>
          {meta.beforeText || ""}
          {" "}
          <strong>_____</strong>
          {" "}
          {meta.afterText || ""}
        </p>
      </div>
    );
  }

  if (question.question_type === "logic_scenario") {
    return (
      <div className="exam-rich-question">
        <p>{meta.question || question.question_text}</p>
        {meta.context ? (
          <>
            <strong>Scenario</strong>
            <pre className="exam-code-block">{meta.context}</pre>
          </>
        ) : null}
      </div>
    );
  }

  if (question.question_type === "code_analysis" || question.question_type === "debugging") {
    return (
      <div className="exam-rich-question">
        <p>{meta.prompt || question.question_text}</p>
        {meta.code ? (
          <>
            <strong>Code</strong>
            <pre className="exam-code-block">{meta.code}</pre>
          </>
        ) : null}
      </div>
    );
  }

  if (question.question_type === "coding") {
    return (
      <div className="exam-rich-question">
        <p>{meta.prompt || question.question_text}</p>
        <p>
          <strong>Language:</strong> {meta.language || "javascript"}
        </p>
        {Array.isArray(question.visible_test_cases) && question.visible_test_cases.length ? (
          <div className="exam-test-examples">
            <strong>Example Test Cases</strong>
            {question.visible_test_cases.map((testCase, index) => (
              <article className="exam-test-card" key={`${question.id}-example-${index}`}>
                <p><strong>Example {index + 1}</strong></p>
                <p><strong>Input</strong></p>
                <pre className="exam-code-block">{testCase.input || "(empty input)"}</pre>
                <p><strong>Expected Output</strong></p>
                <pre className="exam-code-block">{testCase.expected || "(empty output)"}</pre>
              </article>
            ))}
          </div>
        ) : null}
        {meta.starterCode ? (
          <>
            <strong>Starter Code</strong>
            <pre className="exam-code-block">{meta.starterCode}</pre>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="exam-rich-question">
      <p>{question.question_text}</p>
    </div>
  );
}

function AttemptResult({ attempt, resultDetails }) {
  const isUnderReview = attempt.status === "under_review";
  const summaryLines = String(attempt.recommendation_summary || "")
    .split(/\r?\n+/)
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    <article className="panel">
      <h3>Your Result</h3>
      <div className="exam-result-grid">
        <article className="exam-result-stat">
          <span>Status</span>
          <strong>{isUnderReview ? "under review" : attempt.status}</strong>
        </article>

        {!isUnderReview ? (
          <article className="exam-result-stat">
            <span>Score</span>
            <strong>{attempt.score}</strong>
          </article>
        ) : null}

        {!isUnderReview && attempt.recommendation ? (
          <article className="exam-result-stat">
            <span>Recommendation</span>
            <strong>{attempt.recommendation}</strong>
          </article>
        ) : null}
      </div>

      {isUnderReview ? (
        <p>Your exam has manual-review questions and is waiting for trainer evaluation.</p>
      ) : null}

      {!isUnderReview && summaryLines.length ? (
        <article className="exam-summary-card" dir="rtl">
          <h4>AI Summary</h4>
          {summaryLines.map((line, index) => (
            <p key={`${attempt.id}-summary-${index}`}>{line}</p>
          ))}
        </article>
      ) : null}

      {resultDetails}
      <p>Submitted: {new Date(attempt.submitted_at).toLocaleString()}</p>
    </article>
  );
}

function ExamExperience({
  title,
  subtitle,
  details,
  durationMinutes = 0,
  questions,
  answers,
  setAnswers,
  attempt,
  resultDetails = null,
  onSubmit,
  onRunCodeTests = null,
  submitting = false,
  success = "",
  error = "",
  backTo,
  backLabel,
  previewMode = false,
  allowBackNavigation = true,
  showExitButton = true,
}) {
  const navigate = useNavigate();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const hadFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const [secureModeWarning, setSecureModeWarning] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(
    previewMode ? 0 : Math.max(Number(durationMinutes || 0) * 60, 0)
  );
  const [codeRunState, setCodeRunState] = useState({});

  const normalizedQuestions = useMemo(() => questions.map(normalizeQuestion), [questions]);
  const maxIndex = Math.max(normalizedQuestions.length - 1, 0);
  const safeCurrentIndex = Math.min(Math.max(currentIndex, 0), maxIndex);
  const currentQuestion = normalizedQuestions[safeCurrentIndex] || null;
  const isLastQuestion = safeCurrentIndex === normalizedQuestions.length - 1;
  const isFirstQuestion = safeCurrentIndex === 0;
  const warningThresholdSeconds = Math.floor(Number(durationMinutes || 0) * 60 * 0.2);
  const timerDanger = !previewMode && remainingSeconds > 0 && remainingSeconds <= warningThresholdSeconds;

  useEffect(() => {
    requestSecureFullscreen();

    function handleFullscreenChange() {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);

      if (active) {
        hadFullscreenRef.current = true;
        setSecureModeWarning("");
        return;
      }

      if (!previewMode && hadFullscreenRef.current && !attempt) {
        setSecureModeWarning("Secure mode was interrupted. Return to fullscreen immediately to continue the exam.");
        requestSecureFullscreen();
      }
    }

    function preventClipboardActions(event) {
      event.preventDefault();
    }

    function handleBeforeUnload(event) {
      if (previewMode || attempt) return undefined;
      event.preventDefault();
      event.returnValue = "";
      return "";
    }

    function handlePopState() {
      if (previewMode || attempt) return;
      window.history.pushState(null, "", window.location.href);
    }

    if (!previewMode && !attempt) {
      window.history.pushState(null, "", window.location.href);
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("copy", preventClipboardActions);
    document.addEventListener("cut", preventClipboardActions);
    document.addEventListener("paste", preventClipboardActions);
    document.addEventListener("contextmenu", preventClipboardActions);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("copy", preventClipboardActions);
      document.removeEventListener("cut", preventClipboardActions);
      document.removeEventListener("paste", preventClipboardActions);
      document.removeEventListener("contextmenu", preventClipboardActions);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [attempt, previewMode]);

  useEffect(() => {
    if (previewMode || attempt || submitting || remainingSeconds <= 0) return;

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          if (onSubmit) {
            onSubmit();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [attempt, onSubmit, previewMode, remainingSeconds, submitting]);

  function updateAnswer(questionId, nextValue) {
    setAnswers((prev) => ({ ...prev, [questionId]: nextValue }));
  }

  async function handleRunCodeTests(question) {
    if (!onRunCodeTests || !question || submitting) return;

    setCodeRunState((prev) => ({
      ...prev,
      [question.id]: { loading: true, error: "", data: null },
    }));

    try {
      const results = await onRunCodeTests(question, answers[question.id] || "");
      setCodeRunState((prev) => ({
        ...prev,
        [question.id]: { loading: false, error: "", data: results },
      }));
    } catch (runError) {
      setCodeRunState((prev) => ({
        ...prev,
        [question.id]: {
          loading: false,
          error: runError?.response?.data?.message || runError?.message || "Failed to run tests",
          data: null,
        },
      }));
    }
  }

  function renderAnswerField(question) {
    if (!question) return null;

    const value = answers[question.id] || "";

    if (question.question_type === "mcq" || question.question_type === "true_false") {
      return (
        <select value={value} onChange={(e) => updateAnswer(question.id, e.target.value)}>
          <option value="">Select answer</option>
          {question.resolvedOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
    }

    if (question.question_type === "fill_blank") {
      return (
        <input
          value={value}
          onChange={(e) => updateAnswer(question.id, e.target.value)}
          placeholder="Write the missing word"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      );
    }

    if (question.question_type === "coding") {
      const runState = codeRunState[question.id];
      return (
        <div className="exam-code-answer">
          <textarea
            className="text-area exam-code-editor"
            value={value}
            onChange={(e) => updateAnswer(question.id, e.target.value)}
            placeholder={`Write ${question.resolvedMeta.language || "code"} here`}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />

          {onRunCodeTests ? (
            <div className="exam-code-actions">
              <button type="button" onClick={() => handleRunCodeTests(question)} disabled={runState?.loading || !value.trim()}>
                {runState?.loading ? "Running tests..." : "Run tests"}
              </button>
            </div>
          ) : null}

          {runState?.error ? <p className="error-text">{runState.error}</p> : null}
          {runState?.data ? (
            <div className="exam-test-results">
              <h4>Example Test Results</h4>
              {runState.data.visible.totalCount ? (
                runState.data.visible.results.map((result, index) => (
                  <article className="exam-test-card" key={`${question.id}-result-${index}`}>
                    <p>
                      <strong>Test {index + 1}</strong>: {result.passed ? "passed" : "failed"}
                    </p>
                    <p><strong>Program Input</strong></p>
                    <pre className="exam-code-block">{result.input || "(empty input)"}</pre>
                    <p><strong>Expected Output</strong></p>
                    <pre className="exam-code-block">{result.expected || "(empty output)"}</pre>
                    <p><strong>Your Output</strong></p>
                    <pre className="exam-code-block">{result.actual || result.stderr || result.compileOutput || "(no output)"}</pre>
                  </article>
                ))
              ) : (
                <p>No example tests were added.</p>
              )}

              <p>
                Hidden tests: {runState.data.hidden.passedCount} / {runState.data.hidden.totalCount} passed
              </p>
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <textarea
        className="text-area"
        value={value}
        onChange={(e) => updateAnswer(question.id, e.target.value)}
        placeholder="Write your answer"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
    );
  }

  async function handleBackExit() {
    await exitSecureFullscreen();
    navigate(backTo);
  }

  function goToNextQuestion() {
    setCurrentIndex((prev) => Math.min(prev + 1, maxIndex));
  }

  function goToPreviousQuestion() {
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
  }

  function handleFinishClick() {
    if (previewMode || !isLastQuestion || submitting) {
      return;
    }

    onSubmit();
  }

  return (
    <section className="exam-shell">
      <div className="row-between">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {showExitButton ? (
          <button type="button" onClick={handleBackExit}>
            {backLabel}
          </button>
        ) : null}
      </div>

      {!previewMode && !attempt ? (
        <article className="panel">
          <div className="row-between">
            <strong>Time Remaining</strong>
            <strong className={timerDanger ? "exam-timer danger" : "exam-timer"}>
              {formatRemainingTime(remainingSeconds)}
            </strong>
          </div>
        </article>
      ) : null}

      {!isFullscreen ? (
        <article className="panel secure-exam-banner">
          <p>Secure exam mode is active. Click below if fullscreen did not open automatically.</p>
          <button type="button" onClick={requestSecureFullscreen}>
            Enter secure mode
          </button>
        </article>
      ) : null}

      {error ? <p className="error-text">{error}</p> : null}
      {secureModeWarning ? <p className="error-text">{secureModeWarning}</p> : null}

      {details ? (
        <article className="panel">
          <h3>Exam Details</h3>
          {details}
        </article>
      ) : null}

      {attempt ? (
        <AttemptResult attempt={attempt} resultDetails={resultDetails} />
      ) : (
        <article className="panel exam-form">
          <div className="row-between">
            <h3>{previewMode ? "Preview" : "Questions"}</h3>
            <span>
              Question {normalizedQuestions.length ? safeCurrentIndex + 1 : 0} / {normalizedQuestions.length}
            </span>
          </div>

          {currentQuestion ? (
            <article className="exam-player-card">
              <div className="row-between">
                <strong>{currentQuestion.question_type.replaceAll("_", " ")}</strong>
                <strong>{currentQuestion.points} point(s)</strong>
              </div>

              {renderQuestionPrompt(currentQuestion)}
              {renderAnswerField(currentQuestion)}
            </article>
          ) : (
            <p>No questions were added to this exam yet.</p>
          )}

          <div className="exam-nav">
            <div>
              {!isFirstQuestion && allowBackNavigation ? (
                <button type="button" onClick={goToPreviousQuestion}>
                  Previous
                </button>
              ) : null}
            </div>

            {!previewMode && normalizedQuestions.length ? (
              isLastQuestion ? (
                <button type="button" disabled={submitting} onClick={handleFinishClick}>
                  {submitting ? "Finishing..." : "Finish attempt"}
                </button>
              ) : (
                <button type="button" onClick={goToNextQuestion}>
                  Next
                </button>
              )
            ) : null}

            {previewMode && normalizedQuestions.length ? (
              !isLastQuestion ? (
                <button type="button" onClick={goToNextQuestion}>
                  Next
                </button>
              ) : (
                <div />
              )
            ) : null}
          </div>

          {success ? <p className="success-text">{success}</p> : null}
        </article>
      )}
    </section>
  );
}

export default ExamExperience;
