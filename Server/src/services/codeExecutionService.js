const LANGUAGE_CONFIG = {
  c: 50,
  cpp: 54,
  java: 62,
  javascript: 63,
  python: 71,
  csharp: 51,
};

function getExecutionConfig(language) {
  const languageId = LANGUAGE_CONFIG[language];
  if (!languageId) {
    const error = new Error("Unsupported language for execution");
    error.code = "UNSUPPORTED_LANGUAGE";
    throw error;
  }

  return { languageId };
}

async function createSubmission({ sourceCode, language, stdinText }) {
  const { languageId } = getExecutionConfig(language);
  const endpoint = process.env.JUDGE0_API_URL || "https://ce.judge0.com";
  const headers = {
    "Content-Type": "application/json",
  };

  if (process.env.JUDGE0_AUTH_TOKEN) {
    headers["X-Auth-Token"] = process.env.JUDGE0_AUTH_TOKEN;
  }

  const response = await fetch(`${endpoint}/submissions?base64_encoded=false&wait=false`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      source_code: sourceCode,
      language_id: languageId,
      stdin: stdinText || "",
    }),
  });

  const payload = await response.json();
  if (!response.ok || !payload.token) {
    const error = new Error(payload.error || "Failed to submit code for execution");
    error.code = "EXECUTION_SUBMIT_FAILED";
    throw error;
  }

  return { endpoint, token: payload.token, headers };
}

async function waitForSubmissionResult({ endpoint, token, headers }) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const response = await fetch(
      `${endpoint}/submissions/${token}?base64_encoded=false&fields=stdout,stderr,compile_output,message,status`,
      { headers }
    );
    const payload = await response.json();

    if (!response.ok) {
      const error = new Error(payload.error || "Failed to fetch execution result");
      error.code = "EXECUTION_RESULT_FAILED";
      throw error;
    }

    const statusId = payload.status?.id;
    if (![1, 2].includes(statusId)) {
      return {
        stdout: payload.stdout || "",
        stderr: payload.stderr || payload.message || "",
        compileOutput: payload.compile_output || "",
        status: payload.status?.description || "Finished",
      };
    }
  }

  return {
    stdout: "",
    stderr: "Execution timed out while waiting for result.",
    compileOutput: "",
    status: "Timed Out",
  };
}

async function executeCode({ sourceCode, language, stdinText }) {
  const submission = await createSubmission({ sourceCode, language, stdinText });
  return waitForSubmissionResult(submission);
}

module.exports = {
  executeCode,
};
