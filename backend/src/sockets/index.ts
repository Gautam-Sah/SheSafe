import type http from 'node:http';
import { Server } from 'socket.io';
import { z } from 'zod';
import { corsOrigins } from '../config/env.js';
import { Device } from '../models/Device.js';
import * as emergencyService from '../modules/emergency/emergency.service.js';
import { locationUpdateSchema } from '../modules/emergency/emergency.schema.js';
import { heartbeatSchema, recordPresence } from '../modules/presence/presence.service.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { emergencyRoom, setSocketServer, userRoom } from './io.js';

const joinSchema = z.object({
  emergencyId: z.string().regex(/^[a-f\d]{24}$/i),
});

type Ack = (response: { ok?: boolean; error?: string }) => void;
type HeartbeatAck = (response: {
  ok?: boolean;
  error?: string;
  emergencyActive?: boolean;
  tripActive?: boolean;
}) => void;

export function initSocketServer(httpServer: http.Server): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigins,
      credentials: true,
    },
  });
  setSocketServer(io);

  io.use((socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const header = socket.handshake.headers.authorization;
      const token =
        typeof authToken === 'string' && authToken
          ? authToken
          : header?.startsWith('Bearer ')
            ? header.slice('Bearer '.length)
            : null;
      if (!token) throw new Error('Missing token');
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(userRoom(userId));

    const rawDeviceName = socket.handshake.auth?.deviceName;
    const deviceName =
      typeof rawDeviceName === 'string' && rawDeviceName.trim()
        ? rawDeviceName.trim().slice(0, 120)
        : 'SheSafe Android';

    void Device.findOneAndUpdate(
      { userId, deviceName },
      { $set: { socketConnectionStatus: 'online', lastConnectedAt: new Date() } },
      { upsert: true },
    ).catch(() => undefined);

    socket.on('emergency:join', async (payload: unknown, ack?: Ack) => {
      const parsed = joinSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid emergency id' });
        return;
      }
      const allowed = await emergencyService.canJoinEmergencyRoom(
        userId,
        parsed.data.emergencyId,
      );
      if (!allowed) {
        ack?.({ error: 'You are not authorized for this emergency' });
        return;
      }
      await socket.join(emergencyRoom(parsed.data.emergencyId));
      ack?.({ ok: true });
    });

    socket.on('emergency:leave', async (payload: unknown, ack?: Ack) => {
      const parsed = joinSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid emergency id' });
        return;
      }
      await socket.leave(emergencyRoom(parsed.data.emergencyId));
      ack?.({ ok: true });
    });

    socket.on('emergency:location-update', async (payload: unknown, ack?: Ack) => {
      const parsed = locationUpdateSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid location update' });
        return;
      }
      try {
        await emergencyService.recordLocation(userId, parsed.data);
        ack?.({ ok: true });
      } catch (error) {
        ack?.({ error: error instanceof Error ? error.message : 'Location update failed' });
      }
    });

    socket.on('presence:heartbeat', async (payload: unknown, ack?: HeartbeatAck) => {
      const parsed = heartbeatSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid heartbeat' });
        return;
      }
      try {
        ack?.({ ok: true, ...(await recordPresence(userId, parsed.data)) });
      } catch {
        ack?.({ error: 'Heartbeat failed' });
      }
    });

    socket.on('disconnect', () => {
      const socketsInRoom = io.sockets.adapter.rooms.get(userRoom(userId));
      if (socketsInRoom && socketsInRoom.size > 0) return;
      void Device.updateMany(
        { userId },
        { $set: { socketConnectionStatus: 'offline' } },
      ).catch(() => undefined);
    });
  });

  return io;
}
