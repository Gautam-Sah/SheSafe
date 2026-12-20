export interface StoredPoint {
  id: string;
  userId: string;
  sessionId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
}

export const MAX_POINTS = 2_000;

/** Data kept on the phone. Keys that belong to one account start with "<userId>:". */
export interface LocalStore {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
  addPoint: (point: StoredPoint) => Promise<void>;
  listPoints: (userId: string, limit: number, skipSessions: string[]) => Promise<StoredPoint[]>;
  countPoints: (userId: string) => Promise<number>;
  deletePoints: (ids: string[]) => Promise<void>;
  deleteSessionPoints: (sessionId: string) => Promise<void>;
  clearUser: (userId: string) => Promise<void>;
}
