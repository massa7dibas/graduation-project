const fs = require("fs");

async function transcribeInterviewRecording(filePath) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const error = new Error("OPENAI_API_KEY is not configured");
    error.code = "OPENAI_NOT_CONFIGURED";
    throw error;
  }

  const formData = new FormData();
  formData.append("file", new Blob([fs.readFileSync(filePath)]), filePath.split(/[/\\]/).pop());
  formData.append("model", process.env.OPENAI_TRANSCRIPTION_MODEL || "whisper-1");

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error?.message || "Failed to transcribe interview recording");
    error.code = "OPENAI_TRANSCRIPTION_FAILED";
    throw error;
  }

  return payload.text || "";
}

async function analyzeInterviewTranscript({ transcript, traineeName, trainerName, notes }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const error = new Error("OPENAI_API_KEY is not configured");
    error.code = "OPENAI_NOT_CONFIGURED";
    throw error;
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
                "You analyze internship interviews. Return strict JSON only with keys: recommendation, summary, strengths, weaknesses, suggested_track, verdict. recommendation must be either 'Pass' or 'Fail'. verdict must be one of: frontend, backend, fullstack, qa, undecided.",
            },
          ],
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Trainee: ${traineeName}\nTrainer: ${trainerName}\nInterview notes: ${notes || "-"}\nTranscript:\n${transcript}`,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "interview_recommendation",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              recommendation: { type: "string", enum: ["Pass", "Fail"] },
              summary: { type: "string" },
              strengths: { type: "string" },
              weaknesses: { type: "string" },
              suggested_track: { type: "string" },
              verdict: {
                type: "string",
                enum: ["frontend", "backend", "fullstack", "qa", "undecided"],
              },
            },
            required: ["recommendation", "summary", "strengths", "weaknesses", "suggested_track", "verdict"],
          },
        },
      },
    }),
  });

  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error?.message || "Failed to analyze interview transcript");
    error.code = "OPENAI_ANALYSIS_FAILED";
    throw error;
  }

  const rawOutput =
    payload.output_text ||
    payload.output?.flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text ||
    "{}";

  return JSON.parse(rawOutput);
}

module.exports = {
  transcribeInterviewRecording,
  analyzeInterviewTranscript,
};
