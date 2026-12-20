# Dead zones and last known location: implementation plan

**Goal:** Warn users before dead zones, keep the last known location visible, and add trip sharing.

**Architecture:** The server derives connection status from `lastSeenAt`, and a 5-second sweep
announces silence. The phone has one location feed. It supplies SOS points (through a stored outbox),
heartbeats, and the dead-zone monitor. Rules are plain functions tested without React Native.

**Spec:** `docs/superpowers/specs/2026-12-20-dead-zones-and-last-location-design.md`

## Global constraints

- Heartbeat 15 s; lost after 45 s; debounce 5 s; fresh GPS fix if older than 30 s.
- Outbox: 2,000 points max; batches of 100; reject times over 1 minute ahead or before the start.
- Trip: 12 h, extend in the last 30 min, silent location removed 24 h after last seen.
- Grid 0.005 degrees; confirmed = 3+ offline reporters in 30 days and 60%+; spell limit 20 squares.
- Zones within 25 km, cached 7 days, refreshed after 10 km; warn at 500 m or 1 minute, once per 2 h.
- No SMS, push or background location. Expo SDK 58 package versions.
- No commits: the user has not asked for them and has their own uncommitted work.

## Review focus

1. One bad point in a batch must not block the rest forever: reject points individually.
2. A phone clock that is wrong must not lose points: record times using the server's clock offset.
3. Repeated "end" requests after a lost reply must be harmless.
4. Standing still must stay "live"; heartbeats must not be buffered and replayed after a gap.
5. A failed refresh on the contact's phone must not replace the last location with an error.

## Stage 1: offline detection and last seen

- [ ] **1. Server presence.** `EmergencySession` gains `lastSeenAt`, `lastLocationAt`, `lossNotified`;
  `LocationHistory` gains `clientPointId`. Create `modules/presence/presence.ts` with
  `connectionOf(lastSeenAt, now)` and `sweepPresence(now)`. Socket `presence:heartbeat`; event
  `emergency:presence`. Health returns `uptimeSeconds` and is outside the rate limiter.
  Tests: silence, recovery, standing still, older fix ignored, outsiders receive nothing.
- [ ] **2. Offline points and ending.** `POST /api/location/batch` returns
  `{ accepted, duplicates, rejected }`; resolve accepts an optional `resolvedAt`. Contacts receive
  `emergency:resolved`. Tests: duplicates, future/early points, older points, end time limits.
- [ ] **3. Phone rules and storage.** `mobile/src/lib/{connection,outbox,grid}.ts` with Vitest, and
  `mobile/src/storage/localStore.ts` (SQLite, with a memory version for web and tests).
- [ ] **4. Phone behaviour.** Network store and banner, cached sign-in, location feed, heartbeat,
  stored SOS, offline resolve, logout rules, last-seen display.

## Stage 2: share my trip

- [ ] **5. Trip API.** `TripSession` and `/api/trips` (`POST /`, `GET /active`, `/shared`, `/viewers`,
  `/:id`, `POST /:id/extend`, `/:id/end`); events `trip:updated`, `trip:ended`.
  Tests: access, hidden during SOS, expiry when connected and silent, extension, deletion.
- [ ] **6. Trip screens.** Home switch, confirmation sheet, contact card, trip detail, extension.

## Stage 3: learned dead zones

- [ ] **7. Zone API.** `POST /api/zones/reports`, `GET /api/zones`. Tests: thresholds, one user
  counted once, 30-day window, no account ID stored.
- [ ] **8. Recorder and warnings.** `mobile/src/lib/{recorder,warning}.ts` with tests, zone store,
  warning card, contribution switch in Profile.

## Stage 4: cell towers

- [ ] **9. Tower import.** `npm run import:towers -- <file.csv[.gz]>` stores coverage tiles; the zone API
  adds `possible`. Tests: coverage, missing-data areas, online reports override.
- [ ] **10. Docs and checks.** API reference, readme, env example, type-checks, all tests, bundle.
