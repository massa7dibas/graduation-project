let jitsiScriptPromise;

export function loadJitsiScript() {
  if (window.JitsiMeetExternalAPI) {
    return Promise.resolve(window.JitsiMeetExternalAPI);
  }

  if (!jitsiScriptPromise) {
    jitsiScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://meet.jit.si/external_api.js";
      script.async = true;
      script.onload = () => resolve(window.JitsiMeetExternalAPI);
      script.onerror = () => reject(new Error("Failed to load Jitsi API"));
      document.body.appendChild(script);
    });
  }

  return jitsiScriptPromise;
}
