import { MAX_POINTS, type LocalStore, type StoredPoint } from './types';

/** Used by tests and the development-only web build. Nothing survives a restart. */
export function createMemoryStore(): LocalStore {
  const values = new Map<string, string>();
  let points: StoredPoint[] = [];
  return {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    remove: async (key) => void values.delete(key),
    addPoint: async (point) => {
      const mine = points.filter((item) => item.userId === point.userId);
      const oldest = mine.length >= MAX_POINTS ? mine[0]?.id : null;
      points = [...points.filter((item) => item.id !== oldest), point];
    },
    listPoints: async (userId, limit, skip) =>
      points
        .filter((point) => point.userId === userId && !skip.includes(point.sessionId))
        .slice(0, limit),
    countPoints: async (userId) => points.filter((point) => point.userId === userId).length,
    deletePoints: async (ids) => {
      points = points.filter((point) => !ids.includes(point.id));
    },
    deleteSessionPoints: async (sessionId) => {
      points = points.filter((point) => point.sessionId !== sessionId);
    },
    clearUser: async (userId) => {
      points = points.filter((point) => point.userId !== userId);
      for (const key of [...values.keys()]) if (key.startsWith(`${userId}:`)) values.delete(key);
    },
  };
}
