import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { EmergencyContact } from '../src/models/EmergencyContact.js';
import { EmergencySession } from '../src/models/EmergencySession.js';
import { LocationHistory } from '../src/models/LocationHistory.js';
import { User } from '../src/models/User.js';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('shesafe-emergency-test'));
  await Promise.all([User.init(), EmergencyContact.init(), EmergencySession.init()]);
}, 120_000);

afterAll(async () => {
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

async function createSession(token: string, body: Record<string, unknown> = {}) {
  const response = await request(app).post('/api/emergency').set(auth(token)).send(body);
  return response;
}

describe('Phase 3/4 emergency and location API', () => {
  it('requires authentication', async () => {
    const responses = await Promise.all([
      request(app).post('/api/emergency').send({}),
      request(app).get('/api/emergency/active'),
      request(app).get('/api/emergency/64b7f0c2f1a2b3c4d5e6f789'),
      request(app).patch('/api/emergency/64b7f0c2f1a2b3c4d5e6f789/resolve'),
      request(app).post('/api/location/update').send({}),
      request(app).get('/api/emergency/64b7f0c2f1a2b3c4d5e6f789/location-history'),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401]);
  });

  it('creates an active session with the first location and rejects duplicates', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');

    const created = await createSession(owner.token, {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 15,
    });
    expect(created.status).toBe(201);
    expect(created.body.emergency).toMatchObject({
      status: 'active',
      lastLatitude: 12.9716,
      lastLongitude: 77.5946,
    });
    expect(created.body.emergency.resolvedAt).toBeNull();

    const history = await LocationHistory.find({
      emergencySessionId: created.body.emergency._id,
    });
    expect(history).toHaveLength(1);
    expect(history[0]?.accuracy).toBe(15);

    const duplicate = await createSession(owner.token);
    expect(duplicate.status).toBe(409);

    const active = await request(app).get('/api/emergency/active').set(auth(owner.token));
    expect(active.status).toBe(200);
    expect(active.body.emergency._id).toBe(created.body.emergency._id);
  });

  it('allows creating a session before a location is available', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const created = await createSession(owner.token);
    expect(created.status).toBe(201);
    expect(created.body.emergency.lastLatitude).toBeNull();
    expect(created.body.emergency.lastLongitude).toBeNull();
  });

  it('validates emergency coordinates', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const response = await createSession(owner.token, { latitude: 200, longitude: 77 });
    expect(response.status).toBe(400);

    const half = await createSession(owner.token, { latitude: 12.9 });
    expect(half.status).toBe(400);
  });

  it('records live location updates and exposes the history', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const created = await createSession(owner.token);
    const sessionId = created.body.emergency._id as string;

    const update = await request(app)
      .post('/api/location/update')
      .set(auth(owner.token))
      .send({ emergencySessionId: sessionId, latitude: 12.9716, longitude: 77.5946, accuracy: 8 });
    expect(update.status).toBe(201);
    expect(update.body.location).toMatchObject({ latitude: 12.9716, longitude: 77.5946 });

    const second = await request(app)
      .post('/api/location/update')
      .set(auth(owner.token))
      .send({ emergencySessionId: sessionId, latitude: 12.972, longitude: 77.595 });
    expect(second.status).toBe(201);

    const active = await request(app).get('/api/emergency/active').set(auth(owner.token));
    expect(active.body.emergency.lastLatitude).toBe(12.972);

    const history = await request(app)
      .get(`/api/emergency/${sessionId}/location-history`)
      .set(auth(owner.token));
    expect(history.status).toBe(200);
    expect(history.body.locations).toHaveLength(2);
    expect(history.body.locations[0].latitude).toBe(12.9716);
    expect(history.body.locations[1].latitude).toBe(12.972);
  });

  it('rejects location updates after resolution and from other users', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const other = await registerUser('other@example.com', 'Neha Rao', '+919876543211');
    const created = await createSession(owner.token);
    const sessionId = created.body.emergency._id as string;

    const forbidden = await request(app)
      .post('/api/location/update')
      .set(auth(other.token))
      .send({ emergencySessionId: sessionId, latitude: 12.9716, longitude: 77.5946 });
    expect(forbidden.status).toBe(404);

    const resolved = await request(app)
      .patch(`/api/emergency/${sessionId}/resolve`)
      .set(auth(owner.token));
    expect(resolved.status).toBe(200);
    expect(resolved.body.emergency.status).toBe('resolved');
    expect(resolved.body.emergency.resolvedAt).toBeTruthy();

    const late = await request(app)
      .post('/api/location/update')
      .set(auth(owner.token))
      .send({ emergencySessionId: sessionId, latitude: 12.9716, longitude: 77.5946 });
    expect(late.status).toBe(409);

    const secondResolve = await request(app)
      .patch(`/api/emergency/${sessionId}/resolve`)
      .set(auth(owner.token));
    expect(secondResolve.status).toBe(409);

    const active = await request(app).get('/api/emergency/active').set(auth(owner.token));
    expect(active.body.emergency).toBeNull();
  });

  it('authorizes a guardian whose phone matches a trusted contact', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const guardian = await registerUser('guardian@example.com', 'Meera Rao', '+919876500022');
    const stranger = await registerUser('stranger@example.com', 'Unknown', '+919876500099');

    await request(app)
      .post('/api/contacts')
      .set(auth(owner.token))
      .send({ name: 'Meera', phone: '+919876500022' });

    const created = await createSession(owner.token, {
      latitude: 12.9716,
      longitude: 77.5946,
    });
    const sessionId = created.body.emergency._id as string;

    const ownerDetail = await request(app)
      .get(`/api/emergency/${sessionId}`)
      .set(auth(owner.token));
    expect(ownerDetail.status).toBe(200);
    expect(ownerDetail.body.owner.name).toBe('Asha Rao');

    const guardianDetail = await request(app)
      .get(`/api/emergency/${sessionId}`)
      .set(auth(guardian.token));
    expect(guardianDetail.status).toBe(200);
    expect(guardianDetail.body.emergency._id).toBe(sessionId);

    const guardianHistory = await request(app)
      .get(`/api/emergency/${sessionId}/location-history`)
      .set(auth(guardian.token));
    expect(guardianHistory.status).toBe(200);
    expect(guardianHistory.body.locations).toHaveLength(1);

    const strangerDetail = await request(app)
      .get(`/api/emergency/${sessionId}`)
      .set(auth(stranger.token));
    expect(strangerDetail.status).toBe(404);

    const strangerHistory = await request(app)
      .get(`/api/emergency/${sessionId}/location-history`)
      .set(auth(stranger.token));
    expect(strangerHistory.status).toBe(404);
  });
});

describe('Phase 5 nearby facilities API', () => {
  it('protects nearby and map routes', async () => {
    const responses = await Promise.all([
      request(app).get('/api/police/nearby?latitude=12.97&longitude=77.59'),
      request(app).get('/api/hospitals/nearby?latitude=12.97&longitude=77.59'),
      request(app).get('/api/map/static?latitude=12.97&longitude=77.59'),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401]);
  });

  it('validates nearby query coordinates and radius', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const invalid = await request(app)
      .get('/api/police/nearby?latitude=200&longitude=77.59&radius=10')
      .set(auth(owner.token));
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe('Invalid query parameters');

    const valid = await request(app)
      .get('/api/hospitals/nearby?latitude=12.97&longitude=77.59')
      .set(auth(owner.token));
    // With a key configured this calls Google; without one it returns 503.
    expect([200, 502, 503]).toContain(valid.status);
  });

  it('validates static map points', async () => {
    const owner = await registerUser('owner@example.com', 'Asha Rao', '+919876543210');
    const response = await request(app)
      .get('/api/map/static?latitude=12.97&longitude=77.59&points=bad')
      .set(auth(owner.token));
    expect(response.status).toBe(400);
  });
});
