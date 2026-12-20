import { describe, expect, it } from 'vitest';
import { createOutbox, type ErrorKind, type PendingEnd } from '../src/lib/outbox';
import { createMemoryStore } from '../src/storage/memoryStore';
import { MAX_POINTS, type StoredPoint } from '../src/storage/types';

const recordedAt = '2026-12-20T12:00:00.000Z';
const end: PendingEnd = { kind: 'emergency', id: 's1', endedAt: recordedAt };
const point = (id: string): StoredPoint => ({
  id,
  sessionId: 's1',
  userId: 'u1',
  latitude: 1,
  longitude: 1,
  accuracy: null,
  recordedAt,
});

function setup() {
  const store = createMemoryStore();
  const log: string[] = [];
  const fail: { points?: ErrorKind; end?: ErrorKind } = {};
  const session = { userId: 'u1' };
  const outbox = createOutbox(store, {
    uploadPoints: async (id, points) => {
      if (fail.points) throw fail.points;
      log.push(`${id}:${points.length}`);
    },
    end: async (item) => {
      if (fail.end) throw fail.end;
      log.push(`end:${item.id}`);
    },
    errorKind: (error) => error as ErrorKind,
    currentUserId: () => session.userId,
  });
  return { store, log, fail, session, outbox };
}

describe('outbox', () => {
  it('sends the end first, then points in batches of 100', async () => {
    const { outbox, log } = setup();
    for (let index = 0; index < 150; index += 1) await outbox.addPoint(point(`p${index}`));
    await outbox.queueEnd('u1', end);
    await outbox.flush();
    expect(log).toEqual(['end:s1', 's1:100', 's1:50']);
    expect(await outbox.pending('u1')).toEqual({ points: 0, ends: [] });
  });

  it('keeps everything without a network', async () => {
    const { outbox, log, fail } = setup();
    await outbox.addPoint(point('a'));
    await outbox.queueEnd('u1', end);
    fail.end = 'network';
    await outbox.flush();
    expect(log).toEqual([]);
    expect(await outbox.pending('u1')).toEqual({ points: 1, ends: [end] });
  });

  it('still reports the end when the server cannot store points', async () => {
    const { outbox, log, fail } = setup();
    await outbox.addPoint(point('a'));
    await outbox.queueEnd('u1', end);
    fail.points = 'retry';
    await outbox.flush();
    expect(log).toEqual(['end:s1']);
    expect(await outbox.pending('u1')).toEqual({ points: 1, ends: [] });
    fail.points = undefined;
    await outbox.flush();
    expect(log).toEqual(['end:s1', 's1:1']);
  });

  it('treats an already ended session as done and drops its points', async () => {
    const { outbox, fail } = setup();
    await outbox.addPoint(point('a'));
    await outbox.queueEnd('u1', end);
    fail.points = 'gone';
    fail.end = 'gone';
    await outbox.flush();
    expect(await outbox.pending('u1')).toEqual({ points: 0, ends: [] });
  });

  it("never sends one account's points under another", async () => {
    const { outbox, log, session } = setup();
    await outbox.addPoint(point('a'));
    session.userId = 'u2';
    await outbox.flush();
    expect(log).toEqual([]);
    expect((await outbox.pending('u1')).points).toBe(1);
  });

  it('can send the end alone, and keeps it through logout', async () => {
    const { outbox, log, store } = setup();
    await outbox.addPoint(point('a'));
    await outbox.queueEnd('u1', end);
    await store.clearUser('u1');
    expect(await outbox.pending('u1')).toEqual({ points: 0, ends: [end] });
    await outbox.addPoint(point('b'));
    await outbox.flushEnds();
    expect(log).toEqual(['end:s1']);
    expect(await outbox.pending('u1')).toEqual({ points: 1, ends: [] });
  });

  it('keeps only the newest points', async () => {
    const { outbox, store } = setup();
    for (let index = 0; index <= MAX_POINTS; index += 1) await outbox.addPoint(point(`p${index}`));
    expect(await store.countPoints('u1')).toBe(MAX_POINTS);
    expect((await store.listPoints('u1', 1, []))[0]?.id).toBe('p1');
  });
});
