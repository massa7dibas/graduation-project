import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Editor from "react-simple-code-editor";
import Prism from "prismjs";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-java";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-csharp";
import "prismjs/components/prism-python";
import api from "../../services/api";
import { getSession } from "../../services/session";
import { loadJitsiScript } from "../../services/jitsi";

const codingLanguages = [
  { value: "c", label: "C", prism: "c" },
  { value: "java", label: "Java", prism: "java" },
  { value: "cpp", label: "C++", prism: "cpp" },
  { value: "javascript", label: "JavaScript", prism: "javascript" },
  { value: "python", label: "Python", prism: "python" },
  { value: "csharp", label: "C#", prism: "csharp" },
];

function highlightCode(code, language) {
  const languageConfig = codingLanguages.find((item) => item.value === language);
  const prismLanguage = Prism.languages[languageConfig?.prism || "java"] || Prism.languages.clike;
  return Prism.highlight(code, prismLanguage, languageConfig?.prism || "java");
}

function InterviewRoomPage() {
  const { roomName } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const containerRef = useRef(null);
  const apiRef = useRef(null);
  const lastSyncedCodeRef = useRef("");
  const localEditRef = useRef(false);
  const mediaRecorderRef = useRef(null);
  const recordingStreamRef = useRef(null);
  const recordingChunksRef = useRef([]);

  const session = getSession();
  const currentRole = session?.user?.role;
  const [interview, setInterview] = useState(null);
  const [error, setError] = useState("");
  const [meetingReady, setMeetingReady] = useState(false);
  const [joinState, setJoinState] = useState("connecting");
  const [recordingState, setRecordingState] = useState("idle");
  const [recordingMessage, setRecordingMessage] = useState("");
  const [analysisResult, setAnalysisResult] = useState(null);
  const [manualRecommendation, setManualRecommendation] = useState({
    recommendation: "ناجح",
    summary: "",
  });
  const [liveCode, setLiveCode] = useState({
    language: "java",
    content: "",
    stdin_text: "",
    last_run_stdout: "",
    last_run_stderr: "",
    last_run_compile_output: "",
    last_run_status: null,
    last_run_at: null,
    updated_at: null,
    updated_by_name: null,
  });
  const [codeStatus, setCodeStatus] = useState("idle");
  const [runStatus, setRunStatus] = useState("idle");
  const [controls, setControls] = useState({
    audioMuted: false,
    videoMuted: false,
    screenSharing: false,
    chatOpen: false,
  });

  useEffect(() => {
    let mounted = true;

    async function initRoom() {
      try {
        const response = await api.get(`/interviews/rooms/${roomName}/access`, {
          params: { token },
        });

        if (!mounted) return;
        setInterview(response.data.interview);

        const JitsiMeetExternalAPI = await loadJitsiScript();
        if (!mounted || !containerRef.current) return;

        const session = getSession();
        apiRef.current = new JitsiMeetExternalAPI(response.data.jitsiDomain, {
          roomName: response.data.interview.room_name,
          parentNode: containerRef.current,
          width: "100%",
          height: "100%",
          userInfo: {
            displayName: session?.user?.full_name || "Participant",
            email: session?.user?.email || "",
          },
          configOverwrite: {
            prejoinPageEnabled: false,
            prejoinConfig: {
              enabled: false,
            },
            disableModeratorIndicator: false,
          },
          interfaceConfigOverwrite: {
            MOBILE_APP_PROMO: false,
            SHOW_JITSI_WATERMARK: false,
            SHOW_WATERMARK_FOR_GUESTS: false,
            DEFAULT_LOGO_URL: "",
            JITSI_WATERMARK_LINK: "",
            BRAND_WATERMARK_LINK: "",
            TOOLBAR_BUTTONS: [
              "microphone",
              "camera",
              "desktop",
              "chat",
              "tileview",
              "hangup",
              "settings",
              "fullscreen",
            ],
          },
        });

        apiRef.current.addEventListener("videoConferenceJoined", () => {
          setMeetingReady(true);
          setJoinState("joined");
        });

        apiRef.current.addEventListener("videoConferenceLeft", () => {
          setMeetingReady(false);
          setJoinState("connecting");
        });

        apiRef.current.addEventListener("audioMuteStatusChanged", ({ muted }) => {
          setControls((prev) => ({ ...prev, audioMuted: muted }));
        });

        apiRef.current.addEventListener("videoMuteStatusChanged", ({ muted }) => {
          setControls((prev) => ({ ...prev, videoMuted: muted }));
        });

        apiRef.current.addEventListener("screenSharingStatusChanged", ({ on }) => {
          setControls((prev) => ({ ...prev, screenSharing: Boolean(on) }));
        });

        const iframe = apiRef.current.getIFrame();
        if (iframe) {
          iframe.allow =
            "camera; microphone; display-capture; autoplay; clipboard-write; fullscreen; screen-wake-lock";
          iframe.setAttribute("allowfullscreen", "true");
          iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        }

        window.setTimeout(() => {
          if (mounted && !meetingReady) {
            setJoinState("waiting");
          }
        }, 4000);
      } catch (err) {
        setError(err.response?.data?.message || "Failed to open interview room");
      }
    }

    initRoom();

    return () => {
      mounted = false;
      if (apiRef.current) {
        apiRef.current.dispose();
      }
    };
  }, [roomName, token, meetingReady]);

  useEffect(() => {
    let active = true;

    async function loadLiveCode() {
      try {
        const response = await api.get(`/interviews/rooms/${roomName}/code`, {
          params: { token },
        });
        if (!active) return;
        const nextSnapshot = JSON.stringify({
          language: response.data.liveCode.language,
          content: response.data.liveCode.content,
          stdin_text: response.data.liveCode.stdin_text || "",
          last_run_stdout: response.data.liveCode.last_run_stdout || "",
          last_run_stderr: response.data.liveCode.last_run_stderr || "",
          last_run_compile_output: response.data.liveCode.last_run_compile_output || "",
          last_run_status: response.data.liveCode.last_run_status || "",
          last_run_at: response.data.liveCode.last_run_at || "",
        });

        if (!localEditRef.current && nextSnapshot !== lastSyncedCodeRef.current) {
          setLiveCode(response.data.liveCode);
          lastSyncedCodeRef.current = nextSnapshot;
        }
      } catch (_error) {
        if (!active) return;
      }
    }

    loadLiveCode();
    const intervalId = window.setInterval(loadLiveCode, 2000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [roomName, token]);

  useEffect(() => {
    if (!interview) return undefined;

    const currentSnapshot = JSON.stringify({
      language: liveCode.language,
      content: liveCode.content,
      stdin_text: liveCode.stdin_text || "",
      last_run_stdout: liveCode.last_run_stdout || "",
      last_run_stderr: liveCode.last_run_stderr || "",
      last_run_compile_output: liveCode.last_run_compile_output || "",
      last_run_status: liveCode.last_run_status || "",
      last_run_at: liveCode.last_run_at || "",
    });
    if (!localEditRef.current || currentSnapshot === lastSyncedCodeRef.current) {
      return undefined;
    }

    setCodeStatus("saving");
    const timeoutId = window.setTimeout(async () => {
      try {
        await api.put(`/interviews/rooms/${roomName}/code?token=${encodeURIComponent(token || "")}`, {
          language: liveCode.language,
          content: liveCode.content,
          stdinText: liveCode.stdin_text || "",
        });
        lastSyncedCodeRef.current = currentSnapshot;
        localEditRef.current = false;
        setCodeStatus("saved");
      } catch (_error) {
        setCodeStatus("error");
      }
    }, 700);

    return () => window.clearTimeout(timeoutId);
  }, [liveCode.language, liveCode.content, interview, roomName, token]);

  function runCommand(command, update) {
    if (!apiRef.current) return;
    apiRef.current.executeCommand(command);
    if (typeof update === "function") {
      setControls((prev) => update(prev));
    }
  }

  function stopRecordingTracks() {
    const stream = recordingStreamRef.current;
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  }

  async function handleStartRecording() {
    try {
      setRecordingMessage("For best results, choose this tab/window and allow audio when prompted.");
      const displayStream =
        typeof navigator.mediaDevices?.getDisplayMedia === "function"
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
          : await navigator.mediaDevices.getUserMedia({ video: true, audio: true });

      let micTracks = [];
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micTracks = micStream.getAudioTracks();
      } catch (_error) {
        micTracks = [];
      }

      const combinedStream = new MediaStream([
        ...displayStream.getVideoTracks(),
        ...displayStream.getAudioTracks(),
        ...micTracks,
      ]);

      recordingStreamRef.current = combinedStream;
      recordingChunksRef.current = [];

      const mediaRecorder = new MediaRecorder(combinedStream, {
        mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : "video/webm",
      });

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const blob = new Blob(recordingChunksRef.current, { type: mediaRecorder.mimeType || "video/webm" });
        const formData = new FormData();
        formData.append("recording", blob, `interview-recording-${Date.now()}.webm`);

        try {
          setRecordingState("processing");
          const response = await api.post(
            `/interviews/rooms/${roomName}/recording/stop?token=${encodeURIComponent(token || "")}`,
            formData,
            { headers: { "Content-Type": "multipart/form-data" } }
          );

          setAnalysisResult(response.data.analysis);
          setRecordingMessage("Recording uploaded and analyzed successfully.");
          setRecordingState("done");
        } catch (uploadError) {
          setRecordingMessage(uploadError.response?.data?.message || "Failed to upload and analyze recording.");
          setRecordingState("error");
        } finally {
          stopRecordingTracks();
        }
      };

      await api.post(`/interviews/rooms/${roomName}/recording/start?token=${encodeURIComponent(token || "")}`);
      mediaRecorder.start(1000);
      setRecordingState("recording");
      setRecordingMessage("Recording started.");
    } catch (startError) {
      setRecordingMessage(startError.message || "Failed to start recording.");
      setRecordingState("error");
      stopRecordingTracks();
    }
  }

  function handlePauseRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    if (recorder.state === "recording") {
      recorder.pause();
      setRecordingState("paused");
      setRecordingMessage("Recording paused.");
      return;
    }

    if (recorder.state === "paused") {
      recorder.resume();
      setRecordingState("recording");
      setRecordingMessage("Recording resumed.");
    }
  }

  function handleStopRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    recorder.stop();
    setRecordingMessage("Uploading recording and generating AI recommendation...");
  }

  async function handleSubmitManualRecommendation(event) {
    event.preventDefault();

    try {
      const response = await api.post(
        `/interviews/rooms/${roomName}/manual-recommendation?token=${encodeURIComponent(token || "")}`,
        manualRecommendation
      );
      setRecordingMessage("Manual recommendation saved.");
      setAnalysisResult({
        recommendation: response.data.recommendation.recommendation,
        summary: response.data.recommendation.summary || "",
        strengths: "",
        weaknesses: "",
        suggested_track: "",
        verdict: "",
      });
    } catch (submitError) {
      setRecordingMessage(submitError.response?.data?.message || "Failed to save manual recommendation.");
    }
  }

  async function handleRunCode() {
    setRunStatus("running");

    try {
      const response = await api.post(`/interviews/rooms/${roomName}/code/run?token=${encodeURIComponent(token || "")}`, {
        language: liveCode.language,
        content: liveCode.content,
        stdinText: liveCode.stdin_text || "",
      });

      setLiveCode(response.data.liveCode);
      lastSyncedCodeRef.current = JSON.stringify({
        language: response.data.liveCode.language,
        content: response.data.liveCode.content,
        stdin_text: response.data.liveCode.stdin_text || "",
        last_run_stdout: response.data.liveCode.last_run_stdout || "",
        last_run_stderr: response.data.liveCode.last_run_stderr || "",
        last_run_compile_output: response.data.liveCode.last_run_compile_output || "",
        last_run_status: response.data.liveCode.last_run_status || "",
        last_run_at: response.data.liveCode.last_run_at || "",
      });
      localEditRef.current = false;
      setRunStatus("done");
    } catch (_error) {
      setRunStatus("error");
    }
  }

  return (
    <section className="interview-room-page">
      <div className="interview-room-shell">
        <header className="interview-topbar">
          <div>
            <p className="interview-kicker">Live Interview Room</p>
            <h1>
              {interview
                ? `${interview.company_name || "-"} | ${interview.trainer_name} with ${interview.trainee_name}`
                : "Loading room..."}
            </h1>
          </div>
          <Link className="interview-back-link" to="/interviews">
            Back to interviews
          </Link>
        </header>

        {interview ? (
          <div className="interview-meta-strip">
            <span>Scheduled: {new Date(interview.scheduled_at).toLocaleString()}</span>
            <span>Duration: {interview.duration_minutes} minutes</span>
            <span>Notes: {interview.notes || "-"}</span>
          </div>
        ) : null}

        {error ? <p className="error-text">{error}</p> : null}

        {joinState === "waiting" ? (
          <div className="room-status-banner">
            You are still waiting to join the meeting. On `meet.jit.si`, microphone, camera, chat, and screen share
            will not work until the meeting is actually joined or you are admitted by the other side.
          </div>
        ) : null}

        <div className="room-toolbar">
          <button
            type="button"
            className={controls.audioMuted ? "control-btn active" : "control-btn"}
            onClick={() => runCommand("toggleAudio")}
            disabled={!meetingReady}
          >
            {controls.audioMuted ? "Unmute Mic" : "Mute Mic"}
          </button>
          <button
            type="button"
            className={controls.videoMuted ? "control-btn active" : "control-btn"}
            onClick={() => runCommand("toggleVideo")}
            disabled={!meetingReady}
          >
            {controls.videoMuted ? "Open Camera" : "Close Camera"}
          </button>
          <button
            type="button"
            className={controls.screenSharing ? "control-btn active" : "control-btn"}
            onClick={() => runCommand("toggleShareScreen")}
            disabled={!meetingReady}
          >
            {controls.screenSharing ? "Stop Share" : "Share Screen"}
          </button>
          <button
            type="button"
            className={controls.chatOpen ? "control-btn active" : "control-btn"}
            onClick={() =>
              runCommand("toggleChat", (prev) => ({
                ...prev,
                chatOpen: !prev.chatOpen,
              }))
            }
            disabled={!meetingReady}
          >
            {controls.chatOpen ? "Hide Chat" : "Open Chat"}
          </button>
        </div>

        {currentRole === "trainer" ? (
          <section className="recording-panel">
            <div className="recording-actions">
              <button type="button" onClick={handleStartRecording} disabled={recordingState === "recording" || recordingState === "paused" || recordingState === "processing"}>
                Start Recording
              </button>
              <button type="button" onClick={handlePauseRecording} disabled={!["recording", "paused"].includes(recordingState)}>
                {recordingState === "paused" ? "Resume Recording" : "Pause Recording"}
              </button>
              <button type="button" onClick={handleStopRecording} disabled={!["recording", "paused"].includes(recordingState)}>
                Stop Recording
              </button>
              <span className={`code-status-pill ${recordingState === "error" ? "error" : recordingState === "processing" ? "saving" : recordingState === "idle" ? "idle" : "saved"}`}>
                Recording: {recordingState}
              </span>
            </div>
            {recordingMessage ? <p className="code-stage-subtitle">{recordingMessage}</p> : null}

            <form className="manual-recommendation-form" onSubmit={handleSubmitManualRecommendation}>
              <h3>Manual Recommendation If You Do Not Record</h3>
              <select
                value={manualRecommendation.recommendation}
                onChange={(e) =>
                  setManualRecommendation((prev) => ({ ...prev, recommendation: e.target.value }))
                }
              >
                <option value="ناجح">ناجح</option>
                <option value="راسب">راسب</option>
              </select>
              <textarea
                className="text-area"
                value={manualRecommendation.summary}
                onChange={(e) =>
                  setManualRecommendation((prev) => ({ ...prev, summary: e.target.value }))
                }
                placeholder="Trainer notes and recommendation summary"
              />
              <button type="submit" disabled={recordingState === "processing"}>
                Save Manual Recommendation
              </button>
            </form>
          </section>
        ) : null}

        <div className="interview-stage">
          <div className="video-room" ref={containerRef} />
          <div className="jitsi-brand-mask" aria-hidden="true" />
        </div>

        <section className="code-stage">
          <div className="code-stage-head">
            <div>
              <p className="interview-kicker">Live Coding</p>
              <h2>Shared coding pad</h2>
            </div>
            <div className="code-stage-meta">
              <select
                value={liveCode.language}
                onChange={(e) => {
                  localEditRef.current = true;
                  setLiveCode((prev) => ({ ...prev, language: e.target.value }));
                }}
              >
                {codingLanguages.map((language) => (
                  <option key={language.value} value={language.value}>
                    {language.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={handleRunCode} disabled={runStatus === "running"}>
                {runStatus === "running" ? "Running..." : "Run Code"}
              </button>
              <span className={`code-status-pill ${codeStatus}`}>Code: {codeStatus}</span>
            </div>
          </div>

          <p className="code-stage-subtitle">
            The trainee can write code here and the trainer sees updates directly. Last update by{" "}
            {liveCode.updated_by_name || "no one yet"}.
          </p>

          {analysisResult ? (
            <div className="ai-analysis-panel">
              <h3>Interview Recommendation</h3>
              <p>Recommendation: {analysisResult.recommendation}</p>
              <p>Summary: {analysisResult.summary}</p>
              {analysisResult.strengths ? <p>Strengths: {analysisResult.strengths}</p> : null}
              {analysisResult.weaknesses ? <p>Weaknesses: {analysisResult.weaknesses}</p> : null}
              {analysisResult.suggested_track ? <p>Suggested track: {analysisResult.suggested_track}</p> : null}
            </div>
          ) : null}

          <Editor
            value={liveCode.content}
            onValueChange={(nextValue) => {
              localEditRef.current = true;
              setLiveCode((prev) => ({ ...prev, content: nextValue }));
            }}
            highlight={(code) => highlightCode(code, liveCode.language)}
            padding={16}
            textareaId="live-code-editor"
            className="live-code-editor"
            textareaClassName="live-code-editor-textarea"
            preClassName={`live-code-editor-pre language-${liveCode.language}`}
            spellCheck={false}
            placeholder={`Write ${codingLanguages.find((item) => item.value === liveCode.language)?.label || "code"} here`}
          />

          <div className="code-io-grid">
            <label className="auth-field">
              <span>Program Input (stdin)</span>
              <textarea
                className="code-stdin"
                value={liveCode.stdin_text || ""}
                onChange={(e) => {
                  localEditRef.current = true;
                  setLiveCode((prev) => ({ ...prev, stdin_text: e.target.value }));
                }}
                placeholder="Optional input for the program"
              />
            </label>

            <div className="code-output-panel">
              <div className="code-output-head">
                <h3>Execution Result</h3>
                <span className={`code-status-pill ${runStatus === "error" ? "error" : runStatus === "running" ? "saving" : "saved"}`}>
                  Run: {runStatus}
                </span>
              </div>
              <p className="code-output-meta">
                Status: {liveCode.last_run_status || "Not run yet"} | Last run:{" "}
                {liveCode.last_run_at ? new Date(liveCode.last_run_at).toLocaleString() : "-"}
              </p>
              <label className="auth-field">
                <span>Stdout</span>
                <pre className="code-output-box">{liveCode.last_run_stdout || "No output yet."}</pre>
              </label>
              <label className="auth-field">
                <span>Compile Output</span>
                <pre className="code-output-box code-output-error">
                  {liveCode.last_run_compile_output || "No compile errors."}
                </pre>
              </label>
              <label className="auth-field">
                <span>Runtime Error / Stderr</span>
                <pre className="code-output-box code-output-error">
                  {liveCode.last_run_stderr || "No runtime errors."}
                </pre>
              </label>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}

export default InterviewRoomPage;

