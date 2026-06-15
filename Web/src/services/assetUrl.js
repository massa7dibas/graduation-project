export function resolveAssetUrl(filePath) {
  const normalized = String(filePath || "").trim();
  if (!normalized) {
    return "";
  }

  if (/^https?:\/\//i.test(normalized)) {
    return normalized;
  }

  const apiBase = import.meta.env.VITE_API_URL || "/api";
  const origin = window.location.origin;

  if (apiBase.startsWith("http://") || apiBase.startsWith("https://")) {
    const baseUrl = new URL(apiBase);
    return new URL(normalized, `${baseUrl.origin}/`).toString();
  }

  return new URL(normalized, origin).toString();
}
