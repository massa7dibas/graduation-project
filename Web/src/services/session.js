const SESSION_KEY = "internova_session";

export function getSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function updateSessionUser(user) {
  const session = getSession();
  if (!session) return;
  saveSession({ ...session, user: { ...session.user, ...user } });
}
