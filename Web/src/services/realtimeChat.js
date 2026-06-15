import { io } from "socket.io-client";

let socket = null;
let activeToken = null;

export function getRealtimeChatSocket(token) {
  if (!token) {
    return null;
  }

  if (socket && activeToken === token) {
    return socket;
  }

  if (socket) {
    socket.disconnect();
  }

  const baseUrl =
    import.meta.env.VITE_SOCKET_URL ||
    import.meta.env.VITE_API_ORIGIN ||
    window.location.origin;

  socket = io(baseUrl, {
    transports: ["websocket", "polling"],
    auth: { token },
  });
  activeToken = token;

  return socket;
}

export function closeRealtimeChatSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  activeToken = null;
}
