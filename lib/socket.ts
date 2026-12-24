'use client';

import { io, type Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

export function getAuthenticatedSocket(accessToken?: string | null): Socket {
  const url = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';
  if (!socketInstance) {
    socketInstance = io(url, {
      withCredentials: true,
      autoConnect: true,
      transports: ['websocket', 'polling'],
      ...(accessToken ? { auth: { token: accessToken } } : {}),
    });
  } else if (accessToken) {
    socketInstance.auth = { token: accessToken };
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
  }
  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
