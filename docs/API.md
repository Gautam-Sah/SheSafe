# API Documentation

Base URL: `http://<host>:4000/api`

All responses are JSON. Protected endpoints require an `Authorization: Bearer <jwt>` header.
JWT tokens are issued at login/registration and expire after `JWT_EXPIRES_IN` (default 7 days).

Validation errors use HTTP 400 with:

```json
{
  "error": "Validation failed",
  "details": [{ "field": "email", "message": "Enter a valid email address" }]
}
```

## Health

### `GET /api/health`

Public. Returns `{ "status": "ok", "environment": "development", "timestamp": "...", "uptimeSeconds": 120 }`.
Phones poll it to detect lost internet, so it is not rate limited.

## Authentication

### `POST /api/auth/register`

Public. Creates an account and returns a JWT. Passwords are hashed with bcrypt (12 rounds).
Duplicate emails return `409`.

Request:

```json
{
  "name": "Asha Rao",
  "email": "asha@example.com",
  "phone": "+919876543210",
  "password": "Secure123",
  "confirmPassword": "Secure123"
}
```

Response `201`:

```json
{
  "token": "<jwt>",
  "user": {
    "_id": "…",
    "name": "Asha Rao",
    "email": "asha@example.com",
    "phone": "+919876543210",
    "createdAt": "2026-11-22T10:00:00.000Z",
    "updatedAt": "2026-11-22T10:00:00.000Z"
  }
}
```

Validation rules: name 2–80 characters, valid email, phone 8–15 digits with optional `+`,
password at least 8 characters containing a letter and a number, matching confirmation.

### `POST /api/auth/login`

Public. Returns the same `{ token, user }` shape. Invalid credentials return `401` with a
generic message that does not reveal whether the email exists.

### `POST /api/auth/logout`

Protected. JWTs are stateless, so the server acknowledges the request and the client deletes
the token from secure storage.

Response: `{ "message": "Logged out successfully" }`

### `GET /api/auth/me`

Protected. Returns `{ "user": { ... } }` for the authenticated account.

## Users / Account Management

All routes below require a Bearer token.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/users/me` | Get the current profile |
| `PATCH` | `/api/users/me` | Update `name`, `email`, and/or `phone` |
| `PATCH` | `/api/users/me/password` | Change password (requires `currentPassword`) |
| `DELETE` | `/api/users/me` | Delete the account and owned emergency data |

`PATCH /api/users/me` accepts a partial object:

```json
{ "name": "Asha R.", "phone": "+919876543211" }
```

`PATCH /api/users/me/password`:

```json
{
  "currentPassword": "Secure123",
  "newPassword": "EvenSafer456",
  "confirmPassword": "EvenSafer456"
}
```

Account deletion removes the user, emergency contacts, emergency sessions, location history
belonging to those sessions, and device records.

## Emergency Contacts

All routes require a Bearer token. Contacts are always scoped to the authenticated user;
another user's contact id returns `404`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/contacts` | List contacts ordered by priority |
| `POST` | `/api/contacts` | Add a contact (maximum 5 per user) |
| `PUT` | `/api/contacts/:id` | Update name, phone, and/or priority |
| `DELETE` | `/api/contacts/:id` | Remove a contact |

### `POST /api/contacts`

```json
{ "name": "Mum", "phone": "+91 98765 43210", "priority": 1 }
```

- `name`: 2–80 characters.
- `phone`: normalized to an optional leading `+` and 8–15 digits.
- `priority`: optional integer 1–5. If omitted, the lowest free priority is assigned.
- Each priority can only be used once per user; conflicts return `409`.
- Adding a sixth contact returns `409`.

Response `201`:

```json
{
  "contact": {
    "_id": "…",
    "userId": "…",
    "name": "Mum",
    "phone": "+919876543210",
    "priority": 1,
    "createdAt": "2026-11-22T10:00:00.000Z",
    "updatedAt": "2026-11-22T10:00:00.000Z"
  }
}
```

### `GET /api/contacts`

Returns `{ "contacts": [ ... ] }` sorted by ascending priority.

### `PUT /api/contacts/:id`

Accepts any subset of `name`, `phone`, `priority`; at least one field is required. Changing a
priority to one already used by another contact returns `409`. Malformed ids return `400`.

### `DELETE /api/contacts/:id`

Returns `{ "message": "Contact deleted successfully" }`.

## Emergency Sessions

All routes require a Bearer token.

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/emergency` | Start an emergency session |
| `GET` | `/api/emergency/active` | Get your active session, or `null` |
| `GET` | `/api/emergency/shared` | Active emergencies where you are a matching contact |
| `GET` | `/api/emergency/:id` | Session details for the owner or an authorized contact |
| `PATCH` | `/api/emergency/:id/resolve` | Resolve an active session (owner only) |
| `GET` | `/api/emergency/:id/location-history` | Ordered location points |

Starting a session accepts optional first coordinates:

```json
{ "latitude": 12.9716, "longitude": 77.5946, "accuracy": 12 }
```

- A user can have only one active session; a second start returns `409`.
- Coordinates are optional. The app sends the alert without waiting for GPS and adds the location
  as soon as it is known.
- `GET /api/emergency/:id` returns `{ emergency, owner: { name, phone } }`.
- A guardian account is authorized when its phone number matches one of the owner's emergency
  contacts. Everyone else receives `404`.
- `GET /api/emergency/shared` returns `{ alerts }` for all active sessions started by owners who
  saved the viewer's account phone as a contact. This is how a guardian recovers alerts after
  opening the app or reconnecting; it never includes resolved sessions.
- Resolution is owner-only and sets `resolvedAt`; location updates are rejected afterwards. The body
  may contain `resolvedAt` for an SOS that was ended offline. It is kept between the start and now.
- Sessions and alerts include `lastLocationAt` (when the last location was recorded) and `lastSeenAt`
  (when the phone last made contact). Alerts also include `connection`: `live`, or `lost` after 45
  seconds without contact.
- No automatic escalation or countdown exists; sessions only end through this endpoint.

## Live Location

### `POST /api/location/update`

```json
{
  "emergencySessionId": "…",
  "latitude": 12.9716,
  "longitude": 77.5946,
  "accuracy": 8
}
```

Owner only, active sessions only. Persists a location point, updates the session's last
coordinates, and broadcasts `emergency:location-updated` over Socket.IO. Returns `201` with
`{ emergency, location }`.

### `POST /api/location/batch`

Uploads up to 100 points recorded offline. Each point has an `id` created on the phone, so retrying is
safe. An older point never replaces a newer last location.

```json
{
  "emergencySessionId": "…",
  "points": [
    { "id": "…", "latitude": 12.97, "longitude": 77.59, "accuracy": 8, "recordedAt": "2026-12-20T10:00:00.000Z" }
  ]
}
```

Returns `{ accepted, duplicates, rejected }`. Points recorded before the SOS started, more than one
minute in the future, or with invalid values are rejected without affecting the others. After an SOS
has ended, points recorded before its end are still accepted.

## Trips

Location sharing without an SOS. Only the latest location is stored. The same contacts who can see an
SOS can see a trip.

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/trips` | Start with `{ latitude, longitude }`; `409` if one is running |
| `GET` | `/api/trips/active` | Your running trip, or `null` |
| `GET` | `/api/trips/shared` | Trips shared with you, except while that person has an active SOS |
| `GET` | `/api/trips/viewers` | Your contacts and whether each can see a trip |
| `GET` | `/api/trips/:id` | One trip, for the owner or an authorized contact |
| `POST` | `/api/trips/:id/extend` | Add 12 hours, during the last 30 minutes only |
| `POST` | `/api/trips/:id/end` | End and delete the trip; safe to repeat |

A trip lasts 12 hours. If the phone has gone silent by then, its last location stays visible until 24
hours after it was last seen.

## Dead Zones

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/zones?latitude=…&longitude=…` | Squares within about 25 km |
| `POST` | `/api/zones/reports` | Up to 200 `{ y, x, day, online }` reports |

A square is 0.005 degrees: `y = floor(latitude * 200)`, `x = floor(longitude * 200)`. The response is
`{ confirmed, possible, attribution }`, with squares as `[y, x]`. Confirmed squares have offline reports
from at least 3 people in 30 days, and at least 60% of reporters. Possible squares have no known cell
tower in range, but towers within 30 km. Reports are stored under a one-way code for each person and
square, and deleted after 30 days.

## Nearby Facilities

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/police/nearby?latitude=…&longitude=…` | Up to 10 police stations |
| `GET` | `/api/hospitals/nearby?latitude=…&longitude=…` | Up to 10 hospitals |

Optional `radius` is in meters (100–50000, default `GOOGLE_PLACES_RADIUS_METERS`). Results are
sorted by distance and include `name`, `address`, `distanceMeters`, `phone`, `openNow`, and
`mapsUri`. Requires `GOOGLE_MAPS_API_KEY` on the backend; the key is never sent to the mobile app.

### `GET /api/map/static`

Returns a PNG static map served through the backend. When **Static Maps API** is enabled for
`GOOGLE_MAPS_API_KEY`, Google renders the image. Otherwise the backend falls back to an
OpenStreetMap image assembled from cached tiles with markers and attribution baked in, so the
map works without that API. Both providers keep credentials server-side. If neither provider is
reachable the endpoint returns `502`.

Parameters: `latitude`, `longitude`, `zoom` (1–20), `width`/`height` (200–640 / 150–640), and
optional `points` (`lat,lng;lat,lng`, up to 10 markers). The center is drawn as a navy dot and
nearby results as red dots.

## Socket.IO

Connect to the API origin (not `/api`) with `auth: { token, deviceName }`, where `token` is the
JWT. Unauthenticated connections are rejected.

Client to server:

- `emergency:join` `{ emergencyId }` — owner or phone-matched guardian only.
- `emergency:leave` `{ emergencyId }`
- `emergency:location-update` `{ emergencySessionId, latitude, longitude, accuracy? }` — owner only.

- `presence:heartbeat` `{ emergencyId?, tripId?, fix? }`: sent every 5 seconds during an SOS or trip,
  even when standing still. `fix` is `{ latitude, longitude, accuracy?, recordedAt }`. The reply has
  `emergencyActive` and `tripActive`, which are `false` once that session is over.

Server to client:

- `emergency:created` — owner's user room when a session starts.
- `emergency:alert` — accounts whose phone matches one of the owner's emergency contacts.
- `emergency:location-updated` — emergency room and owner room.
- `emergency:presence` — owner and contacts: last location, `lastLocationAt`, `lastSeenAt`, `connection`.
- `emergency:resolved` — emergency room, owner and contacts.
- `trip:updated` — owner and contacts, on each heartbeat and when contact is lost.
- `trip:ended` `{ tripId, reason }` — owner and contacts; `reason` is `ended` or `expired`.

## Push Notifications

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/push/token` | `{ token }`: send SOS alerts for this account to this phone |
| `DELETE` | `/api/push/token` | `{ token }`: stop alerts to this phone. No login needed |

Contacts get a notification when an SOS starts or ends, even with the app closed. It contains the
owner's name and the emergency ID, never a location. It is sent through Expo and Google and can
arrive late or not at all, so it adds to the Socket.IO alert. There is no SMS fallback.

`POST /api/presence` takes the same body as `presence:heartbeat` and returns
`{ emergencyActive?, tripActive? }`. The app uses it while the phone is locked.

## Security Notes

- Passwords and password hashes are never returned by the API.
- `passwordHash` is excluded from queries by default.
- All request bodies are validated with Zod before reaching route logic.
- Requests are limited per 15 minutes and per signed-in account: 1,500 for SOS, location, presence
  and trips, and a separate 600 for everything else. Signed-out requests are limited to 300 per IP
  address in each group.
- Only failed sign-ins count towards the sign-in limits: 20 per email and IP address, 100 per IP
  address.
- Helmet security headers and a restricted CORS origin list are enabled.
- Resource ownership is checked on every account-scoped route.
- Emergency contacts are capped at five per user and priority values are unique per user.
- Emergency sessions and location history are restricted to the owner and phone-matched contacts.
- Socket connections require a valid JWT, and room membership is re-authorized on every join.
- The Google API key is used only by the backend; map images are proxied to keep it private.
