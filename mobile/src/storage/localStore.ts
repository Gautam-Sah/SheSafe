import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { MAX_POINTS, type LocalStore, type StoredPoint } from './types';

let opening: Promise<SQLiteDatabase> | null = null;

function database(): Promise<SQLiteDatabase> {
  opening ??= (async () => {
    const db = await openDatabaseAsync('shesafe.db');
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS points (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        userId TEXT NOT NULL,
        sessionId TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        accuracy REAL,
        recordedAt TEXT NOT NULL
      );
    `);
    return db;
  })().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

const marks = (items: unknown[]) => items.map(() => '?').join(',');

export const localStore: LocalStore = {
  async get(key) {
    const db = await database();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
    return row?.value ?? null;
  },
  async set(key, value) {
    const db = await database();
    await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, value]);
  },
  async remove(key) {
    const db = await database();
    await db.runAsync('DELETE FROM kv WHERE key = ?', [key]);
  },
  async addPoint(point) {
    const db = await database();
    await db.runAsync(
      `INSERT OR IGNORE INTO points (id, userId, sessionId, latitude, longitude, accuracy, recordedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        point.id,
        point.userId,
        point.sessionId,
        point.latitude,
        point.longitude,
        point.accuracy,
        point.recordedAt,
      ],
    );
    await db.runAsync(
      `DELETE FROM points WHERE userId = ? AND seq <= (
         SELECT seq FROM points WHERE userId = ? ORDER BY seq DESC LIMIT 1 OFFSET ?
       )`,
      [point.userId, point.userId, MAX_POINTS],
    );
  },
  async listPoints(userId, limit, skip) {
    const db = await database();
    return db.getAllAsync<StoredPoint>(
      `SELECT id, userId, sessionId, latitude, longitude, accuracy, recordedAt FROM points
       WHERE userId = ? AND sessionId NOT IN (${marks(skip)}) ORDER BY seq LIMIT ?`,
      [userId, ...skip, limit],
    );
  },
  async countPoints(userId) {
    const db = await database();
    const row = await db.getFirstAsync<{ total: number }>(
      'SELECT COUNT(*) AS total FROM points WHERE userId = ?',
      [userId],
    );
    return row?.total ?? 0;
  },
  async deletePoints(ids) {
    const db = await database();
    await db.runAsync(`DELETE FROM points WHERE id IN (${marks(ids)})`, ids);
  },
  async deleteSessionPoints(sessionId) {
    const db = await database();
    await db.runAsync('DELETE FROM points WHERE sessionId = ?', [sessionId]);
  },
  async clearUser(userId) {
    const db = await database();
    await db.runAsync('DELETE FROM points WHERE userId = ?', [userId]);
    await db.runAsync('DELETE FROM kv WHERE substr(key, 1, ?) = ?', [userId.length + 1, `${userId}:`]);
  },
};
