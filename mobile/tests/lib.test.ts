import { isWorthSaving } from '../src/lib/recorder';
import { describe, expect, it } from 'vitest';
import { classifyNetwork, debounceNetwork, describePresence, type Debounced } from '../src/lib/connection';
import { bearingDegrees, cellKey, cellOf, distanceMeters } from '../src/lib/grid';
import { closeSpell, extendSpell, type Reading, type Spell } from '../src/lib/recorder';
import { findWarning, groupCells, REPEAT_AFTER_MS, type WarningInput } from '../src/lib/warning';

const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('connection', () => {
  it('separates no internet from an unreachable server', () => {
    expect(classifyNetwork(true, true)).toBe('online');
    expect(classifyNetwork(false, true)).toBe('online');
    expect(classifyNetwork(true, false)).toBe('unreachable');
    expect(classifyNetwork(false, false)).toBe('offline');
  });

  it('ignores a brief drop and accepts one that lasts 5 seconds', () => {
    let state: Debounced = { state: 'online', candidate: null, since: 0 };
    state = debounceNetwork(state, 'offline', 1_000);
    expect(state.state).toBe('online');
    expect(debounceNetwork(state, 'online', 3_000)).toMatchObject({ state: 'online', candidate: null });
    expect(debounceNetwork(state, 'offline', 5_999).state).toBe('online');
    expect(debounceNetwork(state, 'offline', 6_000).state).toBe('offline');
  });

  it('describes live, lost, stale GPS and the viewer being offline', () => {
    const live = { lastSeenAt: ago(10_000), lastLocationAt: ago(10_000) };
    expect(describePresence(live, NOW, true)).toMatchObject({ state: 'live', title: 'Connected' });
    expect(describePresence({ ...live, lastSeenAt: ago(19_000) }, NOW, true).state).toBe('live');
    expect(describePresence({ ...live, lastSeenAt: ago(20_000) }, NOW, true).state).toBe('lost');
    const lost = { lastSeenAt: ago(480_000), lastLocationAt: ago(480_000) };
    const text = describePresence(lost, NOW, true);
    expect(text.title).toBe('Connection lost');
    expect(text.detail).toMatch(/^Last seen .+ \(8 min ago\)$/);
    const noGps = { lastSeenAt: ago(60_000), lastLocationAt: ago(1_800_000) };
    expect(describePresence(noGps, NOW, true).detail).toMatch(/^Location from .+\. Last contact .+\.$/);
    expect(describePresence(lost, NOW, false).state).toBe('viewer-offline');
    expect(describePresence({ lastSeenAt: null, lastLocationAt: null }, NOW, true).state).toBe('lost');
  });
});

describe('grid', () => {
  it('matches the backend squares and measures direction', () => {
    expect(cellKey(cellOf({ latitude: 12.97, longitude: 77.595 }))).toBe('2594:15519');
    expect(cellOf({ latitude: -0.001, longitude: -0.001 })).toEqual({ y: -1, x: -1 });
    const from = { latitude: 12, longitude: 77 };
    expect(bearingDegrees(from, { latitude: 12, longitude: 77.01 })).toBeCloseTo(90);
    expect(distanceMeters(from, { latitude: 12.01, longitude: 77 })).toBeCloseTo(1113, 0);
  });
});

describe('recorder', () => {
  const reading = (cell: string, change: Partial<Reading> = {}): Reading => ({
    cell,
    accuracy: 20,
    net: 'offline',
    onMobileData: true,
    airplaneMode: false,
    ...change,
  });

  it('collects squares once and skips poor evidence', () => {
    let spell: Spell | null = extendSpell(null, reading('1:1'), 0);
    for (const next of [
      reading('1:1'),
      reading('1:2', { airplaneMode: true }),
      reading('1:3', { accuracy: 150 }),
      reading('1:4', { onMobileData: false }),
      reading('1:5'),
    ]) {
      spell = extendSpell(spell, next, 1);
    }
    expect(closeSpell(spell!, 10_000, 0)).toEqual(['1:1', '1:5']);
  });

  it('drops server outages and very long spells', () => {
    const spell = extendSpell(null, reading('1:1', { net: 'unreachable' }), 0)!;
    expect(closeSpell(spell, 60_000, 30_000)).toEqual([]);
    expect(closeSpell(spell, 60_000, 90_000)).toEqual(['1:1']);
    const cells = Array.from({ length: 21 }, (_, index) => `1:${index}`);
    expect(closeSpell({ startedAt: 0, cells, uncertain: false }, 1, 0)).toEqual([]);
  });
});

describe('warnings', () => {
  // The zone starts at latitude 13.000; the person walks north towards it.
  const zones = groupCells(['2600:15400', '2601:15400'], 'confirmed');
  const at = (latitude: number) => ({ latitude, longitude: 77.0025 });
  const input = (change: Partial<WarningInput> = {}): WarningInput => ({
    position: at(12.996),
    previous: at(12.9955),
    speed: 1.4,
    zones,
    warned: {},
    now: NOW,
    ...change,
  });

  it('joins touching squares', () => {
    expect(zones).toHaveLength(1);
    expect(groupCells(['1:1', '2:2', '9:9'], 'possible')).toHaveLength(2);
  });

  it('warns within 500 m when approaching, and earlier at speed', () => {
    expect(findWarning(input())).toBe(zones[0]);
    const far = { position: at(12.99), previous: at(12.989) };
    expect(findWarning(input(far))).toBeNull();
    expect(findWarning(input({ ...far, speed: 20 }))).toBe(zones[0]);
  });

  it('stays quiet when leaving, still, inside or recently warned', () => {
    expect(findWarning(input({ previous: at(12.9965) }))).toBeNull();
    expect(findWarning(input({ previous: at(12.99599) }))).toBeNull();
    expect(findWarning(input({ previous: null }))).toBeNull();
    expect(findWarning(input({ position: at(13.002), previous: at(13.001) }))).toBeNull();
    const warned = { '2601:15400': NOW - REPEAT_AFTER_MS + 1 };
    expect(findWarning(input({ warned }))).toBeNull();
    expect(findWarning(input({ warned, now: NOW + 1 }))).toBe(zones[0]);
  });

  it('prefers a confirmed zone over a nearer possible one', () => {
    const both = input({
      zones: [...groupCells(['2599:15401'], 'possible'), ...zones],
      position: { latitude: 12.9965, longitude: 77.0045 },
      previous: { latitude: 12.996, longitude: 77.004 },
    });
    expect(findWarning(both)?.level).toBe('confirmed');
  });
});

describe('saving points', () => {
  it('skips a phone that stands still, but not movement or a long gap', () => {
    const at = { latitude: 12, longitude: 77, at: 0 };
    expect(isWorthSaving(null, at)).toBe(true);
    expect(isWorthSaving(at, { ...at, at: 10_000 })).toBe(false);
    expect(isWorthSaving(at, { ...at, at: 30_000 })).toBe(true);
    expect(isWorthSaving(at, { ...at, latitude: 12.0002, at: 10_000 })).toBe(true);
    expect(isWorthSaving(at, { ...at, latitude: 12.0002, at: 5_000 })).toBe(false);
  });
});
