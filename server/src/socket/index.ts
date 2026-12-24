import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import cookie from 'cookie-parser';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { createPubSubClient } from '../config/redis.js';
import { Event } from '../models/index.js';
import { verifyAccessToken, type AccessTokenPayload } from '../utils/crypto.js';
import { setSocketServer } from './emitter.js';

function parseCookieHeader(rawCookie: string | undefined): Record<string, string> {
  if (!rawCookie) return {};
  const out: Record<string, string> = {};
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function initSocketServer(httpServer: HttpServer, attachRedisAdapter = true): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  if (attachRedisAdapter) {
    const pubClient = createPubSubClient();
    const subClient = createPubSubClient();
    io.adapter(createAdapter(pubClient, subClient));
  }

  // Per Batch 3 Q2: Require login before connecting to Socket.IO
  io.use((socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token as string | undefined;
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = authToken || cookies.gather_access;
      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      const user = verifyAccessToken(token);
      (socket.data as { user: AccessTokenPayload }).user = user;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const user = (socket.data as { user: AccessTokenPayload }).user;
    void socket.join(`user:${user.sub}`);

    socket.on('join:event', (eventId: string) => {
      if (typeof eventId === 'string' && eventId.length > 0) {
        void socket.join(`event:${eventId}`);
      }
    });

    socket.on('leave:event', (eventId: string) => {
      if (typeof eventId === 'string' && eventId.length > 0) {
        void socket.leave(`event:${eventId}`);
      }
    });

    socket.on('join:organizer-ops', async (eventId: string) => {
      if (typeof eventId !== 'string') return;
      const evt = await Event.findById(eventId).select('organizerId').lean();
      if (evt && (user.role === 'admin' || evt.organizerId.toString() === user.sub)) {
        void socket.join(`event:${eventId}:ops`);
      }
    });
  });

  void cookie;
  setSocketServer(io);
  return io;
}
