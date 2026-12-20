# Dead-zone warnings and last known location

Status: draft, awaiting approval. Items marked **(call)** are the author's choices, open to correction.

## Intent

A user can walk into an area without internet and silently stop being visible to the people who
would help. SheSafe should warn them before that happens where it can, tell them when it has
happened, and keep showing trusted contacts where they were last seen.

## Goals

1. Warn the user about 500 m before a known dead zone.
2. Tell the user as soon as they lose internet.
3. Show contacts the last known location and its time, clearly marked as not live.
4. Keep location points recorded offline during an SOS and send them on reconnect.
5. Let a user share a trip without pressing SOS.

## Non-goals

- Warnings or sharing while the app is closed or the phone is locked. This is a later phase that
  needs background location permission and a permanent Android notification.
- SMS, push notifications, or delivering an SOS that was pressed while offline.
- Different dead-zone maps for different mobile carriers.
- Predicting crime or general danger. "Dead zone" here only means poor connectivity.

## It has failed if

- It says someone is offline when they are only standing still.
- It presents an old location as live, or claims to know why contact was lost.
- It shares location with contacts when neither an SOS nor a trip is running.
- It warns so often that people ignore it.

## Approaches considered

| Approach | Trade-off |
| --- | --- |
| Learn zones from SheSafe users | Real conditions and free, but empty in new areas |
| Public cell tower data | Coverage from day one, but only an estimate |
| **Both (chosen)** | Learned reports are trusted first; tower data fills the gaps with softer wording |

The user chose both sources, and chose to include the trip switch.

## 1. Detecting lost internet

Use `expo-network` for connection changes, plus a check against `/api/health`.

| Phone reports internet | SheSafe server answers | State |
| --- | --- | --- |
| Yes | Yes | Online |
| No | No | Offline |
| Yes | No | "Can't reach SheSafe": cause unknown until reconnect |

Phones often claim to have internet on a very weak signal. After reconnecting, the app therefore
asks the health check how long the server has been running. If it was up throughout the gap, the gap
counts as lost connection for the dead-zone map; otherwise it is ignored **(call)**. No outside
service is contacted.


- A change must hold for 5 seconds before anything is shown **(call)**.
- When offline, a banner appears on every screen: "You're offline. Contacts can't see new
  locations." On reconnect it briefly shows "Back online".
- In the "can't reach" state the banner says "Can't reach SheSafe. Contacts can't see new locations."
- Opening the app offline must keep the user signed in. Today any error during startup deletes the
  saved login; only a 401 should. The app therefore also caches the user's profile on the phone.

## 2. Last known location during an SOS

**Heartbeat.** The phone currently sends location only after it moves, so silence does not mean
offline. During an SOS or trip it also sends a small "still here" message every 5 seconds over the
existing socket. This avoids the API's request limit. Each message carries the latest GPS fix and
the time of that fix. The phone requests a fresh fix if the last is over 30 seconds old. A heartbeat
updates the last location but is not added to the SOS location history unless the person moved.

**Status.** The server stores `lastSeenAt` from the latest heartbeat or location. After 20 seconds
of silence it marks the session "connection lost" and tells the contacts viewing it. Status is
derived from `lastSeenAt`, so it survives a server restart.

**What contacts see:**

```text
Connection lost
Last seen 6:42 PM (8 min ago)
[ map pin at last known location ]
The phone may be offline, locked or out of battery.
```

- "Last seen" is when that location was recorded, not when it was uploaded. If GPS stopped working
  before contact was lost, the screen shows both: "Location from 6:20 PM. Last contact 6:42 PM."
- If the contact's own phone is offline, it says "You're offline" and makes no claim about the
  other person.

**Offline points.**

- Points are saved on the phone with `expo-sqlite`, each with a unique id and its recorded time.
- On reconnect they are sent in batches of up to 100. The server ignores duplicates.
- The server rejects times more than 1 minute in the future or before the SOS started.
- An older point never replaces a newer last location.
- The phone keeps at most 2,000 points, dropping the oldest first **(call)**. They are deleted after
  upload and on a confirmed logout.
- Resolving an SOS tells contacts first. Saved points are uploaded afterwards, so a long backlog never
  delays the news.

**Ending while offline (call).** The user can resolve an SOS or end a trip offline. Recording stops at
once, the request is saved with its time, and it is sent on reconnect. Until then the app says
"Ended on this phone. Your contacts will be told when you're back online", and contacts still see
"Connection lost". The server accepts saved points recorded before the end time, even after the SOS
has ended. The end request is retried every 15 seconds while online until the server confirms it.

**Restarting offline.** The active SOS or trip is saved on the phone. After a restart, the app shows it
and resumes recording. On reconnect it checks with the server; if the session has ended there, it
stops and deletes the leftover points.

**Logging out.** Logout is blocked during an active SOS, and while an end request or saved points are
waiting to send, unless the user confirms. Saved points are then lost, but an unsent end request is
kept and sent the next time that account signs in. Logging out ends a running trip
**(call)**. If the server rejects the login with a 401, unsent data is kept for the same account.

## 3. Share my trip

- A "Share my trip" switch on Home. Turning it on shows which contacts can see it and asks for
  confirmation. It is off by default.
- All saved contacts with a matching SheSafe account can see it, the same rule as an SOS.
- Contacts see a calm card on Home: "Asha is sharing a trip", with live or last-seen status. It is
  visually distinct from the red SOS card.
- Only the latest location is stored, not a route **(call)**, because that is all the feature needs.
- The trip ends when the user turns it off. Contacts lose access as soon as the server is told,
  which is immediate when online.
- A trip lasts up to 12 hours **(call)**. Thirty minutes before the end, the app offers to extend it
  by another 12 hours.
- If the phone is still connected at the limit, the trip ends, contacts lose access and the user is
  told. If it has gone silent, the last location stays visible until 24 hours after it was last seen,
  then is deleted **(call)**. Reconnecting after the limit ends the trip.
- If an SOS starts during a trip, contacts see the SOS instead. The trip resumes when it is resolved.
- Starting a trip needs internet. If offline, the app says sharing has not started.
- Deleting an account deletes its trips.

## 4. Dead-zone map

The map is divided into fixed squares of 0.005 degrees, roughly 550 m. The same grid is used for
both sources.

### Learned from users

- While the app is open with location allowed, it records whether each square was online or offline.
  Reports are saved on the phone and uploaded when online.
- Do not record Wi-Fi connections, airplane mode, GPS accuracy worse than 100 m, or gaps caused by
  the SheSafe server.
- The app can't reliably tell a dead zone from mobile data switched off or a used-up data plan. To
  limit this, it ignores any single offline spell that crosses more than 20 squares **(call)**. This
  will miss some very large dead zones.
- A square is **confirmed** when at least 3 different users reported it offline in the last 30 days
  and they are at least 60% of the users who reported it **(call)**.
- Uploads contain the square, the date and online/offline. They contain no exact location or time.
- To count different users, the server keeps a one-way keyed code per user and square, deleted after
  30 days. Nothing else links a report to an account. The published map has totals only.
- A user's own phone may warn them about a place where they personally lost signal on 2 different
  days, before the zone is confirmed **(call)**.
- Settings include a switch to stop contributing **(call)**. Warnings still work with it off.

### Public cell tower data

- Source: OpenCelliD, downloaded for chosen countries and imported by a backend script, run manually
  and refreshed about monthly. The app never contacts OpenCelliD.
- Countries are configurable, starting with India **(call)**.
- A square is **possible** when no known tower's range reaches it, but there are towers within 30 km.
  The second condition avoids treating missing data as missing coverage **(call)**.
- A square with online reports from at least 3 users is never shown as possible.
- Tower-derived and learned data are stored separately.
- Before release, check the current OpenCelliD licence, attribution and download terms. It is listed
  as CC BY-SA, so the app needs a visible credit. Confirm whether share-alike affects the derived map.

### Use on the phone

- While online, the app downloads squares within 25 km and keeps them for 7 days. It refreshes after
  moving 10 km.
- All checks run on the phone, so warnings work without sending the user's route to the server.

## 5. Warning ahead

A warning appears when the user is moving towards a zone and is within 500 m, or about one minute
away if travelling faster **(call)**. Adjacent squares count as one zone.

| Source | Message |
| --- | --- |
| Confirmed, or lost here before | "No network ahead" |
| Possible, from towers | "Network may be weak ahead" |

- The phone vibrates and shows the message in the app.
- With no SOS or trip running, it offers **Share my location** (starts a trip) and **Not now**.
- With one running, it sends the current location immediately and only informs the user.
- The same zone warns at most once every 2 hours **(call)**.
- If location permission is denied, warnings are unavailable and the app says so.

## Constraints

- `expo-network` and `expo-sqlite` are new native modules, so a new app build is required.
- The project readme forbids offline alerts and unapproved features. Update it to record this
  approved feature while keeping the SMS and push rules.
- Update `docs/API.md` for every new route and socket event.

## Known risk

Contacts are matched by phone number, and numbers are not verified. Someone who registers with a
trusted contact's number could already see an SOS; they could now see trips too. Phone verification
is separate work, but should be done before trips are released publicly.

## Build order

Each stage is useful alone and gets its own plan.

1. Offline detection, staying signed in, heartbeat, offline points and last-seen display.
2. Share my trip.
3. Learned dead zones and warnings.
4. Cell tower import.

## Testing

- Backend tests: silence and recovery, standing still, late and duplicate points, trip access and
  expiry, report thresholds, tower classification.
- Phone-side rules (ending offline, distance, direction, repeat limits) are plain functions with unit tests. The
  mobile app has no tests today, so stage 1 adds a test setup.
- On a real Android phone: airplane mode during an SOS, restarting the app offline, and walking
  towards a test zone.

## Left to the builder

Route and event names, database layout, file structure, exact visual styling and the test library.
