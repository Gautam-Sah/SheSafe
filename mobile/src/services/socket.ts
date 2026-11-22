import { io, type Socket } from 'socket.io-client';
import { API_URL, getAuthToken } from './api';

const SOCKET_URL = API_URL.replace(/\/api\/?$/, '');

let socket: Socket | null = null;

export function connectSocket(): Socket | null {
  const token = getAuthToken();
  if (!token) return null;

  if (socket) {
    if (!socket.connected) {
      socket.auth = { token, deviceName: 'SheSafe Android' };
      socket.connect();
    }
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: { token, deviceName: 'SheSafe Android' },
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
}

export function joinEmergencyRoom(emergencyId: string): Promise<boolean> {
  return new Promise((resolve) => {
    const activeSocket = socket;
    if (!activeSocket) {
      resolve(false);
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(false);
    }, 5000);

    activeSocket.emit(
      'emergency:join',
      { emergencyId },
      (response?: { ok?: boolean }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response?.ok === true);
      },
    );
  });
}

export function leaveEmergencyRoom(emergencyId: string): void {
  socket?.emit('emergency:leave', { emergencyId });
}
