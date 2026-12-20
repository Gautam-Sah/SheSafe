import type { Server } from 'socket.io';

let io: Server | null = null;

export function setSocketServer(server: Server): void {
  io = server;
}

export function getSocketServer(): Server | null {
  return io;
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function emergencyRoom(emergencyId: string): string {
  return `emergency:${emergencyId}`;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  io?.to(userRoom(userId)).emit(event, payload);
}

export function emitToUsers(userIds: string[], event: string, payload: unknown): void {
  if (userIds.length === 0) return;
  io?.to(userIds.map(userRoom)).emit(event, payload);
}

export function emitToEmergency(emergencyId: string, event: string, payload: unknown): void {
  io?.to(emergencyRoom(emergencyId)).emit(event, payload);
}
