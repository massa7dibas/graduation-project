let loadPromise = null;

export function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }

  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    const scriptId = "google-gsi-client";
    let script = document.getElementById(scriptId);

    const onLoad = () => resolve(window.google);
    const onError = () => reject(new Error("Failed to load Google Identity script"));

    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = onLoad;
      script.onerror = onError;
      document.head.appendChild(script);
      return;
    }

    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
  });

  return loadPromise;
}

export function renderGoogleButton({
  element,
  clientId,
  onCredential,
  text = "signin_with",
}) {
  if (!element || !window.google?.accounts?.id || !clientId) return;

  window.google.accounts.id.initialize({
    client_id: clientId,
    callback: ({ credential }) => {
      if (credential) onCredential(credential);
    },
  });

  element.innerHTML = "";
  window.google.accounts.id.renderButton(element, {
    theme: "outline",
    size: "large",
    text,
    shape: "rectangular",
    width: 300,
    logo_alignment: "left",
  });
}
