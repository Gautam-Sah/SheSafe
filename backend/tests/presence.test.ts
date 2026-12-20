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
import { TowerTile } from '../src/models/TowerTile.js';
import { TripSession } from '../src/models/TripSession.js';
import { User } from '../src/models/User.js';
import { ZoneReport } from '../src/models/ZoneReport.js';
import { sweepPresence } from '../src/modules/presence/presence.service.js';
import { cellIndex } from '../src/modules/zones/grid.js';
import { CoverageBuilder, parseTowerRow, saveCoverage, usableRange } from '../src/modules/zones/towers.js';
import { initSocketServer } from '../src/sockets/index.js';
import { signAccessToken } from '../src/utils/jwt.js';

const HOUR = 3_600_000;
const HERE = { latitude: 12.9716, longitude: 77.5946 };
let mongo: MongoMemoryServer;
let server: http.Server;
let url = '';
const clients: Socket[] = [];

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('shesafe-presence-test'));
  await Promise.all([LocationHistory.init(), TripSession.init(), ZoneReport.init()]);
  server = http.createServer(app);
  initSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 120_000);

afterEach(() => {
  for (const client of clients.splice(0)) client.disconnect();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all(
    [User, EmergencyContact, EmergencySession, LocationHistory, TripSession, ZoneReport, TowerTile].map(
      (model) => (model as mongoose.Model<unknown>).deleteMany({}),
    ),
  );
});

let counter = 0;
async function makeUser(name: string) {
  counter += 1;
  const user = await User.create({
    name,
    email: `user${counter}@example.com`,
    phone: `+9198765${String(counter).padStart(5, '0')}`,
    passwordHash: 'x',
  });
  const token = signAccessToken(user.id);
  const call = (method: 'get' | 'post' | 'patch', path: string, body?: object) => {
    const req = request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  return { id: user.id as string, phone: user.phone, token, call };
}

async function makePair() {
  const owner = await makeUser('Asha Rao');
  const guardian = await makeUser('Meera Rao');
  await EmergencyContact.create({ userId: owner.id, name: 'Meera', phone: guardian.phone, priority: 1 });
  return { owner, guardian };
}

async function connect(token: string): Promise<Socket> {
  const client = ioClient(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  clients.push(client);
  await new Promise<void>((resolve, reject) => {
    client.once('connect', () => resolve());
    client.once('connect_error', reject);
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  return client;
}

const next = <T>(client: Socket, event: string) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ${event}`)), 3000);
    client.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

const beat = (client: Socket, payload: object) =>
  client.timeout(3000).emitWithAck('presence:heartbeat', payload) as Promise<Record<string, unknown>>;

async function startSos(owner: Awaited<ReturnType<typeof makeUser>>) {
  const response = await owner.call('post', '/emergency', HERE);
  expect(response.status).toBe(201);
  return response.body.emergency._id as string;
}

describe('SOS presence', () => {
  it('reports server uptime from health', async () => {
    const response = await request(app).get('/api/health');
    expect(response.body.uptimeSeconds).toBeTypeOf('number');
  });

  it('announces silence once, then recovery while standing still', async () => {
    const { owner, guardian } = await makePair();
    const outsider = await makeUser('Other Person');
    const id = await startSos(owner);
    const [ownerSocket, guardianSocket, outsiderSocket] = await Promise.all([
      connect(owner.token),
      connect(guardian.token),
      connect(outsider.token),
    ]);
    let leaked = 0;
    outsiderSocket.onAny(() => (leaked += 1));
    let notices = 0;
    guardianSocket.on('emergency:presence', () => (notices += 1));

    await EmergencySession.updateOne({ _id: id }, { lastSeenAt: new Date(Date.now() - 46_000) });
    const lost = next<{ connection: string; lastLatitude: number }>(guardianSocket, 'emergency:presence');
    await sweepPresence();
    expect(await lost).toMatchObject({ connection: 'lost', lastLatitude: HERE.latitude });
    await sweepPresence();
    const shared = await guardian.call('get', '/emergency/shared');
    expect(shared.body.alerts[0]).toMatchObject({ connection: 'lost' });
    expect(notices).toBe(1);

    const back = next<{ connection: string }>(guardianSocket, 'emergency:presence');
    expect(await beat(ownerSocket, { emergencyId: id })).toMatchObject({ ok: true, emergencyActive: true });
    expect((await back).connection).toBe('live');
    expect(await LocationHistory.countDocuments()).toBe(1);
    expect(leaked).toBe(0);
  });

  it('ignores older and future heartbeat locations but still counts contact', async () => {
    const { owner } = await makePair();
    const id = await startSos(owner);
    const socket = await connect(owner.token);
    for (const offset of [-HOUR, HOUR]) {
      const fix = { latitude: 1, longitude: 1, recordedAt: new Date(Date.now() + offset).toISOString() };
      expect(await beat(socket, { emergencyId: id, fix })).toMatchObject({ ok: true });
    }
    expect((await EmergencySession.findById(id))?.lastLatitude).toBe(HERE.latitude);
  });

  it("rejects heartbeats for someone else's session", async () => {
    const { owner, guardian } = await makePair();
    const id = await startSos(owner);
    const socket = await connect(guardian.token);
    expect(await beat(socket, { emergencyId: id })).toMatchObject({ emergencyActive: false });
  });
});

describe('offline points', () => {
  it('stores valid points once, skips bad ones and never moves backwards', async () => {
    const { owner } = await makePair();
    const id = await startSos(owner);
    await EmergencySession.updateOne(
      { _id: id },
      { startedAt: new Date(Date.now() - HOUR), lastLocationAt: new Date(Date.now() - HOUR) },
    );
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const points = [
      { id: 'a', latitude: 13, longitude: 77, accuracy: 5, recordedAt: at(-60_000) },
      { id: 'b', latitude: 12, longitude: 76, recordedAt: at(-120_000) },
      { id: 'early', latitude: 1, longitude: 1, recordedAt: at(-2 * HOUR) },
      { id: 'future', latitude: 1, longitude: 1, recordedAt: at(HOUR) },
      { id: 'bad', latitude: 500, longitude: 1, recordedAt: at(-60_000) },
    ];
    const first = await owner.call('post', '/location/batch', { emergencySessionId: id, points });
    expect(first.body).toEqual({ accepted: 2, duplicates: 0, rejected: 3 });
    const again = await owner.call('post', '/location/batch', { emergencySessionId: id, points });
    expect(again.body).toEqual({ accepted: 0, duplicates: 2, rejected: 3 });
    expect((await EmergencySession.findById(id))?.lastLatitude).toBe(13);

    const late = [{ id: 'c', latitude: 11, longitude: 75, recordedAt: at(-300_000) }];
    await owner.call('post', '/location/batch', { emergencySessionId: id, points: late });
    expect((await EmergencySession.findById(id))?.lastLatitude).toBe(13);
    expect(await LocationHistory.countDocuments()).toBe(4);
  });

  it('accepts earlier points after the SOS ended, but none from later', async () => {
    const { owner } = await makePair();
    const id = await startSos(owner);
    await EmergencySession.updateOne({ _id: id }, { startedAt: new Date(Date.now() - HOUR) });
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    await owner.call('patch', `/emergency/${id}/resolve`, { resolvedAt: at(-600_000) });
    const response = await owner.call('post', '/location/batch', {
      emergencySessionId: id,
      points: [
        { id: 'before', latitude: 13, longitude: 77, recordedAt: at(-700_000) },
        { id: 'after', latitude: 14, longitude: 78, recordedAt: at(-60_000) },
      ],
    });
    expect(response.body).toEqual({ accepted: 1, duplicates: 0, rejected: 1 });
    expect((await EmergencySession.findById(id))?.status).toBe('resolved');
  });

  it('keeps the offline end time inside the session and tells contacts', async () => {
    const { owner, guardian } = await makePair();
    const id = await startSos(owner);
    await EmergencySession.updateOne({ _id: id }, { startedAt: new Date(Date.now() - HOUR) });
    const socket = await connect(guardian.token);
    const resolved = next<{ emergencyId: string }>(socket, 'emergency:resolved');
    const endedAt = new Date(Date.now() - 600_000).toISOString();
    const response = await owner.call('patch', `/emergency/${id}/resolve`, { resolvedAt: endedAt });
    expect(response.body.emergency.resolvedAt).toBe(endedAt);
    expect((await resolved).emergencyId).toBe(id);

    const second = await startSos(owner);
    const early = await owner.call('patch', `/emergency/${second}/resolve`, {
      resolvedAt: new Date(0).toISOString(),
    });
    expect(early.body.emergency.resolvedAt).toBe(early.body.emergency.startedAt);
  });
});

describe('trips', () => {
  it('is visible to contacts only, and gone once ended', async () => {
    const { owner, guardian } = await makePair();
    const outsider = await makeUser('Other Person');
    const viewers = await owner.call('get', '/trips/viewers');
    expect(viewers.body.viewers).toEqual([{ name: 'Meera', phone: guardian.phone, hasAccount: true }]);

    const socket = await connect(guardian.token);
    const started = await owner.call('post', '/trips', HERE);
    expect(started.status).toBe(201);
    const id = started.body.trip.tripId as string;
    expect((await owner.call('post', '/trips', HERE)).status).toBe(409);
    expect((await guardian.call('get', '/trips/shared')).body.trips).toHaveLength(1);
    expect((await guardian.call('get', `/trips/${id}`)).status).toBe(200);
    expect((await outsider.call('get', `/trips/${id}`)).status).toBe(404);
    expect((await outsider.call('post', `/trips/${id}/end`)).status).toBe(200);
    expect(await TripSession.countDocuments()).toBe(1);

    const ended = next(socket, 'trip:ended');
    expect((await owner.call('post', `/trips/${id}/end`)).status).toBe(200);
    expect(await ended).toMatchObject({ tripId: id, reason: 'ended' });
    expect((await owner.call('post', `/trips/${id}/end`)).status).toBe(200);
    expect((await guardian.call('get', `/trips/${id}`)).status).toBe(404);
  });

  it('is hidden during an SOS and returns afterwards', async () => {
    const { owner, guardian } = await makePair();
    await owner.call('post', '/trips', HERE);
    const sos = await startSos(owner);
    expect((await guardian.call('get', '/trips/shared')).body.trips).toHaveLength(0);
    await owner.call('patch', `/emergency/${sos}/resolve`);
    expect((await guardian.call('get', '/trips/shared')).body.trips).toHaveLength(1);
  });

  it('ends at the limit when connected, but keeps a silent location for 24 hours', async () => {
    const { owner, guardian } = await makePair();
    const id = (await owner.call('post', '/trips', HERE)).body.trip.tripId as string;
    const set = (expiresAgo: number, seenAgo: number) =>
      TripSession.updateOne(
        { _id: id },
        { expiresAt: new Date(Date.now() - expiresAgo), lastSeenAt: new Date(Date.now() - seenAgo) },
      );

    await set(HOUR, 5 * HOUR);
    await sweepPresence();
    const silent = await guardian.call('get', `/trips/${id}`);
    expect(silent.body.trip).toMatchObject({ connection: 'lost', lastLatitude: HERE.latitude });

    await set(13 * HOUR, 25 * HOUR);
    expect((await guardian.call('get', `/trips/${id}`)).status).toBe(404);
    await sweepPresence();
    expect(await TripSession.countDocuments()).toBe(0);

    const second = (await owner.call('post', '/trips', HERE)).body.trip.tripId as string;
    await TripSession.updateOne({ _id: second }, { expiresAt: new Date(Date.now() - 100) });
    await sweepPresence();
    expect(await TripSession.countDocuments()).toBe(0);
  });

  it('ends for contacts when the owner returns after the limit', async () => {
    const { owner, guardian } = await makePair();
    const id = (await owner.call('post', '/trips', HERE)).body.trip.tripId as string;
    const past = (ago: number) => new Date(Date.now() - ago);
    await TripSession.updateOne({ _id: id }, { expiresAt: past(HOUR), lastSeenAt: past(5 * HOUR) });
    expect((await guardian.call('get', `/trips/${id}`)).status).toBe(200);
    expect((await owner.call('get', '/trips/active')).body.trip).toBeNull();
    expect((await guardian.call('get', `/trips/${id}`)).status).toBe(404);
  });

  it('can be extended only near the end, and stops a phone that returns too late', async () => {
    const { owner } = await makePair();
    const id = (await owner.call('post', '/trips', HERE)).body.trip.tripId as string;
    expect((await owner.call('post', `/trips/${id}/extend`)).status).toBe(409);
    const expiresAt = new Date(Date.now() + 20 * 60_000);
    await TripSession.updateOne({ _id: id }, { expiresAt });
    const extended = await owner.call('post', `/trips/${id}/extend`);
    expect(new Date(extended.body.trip.expiresAt).getTime()).toBe(expiresAt.getTime() + 12 * HOUR);

    await TripSession.updateOne({ _id: id }, { expiresAt: new Date(0) });
    const socket = await connect(owner.token);
    expect(await beat(socket, { tripId: id })).toMatchObject({ ok: true, tripActive: false });
  });
});

describe('dead zones', () => {
  const day = (ago = 0) => new Date(Date.now() - ago * 24 * HOUR).toISOString().slice(0, 10);
  const y = cellIndex(HERE.latitude);
  const x = cellIndex(HERE.longitude);
  const query = `/zones?latitude=${HERE.latitude}&longitude=${HERE.longitude}`;

  it('confirms a square only after three different recent reporters', async () => {
    const users = await Promise.all(['Ann', 'Bea', 'Cat'].map(makeUser));
    const report = (user: (typeof users)[number], online = false, when = day()) =>
      user.call('post', '/zones/reports', { reports: [{ y, x, day: when, online }] });
    await report(users[0]!);
    await report(users[0]!, false, day(1));
    await report(users[1]!);
    await report(users[2]!, false, day(40));
    expect((await users[0]!.call('get', query)).body.confirmed).toEqual([]);
    await report(users[2]!);
    expect((await users[0]!.call('get', query)).body.confirmed).toEqual([[y, x]]);

    for (const name of ['Dee', 'Eve', 'Fay']) await report(await makeUser(name), true);
    expect((await users[0]!.call('get', query)).body.confirmed).toEqual([]);

    const stored = JSON.stringify(await ZoneReport.find().lean());
    for (const user of users) expect(stored).not.toContain(user.id);
  });

  it('marks gaps between towers as possible, but not areas without data', async () => {
    expect(parseTowerRow('radio,mcc,net,area,cell,unit,lon,lat,range,samples')).toBeNull();
    expect(parseTowerRow('LTE,404,45,1,2,0,77.5946,12.9716,0,5')).toEqual({
      mcc: 404,
      latitude: 12.9716,
      longitude: 77.5946,
      range: 0,
    });
    expect([usableRange(0), usableRange(50), usableRange(99_999)]).toEqual([1000, 500, 10_000]);

    const user = await makeUser('Ann');
    expect((await user.call('get', query)).body).toEqual({ confirmed: [], possible: [], attribution: null });
    const builder = new CoverageBuilder();
    builder.addTower(HERE.latitude, HERE.longitude, 1000);
    await saveCoverage(builder);
    const { possible, attribution } = (await user.call('get', query)).body;
    const has = (cy: number, cx: number) =>
      possible.some((square: number[]) => square[0] === cy && square[1] === cx);
    expect(attribution).toContain('OpenCelliD');
    expect(has(y, x)).toBe(false);
    expect(has(y + 10, x)).toBe(true);

    for (const name of ['Dee', 'Eve', 'Fay']) {
      const person = await makeUser(name);
      await person.call('post', '/zones/reports', { reports: [{ y: y + 10, x, day: day(), online: true }] });
    }
    const after = (await user.call('get', query)).body.possible as number[][];
    expect(after.some((square) => square[0] === y + 10 && square[1] === x)).toBe(false);

    const far = await user.call('get', '/zones?latitude=14.5&longitude=77.5946');
    expect(far.body.possible).toEqual([]);
    await expect(saveCoverage(new CoverageBuilder())).rejects.toThrow('kept');
    expect(await TowerTile.countDocuments()).toBeGreaterThan(0);
  });
});
