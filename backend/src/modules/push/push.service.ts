import { env } from '../../config/env.js';
import { PushToken } from '../../models/PushToken.js';

const EXPO_URL = 'https://exp.host/--/api/v2/push';
const BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [1_000, 4_000, 15_000];
/** Expo advises waiting before asking whether Google accepted the messages. */
const RECEIPT_DELAY_MS = 15 * 60 * 1000;

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}

interface PushResult {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

function log(text: string): void {
  // eslint-disable-next-line no-console
  console.error(`Push notifications: ${text}`);
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms).unref();
  });

/** Retries when Expo is busy or cannot be reached, but not when it rejects the request. */
async function callExpo<T>(path: string, body: unknown): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    let problem: string;
    try {
      const response = await fetch(`${EXPO_URL}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) return ((await response.json()) as { data: T }).data;
      problem = `Expo answered ${response.status}`;
      if (response.status !== 429 && response.status < 500) attempt = RETRY_DELAYS_MS.length;
    } catch (error) {
      problem = error instanceof Error ? error.message : 'request failed';
    }
    const delay = RETRY_DELAYS_MS[attempt];
    if (delay === undefined) throw new Error(problem);
    await wait(delay);
  }
}

/** Forgets phones that removed the app, and reports setup problems such as a missing Firebase key. */
async function handleFailures(results: { token: string; result: PushResult }[]): Promise<void> {
  const gone: string[] = [];
  for (const { token, result } of results) {
    if (result.status !== 'error') continue;
    if (result.details?.error === 'DeviceNotRegistered') gone.push(token);
    else log(`${result.details?.error ?? 'error'}: ${result.message ?? 'no details'}`);
  }
  if (gone.length > 0) await PushToken.deleteMany({ token: { $in: gone } });
}

async function checkReceipts(tokensById: Map<string, string>): Promise<void> {
  await wait(RECEIPT_DELAY_MS);
  const receipts = await callExpo<Record<string, PushResult>>('getReceipts', {
    ids: [...tokensById.keys()],
  });
  await handleFailures(
    Object.entries(receipts).flatMap(([id, result]) => {
      const token = tokensById.get(id);
      return token ? [{ token, result }] : [];
    }),
  );
}

async function sendBatch(tokens: string[], message: PushMessage): Promise<void> {
  const tickets = await callExpo<PushResult[]>(
    'send',
    tokens.map((to) => ({
      to,
      ...message,
      sound: 'default',
      priority: 'high',
      channelId: 'sos',
      ttl: 24 * 60 * 60,
    })),
  );
  const results = tickets.flatMap((result, index) => {
    const token = tokens[index];
    return token ? [{ token, result }] : [];
  });
  await handleFailures(results);
  const accepted = new Map(
    results.flatMap(({ token, result }) => (result.id ? [[result.id, token] as const] : [])),
  );
  if (accepted.size > 0) {
    void checkReceipts(accepted).catch((error: Error) => log(`receipts: ${error.message}`));
  }
}

/**
 * Alerts phones even when SheSafe is closed. Never throws: an SOS must not fail or wait because
 * of it. The text passes through Expo and Google, so it must not contain a location.
 */
export async function sendPush(userIds: string[], message: PushMessage): Promise<void> {
  try {
    if (userIds.length === 0) return;
    const rows = await PushToken.find({ userId: { $in: userIds } }).select('token').lean();
    const tokens = rows.map((row) => row.token);
    const batches: string[][] = [];
    for (let start = 0; start < tokens.length; start += BATCH_SIZE) {
      batches.push(tokens.slice(start, start + BATCH_SIZE));
    }
    await Promise.all(
      batches.map((batch) =>
        sendBatch(batch, message).catch((error: Error) => log(`not sent: ${error.message}`)),
      ),
    );
  } catch (error) {
    log(error instanceof Error ? error.message : 'failed');
  }
}

/** A phone that changes account stops receiving the previous account's alerts. */
export async function registerToken(userId: string, token: string): Promise<void> {
  await PushToken.updateOne({ token }, { $set: { userId } }, { upsert: true });
}

export async function removeToken(token: string): Promise<void> {
  await PushToken.deleteOne({ token });
}
