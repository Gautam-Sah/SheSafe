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

Public. Returns `{ "status": "ok", "environment": "development", "timestamp": "..." }`.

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
- Omitting coordinates is allowed when GPS permission is denied; location can be added later.
- `GET /api/emergency/:id` returns `{ emergency, owner: { name, phone } }`.
- A guardian account is authorized when its phone number matches one of the owner's emergency
  contacts. Everyone else receives `404`.
- `GET /api/emergency/shared` returns `{ alerts }` for all active sessions started by owners who
  saved the viewer's account phone as a contact. This is how a guardian recovers alerts after
  opening the app or reconnecting; it never includes resolved sessions.
- Resolution is owner-only and sets `resolvedAt`; location updates are rejected afterwards.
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

Server to client:

- `emergency:created` — owner's user room when a session starts.
- `emergency:alert` — accounts whose phone matches one of the owner's emergency contacts.
- `emergency:location-updated` — emergency room and owner room.
- `emergency:resolved` — emergency room and owner room.

Alerts reach only connected clients. There is no push notification or SMS fallback, so a closed
or suspended guardian app will not receive an instant alert. Persisted sessions and location
history remain available when it reconnects.

## Security Notes

- Passwords and password hashes are never returned by the API.
- `passwordHash` is excluded from queries by default.
- All request bodies are validated with Zod before reaching route logic.
- Authentication attempts are rate-limited; all routes share a global rate limiter.
- Helmet security headers and a restricted CORS origin list are enabled.
- Resource ownership is checked on every account-scoped route.
- Emergency contacts are capped at five per user and priority values are unique per user.
- Emergency sessions and location history are restricted to the owner and phone-matched contacts.
- Socket connections require a valid JWT, and room membership is re-authorized on every join.
- The Google API key is used only by the backend; map images are proxied to keep it private.
