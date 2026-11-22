import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { io as ioClient, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { EmergencyContact } from '../src/models/EmergencyContact.js';
import { EmergencySession } from '../src/models/EmergencySession.js';
import { LocationHistory } from '../src/models/LocationHistory.js';
import { User } from '../src/models/User.js';
import { initSocketServer } from '../src/sockets/index.js';

let mongo: MongoMemoryServer;
let httpServer: http.Server;
let port = 0;
const clients: Socket[] = [];

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('shesafe-sockets-test'));
  await Promise.all([User.init(), EmergencyContact.init(), EmergencySession.init()]);

  httpServer = http.createServer(app);
  initSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  port = (httpServer.address() as AddressInfo).port;
}, 120_000);

afterEach(async () => {
  for (const client of clients.splice(0)) {
    client.removeAllListeners();
    client.disconnect();
  }
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    EmergencyContact.deleteMany({}),
    EmergencySession.deleteMany({}),
    LocationHistory.deleteMany({}),
  ]);
});

async function registerUser(
  email: string,
  name: string,
  phone: string,
): Promise<{ token: string; userId: string }> {
  const response = await request(app).post('/api/auth/register').send({
    name,
    email,
    phone,
    password: 'Secure123',
    confirmPassword: 'Secure123',
  });
  expect(response.status).toBe(201);
  return { token: response.body.token as string, userId: response.body.user._id as string };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function connectSocket(token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const client = ioClient(`http://127.0.0.1:${port}`, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    clients.push(client);
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
    client.once('connect', () => {
      clearTimeout(timer);
      setTimeout(() => resolve(client), 50);
    });
    client.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function waitForEvent<T>(client: Socket, event: string, timeout = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeout);
    client.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function emitAck(
  client: Socket,
  event: string,
  payload: unknown,
): Promise<{ ok?: boolean; error?: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: 'ack timeout' }), 5000);
    client.emit(event, payload, (response: { ok?: boolean; error?: string }) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

describe('Phase 3/4 Socket.IO emergency room', () => {
  it('authenticates socket connections', async () => {
    await expect(connectSocket()).rejects.toThrow();
  });

  it('alerts matching guardians, authorizes rooms, and broadcasts location and resolution', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const guardian = await registerUser('guardian@example.com', 'Meera Rao', '+919876500022');
    const stranger = await registerUser('stranger@example.com', 'Unknown', '+919876500099');

    await request(app)
      .post('/api/contacts')
      .set(auth(owner.token))
      .send({ name: 'Meera', phone: '+919876500022' });

    const ownerSocket = await connectSocket(owner.token);
    const guardianSocket = await connectSocket(guardian.token);
    const strangerSocket = await connectSocket(stranger.token);

    const alertPromise = waitForEvent<{
      emergencyId: string;
      ownerName: string;
      lastLatitude: number | null;
    }>(guardianSocket, 'emergency:alert');

    const created = await request(app)
      .post('/api/emergency')
      .set(auth(owner.token))
      .send({ latitude: 12.9716, longitude: 77.5946 });
    expect(created.status).toBe(201);
    const emergencyId = created.body.emergency._id as string;

    const alert = await alertPromise;
    expect(alert.emergencyId).toBe(emergencyId);
    expect(alert.ownerName).toBe('Asha Rao');
    expect(alert.lastLatitude).toBe(12.9716);

    const guardianShared = await request(app)
      .get('/api/emergency/shared')
      .set(auth(guardian.token));
    expect(guardianShared.status).toBe(200);
    expect(guardianShared.body.alerts).toHaveLength(1);
    expect(guardianShared.body.alerts[0].emergencyId).toBe(emergencyId);

    const strangerShared = await request(app)
      .get('/api/emergency/shared')
      .set(auth(stranger.token));
    expect(strangerShared.body.alerts).toHaveLength(0);

    const ownerJoin = await emitAck(ownerSocket, 'emergency:join', { emergencyId });
    expect(ownerJoin.ok).toBe(true);

    const guardianJoin = await emitAck(guardianSocket, 'emergency:join', { emergencyId });
    expect(guardianJoin.ok).toBe(true);

    const strangerJoin = await emitAck(strangerSocket, 'emergency:join', { emergencyId });
    expect(strangerJoin.ok).toBeUndefined();
    expect(strangerJoin.error).toContain('not authorized');

    const locationPromise = waitForEvent<{
      latitude: number;
      longitude: number;
      recordedAt: string;
    }>(guardianSocket, 'emergency:location-updated');

    const socketUpdate = await emitAck(ownerSocket, 'emergency:location-update', {
      emergencySessionId: emergencyId,
      latitude: 12.972,
      longitude: 77.595,
      accuracy: 6,
    });
    expect(socketUpdate.ok).toBe(true);

    const location = await locationPromise;
    expect(location.latitude).toBe(12.972);
    expect(location.longitude).toBe(77.595);
    expect(location.recordedAt).toBeTruthy();

    const resolvedPromise = waitForEvent<{ emergencyId: string; status: string }>(
      guardianSocket,
      'emergency:resolved',
    );
    const resolved = await request(app)
      .patch(`/api/emergency/${emergencyId}/resolve`)
      .set(auth(owner.token));
    expect(resolved.status).toBe(200);

    const resolvedEvent = await resolvedPromise;
    expect(resolvedEvent.emergencyId).toBe(emergencyId);
    expect(resolvedEvent.status).toBe('resolved');

    const sharedAfterResolve = await request(app)
      .get('/api/emergency/shared')
      .set(auth(guardian.token));
    expect(sharedAfterResolve.body.alerts).toHaveLength(0);
  });
});
