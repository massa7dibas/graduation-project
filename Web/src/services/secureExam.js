export function requestSecureFullscreen() {
  const target = document.documentElement;
  if (!target?.requestFullscreen || document.fullscreenElement) return Promise.resolve();

  return target.requestFullscreen().catch(() => {});
}

export function exitSecureFullscreen() {
  if (!document.fullscreenElement || !document.exitFullscreen) return Promise.resolve();
  return document.exitFullscreen().catch(() => {});
}
