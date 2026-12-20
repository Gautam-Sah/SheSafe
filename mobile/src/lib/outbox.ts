import type { LocalStore, StoredPoint } from '../storage/types';

const BATCH_SIZE = 100;

export interface PendingEnd {
  kind: 'emergency' | 'trip';
  id: string;
  endedAt: string;
}

/**
 * network: no answer, so stop and keep everything.
 * auth: signed out, so stop and keep everything.
 * gone: SheSafe refused for good, so retrying cannot help.
 * retry: the server had a problem, so keep the data for later.
 */
export type ErrorKind = 'network' | 'auth' | 'gone' | 'retry';

export interface OutboxApi {
  uploadPoints: (sessionId: string, points: StoredPoint[]) => Promise<unknown>;
  end: (end: PendingEnd) => Promise<unknown>;
  errorKind: (error: unknown) => ErrorKind;
  /** The signed-in account. Nothing is ever sent under another account's login. */
  currentUserId: () => string | null;
}

/** Not under "<userId>:", so that logging out does not delete an unsent "ended" notice. */
export const endsKey = (userId: string) => `ends:${userId}`;

/** Holds locations and "I ended this" requests until the server has them. */
export function createOutbox(store: LocalStore, api: OutboxApi) {
  let running: Promise<void> | null = null;
  let again = false;

  async function readEnds(userId: string): Promise<PendingEnd[]> {
    return JSON.parse((await store.get(endsKey(userId))) ?? '[]') as PendingEnd[];
  }

  // Changes run one after another, so an end queued during a flush cannot be overwritten.
  let lastChange: Promise<unknown> = Promise.resolve();
  function changeEnds(userId: string, id: string, replacement: PendingEnd[]): Promise<void> {
    const change = lastChange.then(async () => {
      const others = (await readEnds(userId)).filter((end) => end.id !== id);
      await store.set(endsKey(userId), JSON.stringify([...others, ...replacement]));
    });
    lastChange = change.catch(() => undefined);
    return change;
  }

  /** Returns false if there is no connection or login, so nothing else should be tried. */
  async function sendEnds(userId: string): Promise<boolean> {
    for (const end of await readEnds(userId)) {
      if (api.currentUserId() !== userId) return false;
      try {
        await api.end(end);
      } catch (error) {
        const kind = api.errorKind(error);
        if (kind === 'network' || kind === 'auth') return false;
        if (kind === 'retry') continue;
      }
      await changeEnds(userId, end.id, []);
    }
    return true;
  }

  async function drain(userId: string): Promise<void> {
    // Contacts should learn that it ended before a long list of old points is uploaded.
    if (!(await sendEnds(userId))) return;
    const skipped = new Set<string>();
    while (api.currentUserId() === userId) {
      const points = await store.listPoints(userId, BATCH_SIZE, [...skipped]);
      const sessionId = points[0]?.sessionId;
      if (!sessionId) break;
      const batch = points.filter((point) => point.sessionId === sessionId);
      try {
        await api.uploadPoints(sessionId, batch);
        await store.deletePoints(batch.map((point) => point.id));
      } catch (error) {
        const kind = api.errorKind(error);
        if (kind === 'network' || kind === 'auth') return;
        if (kind === 'gone') await store.deleteSessionPoints(sessionId);
        else skipped.add(sessionId);
      }
    }
  }

  return {
    addPoint: (point: StoredPoint) => store.addPoint(point),

    queueEnd: (userId: string, end: PendingEnd) => changeEnds(userId, end.id, [end]),

    async pending(userId: string): Promise<{ points: number; ends: PendingEnd[] }> {
      return { points: await store.countPoints(userId), ends: await readEnds(userId) };
    },

    /** Sends only the "ended" notices, for when a new SOS must not wait for old points. */
    async flushEnds(): Promise<void> {
      const userId = api.currentUserId();
      if (userId) await sendEnds(userId);
    },

    /** Sends everything waiting. Calls made while one is running trigger one more pass. */
    flush(): Promise<void> {
      if (running) {
        again = true;
        return running;
      }
      running = (async () => {
        do {
          again = false;
          const userId = api.currentUserId();
          if (userId) await drain(userId);
        } while (again);
      })().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
