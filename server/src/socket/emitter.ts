import type { Server } from 'socket.io';

let ioInstance: Server | null = null;

export function setSocketServer(io: Server): void {
  ioInstance = io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function emitEventUpdate(eventId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`event:${eventId}`).emit(event, payload);
}

export function emitUserUpdate(userId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

export function emitOrganizerOpsUpdate(eventId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`event:${eventId}:ops`).emit(event, payload);
}
