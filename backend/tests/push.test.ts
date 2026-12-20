import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { EmergencyContact } from '../src/models/EmergencyContact.js';
import { PushToken } from '../src/models/PushToken.js';
import { User } from '../src/models/User.js';
import { signAccessToken } from '../src/utils/jwt.js';

let mongo: MongoMemoryServer;
const expo = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const answer = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ data }), { status });
const sent = () => expo.mock.calls.flatMap(([, init]) => JSON.parse(init.body as string));

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('shesafe-push-test'));
  await PushToken.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await mongoose.connection.db!.dropCollection('users').catch(() => undefined);
  await Promise.all([EmergencyContact.deleteMany({}), PushToken.deleteMany({})]);
  expo.mockReset();
  expo.mockImplementation(async (_url, init) =>
    answer(JSON.parse(init.body as string).map(() => ({ status: 'ok' }))),
  );
  vi.stubGlobal('fetch', expo);
});

afterEach(() => vi.unstubAllGlobals());

let counter = 0;
async function makeUser(name: string) {
  counter += 1;
  const user = await User.create({
    name,
    email: `push${counter}@example.com`,
    phone: `+9198700${String(counter).padStart(5, '0')}`,
    passwordHash: 'x',
  });
  const auth = `Bearer ${signAccessToken(user.id)}`;
  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object) =>
    request(app)[method](`/api${path}`).set('Authorization', auth).send(body);
  return { id: user.id as string, phone: user.phone, call };
}

async function makePair() {
  const owner = await makeUser('Asha Rao');
  const guardian = await makeUser('Meera Rao');
  await EmergencyContact.create({ userId: owner.id, name: 'Meera', phone: guardian.phone, priority: 1 });
  return { owner, guardian };
}

const TOKEN = 'ExponentPushToken[meera-phone]';

describe('push notifications', () => {
  it('alerts contacts when an SOS starts and ends, without sending the location', async () => {
    const { owner, guardian } = await makePair();
    const stranger = await makeUser('Stranger');
    expect((await guardian.call('post', '/push/token', { token: TOKEN })).status).toBe(204);
    await stranger.call('post', '/push/token', { token: 'ExponentPushToken[stranger]' });

    const started = await owner.call('post', '/emergency', { latitude: 12.9716, longitude: 77.5946 });
    expect(started.status).toBe(201);
    const emergencyId = started.body.emergency._id;
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      to: TOKEN,
      title: 'Asha Rao needs help',
      priority: 'high',
      channelId: 'sos',
      data: { emergencyId },
    });
    expect(JSON.stringify(sent())).not.toContain('12.97');

    await owner.call('patch', `/emergency/${emergencyId}/resolve`);
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].title).toBe("Asha Rao's SOS has ended");
  });

  it('starts the SOS at once when Expo does not answer', async () => {
    const { owner, guardian } = await makePair();
    await guardian.call('post', '/push/token', { token: TOKEN });
    expo.mockImplementation(() => new Promise(() => undefined));
    expect((await owner.call('post', '/emergency', {})).status).toBe(201);
  });

  it('tries again when Expo is busy', async () => {
    const { owner, guardian } = await makePair();
    await guardian.call('post', '/push/token', { token: TOKEN });
    expo.mockResolvedValueOnce(answer(null, 503));
    await owner.call('post', '/emergency', {});
    await vi.waitFor(() => expect(expo).toHaveBeenCalledTimes(2), { timeout: 4_000 });
  });

  it('forgets a phone that removed the app', async () => {
    const { owner, guardian } = await makePair();
    await guardian.call('post', '/push/token', { token: TOKEN });
    expo.mockResolvedValueOnce(
      answer([{ status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }]),
    );
    await owner.call('post', '/emergency', {});
    await vi.waitFor(async () => expect(await PushToken.countDocuments()).toBe(0));
  });

  it('ties a phone to one account and stops after logout', async () => {
    const first = await makeUser('First');
    const second = await makeUser('Second');
    await first.call('post', '/push/token', { token: TOKEN });
    await second.call('post', '/push/token', { token: TOKEN });
    const rows = await PushToken.find().lean();
    expect(rows.map((row) => row.userId.toString())).toEqual([second.id]);

    expect((await request(app).delete('/api/push/token').send({ token: TOKEN })).status).toBe(204);
    expect(await PushToken.countDocuments()).toBe(0);
    expect((await request(app).post('/api/push/token').send({ token: TOKEN })).status).toBe(401);
    expect((await first.call('post', '/push/token', { token: 'https://x.test' })).status).toBe(400);
  });
});

describe('background heartbeat', () => {
  it('keeps an SOS up to date over HTTP and says when it is over', async () => {
    const { owner } = await makePair();
    const id = (await owner.call('post', '/emergency', {})).body.emergency._id;
    const fix = { latitude: 13, longitude: 77, accuracy: 5, recordedAt: new Date().toISOString() };
    expect((await owner.call('post', '/presence', { emergencyId: id, fix })).body).toEqual({
      emergencyActive: true,
    });
    expect((await owner.call('get', '/emergency/active')).body.emergency.lastLatitude).toBe(13);
    await owner.call('patch', `/emergency/${id}/resolve`);
    expect((await owner.call('post', '/presence', { emergencyId: id })).body).toEqual({
      emergencyActive: false,
    });
    expect((await request(app).post('/api/presence').send({ emergencyId: id })).status).toBe(401);
  });
});

describe('request limits', () => {
  it('does not let a busy network or account block an SOS', async () => {
    const busy = await makeUser('Busy');
    const { owner } = await makePair();
    // Everyone here shares one address. Use up the signed-out allowance, then one account's.
    const batch = async (count: number, send: () => PromiseLike<{ status: number }>) => {
      let last = 0;
      for (let done = 0; done < count; done += 50) {
        const results = await Promise.all(Array.from({ length: 50 }, () => send()));
        last = results.at(-1)!.status;
      }
      return last;
    };
    expect(await batch(350, () => request(app).get('/api/users/me'))).toBe(429);
    expect((await owner.call('get', '/contacts')).status).toBe(200);
    expect(await batch(650, () => busy.call('get', '/users/me'))).toBe(429);
    expect((await busy.call('post', '/emergency', {})).status).toBe(201);
    expect((await owner.call('post', '/emergency', {})).status).toBe(201);
  }, 60_000);
});
