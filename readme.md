# Project: Women Safety Android Application

See [about.md](about.md) for the features, tech stack, architecture and current limits.

## Getting Started

### Implementation status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Project setup, authentication, registration, profile/account management | ✅ Complete |
| 2 | Emergency contact management | ✅ Complete |
| 3 | Manual SOS system | ✅ Complete |
| 4 | Live location sharing | ✅ Complete |
| 5 | Nearby police stations and hospitals | ✅ Complete |
| 6 | Fake incoming call | ✅ Complete |
| 7 | Testing, APK and deployment | ⏳ Pending |

### Prerequisites

- Node.js 22+ and npm
- MongoDB (local instance or MongoDB Atlas connection string)
- Android Studio with an Android emulator, or a physical Android device
- Expo Go for quick UI checks, or a development build for native modules

### 1. Backend

```bash
cd backend
cp .env.example .env     # Windows: copy .env.example .env
npm install
npm run dev              # http://localhost:4000
```

Edit `backend/.env`:

- `MONGODB_URI` – local `mongodb://127.0.0.1:27017/women-safety` or an Atlas URI.
- `JWT_SECRET` – a random secret of at least 32 characters.
- `CORS_ORIGINS` – comma-separated allowed origins; use `*` only for local development.

Useful commands: `npm run build`, `npm start`, `npm test`, `npm run typecheck`.

### 2. Mobile app

```bash
cd mobile
cp .env.example .env     # Windows: copy .env.example .env
npm install
npx expo run:android     # development build on emulator/device
# or: npm start          # Metro bundler
```

Set `EXPO_PUBLIC_API_URL` in `mobile/.env`:

- Android emulator: `http://10.0.2.2:4000/api`
- Physical device: `http://<computer-LAN-IP>:4000/api` (same Wi-Fi as the backend)

Type-check the app with `npm run typecheck`.

SOS, live location, and fake call use `expo-location`, `expo-audio`, and `expo-image-picker`.
These are native modules, so rebuild the development app after pulling these changes:

```bash
npx expo run:android
```

Nearby facilities use the Google Places API (New) through the backend. Map images are proxied by
the backend so the key never reaches the app. When **Static Maps API** is enabled for
`GOOGLE_MAPS_API_KEY`, Google renders the map; otherwise the backend assembles a cached
OpenStreetMap image with attribution, so maps work without that API. Enable **Places API (New)**
for nearby search.

Live updates use Socket.IO. An SOS also sends a push notification, so contacts are alerted while
SheSafe is closed. There is no SMS fallback. A person receives alerts only when they have a SheSafe
account whose phone number exactly matches a saved emergency contact. Alerts are shown on their
Home screen while connected, and active shared emergencies are fetched again when the app opens
or the socket reconnects.

#### Setting up push notifications (needed once)

1. In the [Firebase console](https://console.firebase.google.com), create a project and add an
   Android app with the package name `com.shesafe.app`.
2. Download `google-services.json` into `mobile/`. `app.config.js` picks it up. For EAS builds, add
   it as a file variable named `GOOGLE_SERVICES_JSON` instead, unless the file is committed.
3. In Firebase, open Project settings > Service accounts and generate a private key. Never commit it.
4. In `mobile/`, run `npx eas-cli credentials`, choose Android, and upload that key as the FCM V1
   service account key.
5. Build and install the app again. Home shows "SOS alerts are off" if something is missing, and
   the backend logs any error from Expo, such as `InvalidCredentials`.

#### Losing connection, trips and dead zones

- If the phone loses internet, the app says so and keeps recording SOS locations. They are uploaded
  after reconnecting. Contacts see "Connection lost" with the last known location and its time.
- **Share my trip** lets contacts see the latest location for up to 12 hours without an SOS.
- The app warns before known dead zones. These come from anonymous reports by users and, optionally,
  from cell tower data.
- SOS and trip sharing continue while the phone is locked or another app is open, with an ongoing
  Android notification. They stop if SheSafe is closed from the recent apps list. Dead-zone warnings
  work only while SheSafe is on screen.
- **No network here** on Home marks the current 550 m square, so the app warns that person before they
  return. Others are only warned once 3 people have reported the same square.
- An SOS pressed while offline is not sent.

`expo-network` and `expo-sqlite` are native modules, so build the development app again.

To add cell tower data, download the country files from [OpenCelliD](https://opencellid.org) (India is
404 and 405), then import all of them in one run. Repeat about once a month. Check its current licence
first; the app shows the credit in Profile.

```bash
cd backend
npm run import:towers -- 404.csv.gz 405.csv.gz
```

### 3. Monorepo commands

From the repository root:

```bash
npm run dev:backend   # start the API
npm run dev:mobile    # start Metro
npm test              # backend and mobile tests
npm run typecheck     # type-check backend and mobile
```

API reference: [docs/API.md](docs/API.md)

The remainder of this document is the product specification used to build the app phase by phase.

## 1. Project Overview

Build a Women Safety Android application that helps users respond to emergency situations through manual SOS activation, live location sharing, trusted emergency contacts, nearby police and hospital information, and a fake-call feature.

The application must have a secure backend, persistent database, and a clean, modern mobile interface.

## 2. Final Technology Stack

### Mobile Application

- React Native
- Expo
- TypeScript
- Expo Router
- Zustand for state management
- Axios for API requests
- React Native Gesture Handler
- React Native Reanimated
- Expo Secure Store for authentication token storage
- Expo Location for GPS and location tracking
- Google Maps SDK / Google Places API

### Backend

- Node.js
- Express.js
- TypeScript
- MongoDB
- Mongoose ODM
- JWT authentication
- bcrypt for password hashing
- Zod for request validation
- Socket.IO for real-time communication
- Helmet and rate limiting for security

### Development

- Android as the target platform
- Expo development build for native functionality
- Git and GitHub for version control

## 3. Application Features

### Feature 1: User Authentication and Registration

This must be implemented first.

Registration:

- Full name
- Email address
- Phone number
- Password
- Confirm password

Login:

- Email and password
- JWT-based authentication
- Secure token storage
- Logout functionality
- Protected application screens

Additional requirements:

- Hash passwords using bcrypt.
- Validate all registration and login inputs.
- Prevent duplicate email registrations.
- Maintain user sessions securely.
- Provide profile and account management.

### Feature 2: Emergency Contact Management

Users can manage up to five trusted emergency contacts.

Functionalities:

- Add a contact.
- Edit contact details.
- Delete a contact.
- Set contact priority.
- Display saved contacts.
- Validate phone numbers.

Only authorized contacts should be able to access the user's emergency information and location.

### Feature 3: Manual SOS Emergency Button

Create a prominent SOS button on the home screen.

Expected behavior:

1. User presses and holds the SOS button for approximately three seconds.
2. Releasing early cancels the activation.
3. Once activated, the alert is sent at once, with a recent location if the phone has one.
4. An emergency session is created on the backend without waiting for GPS or permission.
5. Connected and authorized emergency contacts receive an alert through Socket.IO.
6. Live location tracking starts.
7. The application displays an active emergency screen.
8. The user can manually resolve the emergency.

Important:

- Do not implement automatic emergency escalation.
- Do not automatically call the police.
- Do not add an emergency countdown.
- Never claim an alert was delivered before receiving confirmation from the backend.

### Feature 4: Live Location Sharing

During an active emergency, share the user's live GPS location with authorized emergency contacts.

Functionalities:

- Obtain latitude and longitude.
- Include GPS accuracy and timestamp.
- Initially update location approximately every 10 seconds, subject to Android background restrictions.
- Store location history in MongoDB.
- Broadcast updates using Socket.IO.
- Display the user's live location on the guardian's map.
- Show the last updated timestamp.
- Stop location tracking when the emergency is resolved.

Handle:

- Location permission denial.
- GPS disabled.
- Internet disconnection.
- Socket reconnection.
- Background location restrictions.

### Feature 5: Nearby Police Stations and Hospitals

Display nearby emergency facilities using Google Places API.

Show:

- Police stations.
- Hospitals.
- Emergency facilities where available.

For each result, display:

- Name.
- Address.
- Distance.
- Phone number, if available.
- Navigation option.
- Map marker.

API keys must be secured and restricted appropriately.

### Feature 6: Fake Incoming Call

Allow users to simulate an incoming phone call when they feel uncomfortable in a situation.

Functionalities:

- Configure caller name.
- Configure caller photo.
- Set a delay before the call.
- Configure ringtone.
- Display a realistic incoming-call screen.
- Accept or decline the simulated call.

This must be an in-app simulated call, not an actual cellular call or caller-ID spoofing.

## 4. Project Architecture

Use a monorepo structure:

```text
women-safety/
├── mobile/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login.tsx
│   │   │   └── register.tsx
│   │   ├── (tabs)/
│   │   │   ├── index.tsx
│   │   │   ├── safety.tsx
│   │   │   └── profile.tsx
│   │   ├── emergency/
│   │   │   └── active.tsx
│   │   └── _layout.tsx
│   ├── src/
│   │   ├── components/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── store/
│   │   ├── types/
│   │   ├── utils/
│   │   └── constants/
│   └── assets/
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── contacts/
│   │   │   ├── emergency/
│   │   │   ├── location/
│   │   │   └── police/
│   │   ├── middleware/
│   │   ├── sockets/
│   │   ├── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── prisma/
│   │   └── (remove - not required)
│   └── tests/
│
├── docs/
├── .gitignore
└── README.md
```

Use Mongoose models and schemas. Do not use Prisma or PostgreSQL.

## 5. MongoDB Database Design

Use MongoDB with Mongoose.

### User Model

- name
- email (unique)
- phone
- passwordHash
- createdAt
- updatedAt

### EmergencyContact Model

- userId (reference to User)
- name
- phone
- priority
- createdAt
- updatedAt

### EmergencySession Model

- userId
- status (active/resolved)
- startedAt
- resolvedAt
- lastLatitude
- lastLongitude

### LocationHistory Model

- emergencySessionId
- latitude
- longitude
- accuracy
- recordedAt

### Device Model

- userId
- deviceName
- socketConnectionStatus
- lastConnectedAt

Use appropriate indexes, references, validation, and timestamps.

## 6. Backend API Routes

### Authentication

- POST `/api/auth/register`
- POST `/api/auth/login`
- POST `/api/auth/logout`
- GET `/api/auth/me`

### Emergency Contacts

- GET `/api/contacts`
- POST `/api/contacts`
- PUT `/api/contacts/:id`
- DELETE `/api/contacts/:id`

### Emergency

- POST `/api/emergency`
- GET `/api/emergency/active`
- GET `/api/emergency/:id`
- PATCH `/api/emergency/:id/resolve`

### Location

- POST `/api/location/update`
- GET `/api/emergency/:id/location-history`

### Nearby Facilities

- GET `/api/police/nearby`
- GET `/api/hospitals/nearby`

All protected routes must verify JWT authentication and resource ownership.

## 7. Socket.IO Events

Client to server:

- `emergency:join`
- `emergency:leave`
- `emergency:location-update`

Server to client:

- `emergency:created`
- `emergency:alert`
- `emergency:location-updated`
- `emergency:resolved`

Requirements:

- Authenticate socket connections.
- Validate room membership.
- Allow only authorized emergency contacts to join an emergency room.
- Persist emergency sessions and location data in MongoDB.
- Handle disconnected clients and reconnection.

**Important communication limitation:** Socket.IO delivers alerts only while the receiving application is connected, so an SOS also sends a push notification. Push delivery is not guaranteed and there is no SMS fallback: do not claim that a contact has received an alert. Persist emergency information so it can be retrieved when the guardian reconnects.

## 8. Development Plan and Implementation Order

Follow this sequence strictly. Do not skip phases.

### Phase 1: Project Setup and Authentication

- Initialize the monorepo.
- Create the Expo React Native application.
- Configure the Express TypeScript backend.
- Set up MongoDB Atlas or a local MongoDB instance.
- Configure Mongoose.
- Implement registration and login.
- Implement JWT authentication and bcrypt password hashing.
- Implement protected routes.
- Create login, registration, and profile screens.
- Connect the mobile application to the backend.

### Phase 2: Emergency Contact Management

- Create the Mongoose contact model.
- Implement contact CRUD APIs.
- Build the emergency contact management screens.
- Implement validation and ownership checks.
- Connect the frontend to the backend.

### Phase 3: Manual SOS System

- Build the SOS button.
- Implement three-second long-press activation.
- Create emergency sessions in MongoDB.
- Implement the active emergency screen.
- Notify connected authorized contacts using Socket.IO.
- Implement manual emergency resolution.

### Phase 4: Live Location Sharing

- Implement GPS permissions.
- Obtain the user's location.
- Implement location updates.
- Store location history in MongoDB.
- Implement Socket.IO location broadcasting.
- Build the guardian location screen.
- Implement reconnect handling and tracking cleanup.

### Phase 5: Nearby Police Stations and Hospitals

- Integrate Google Places API.
- Implement nearby police station search.
- Implement nearby hospital search.
- Display results on a map.
- Add distance, address, and navigation functionality.

### Phase 6: Fake Call

- Build fake-call configuration.
- Implement configurable caller details.
- Implement delayed incoming-call simulation.
- Build the incoming-call interface.
- Add accept and decline functionality.

### Phase 7: Testing and Deployment

- Test registration and authentication.
- Test contact management.
- Test SOS activation and resolution.
- Test real-time location sharing.
- Test Socket.IO reconnection.
- Test Google Maps and Places integration.
- Test fake-call behavior.
- Test on physical Android devices.
- Fix bugs and optimize performance.
- Prepare the Android APK.

## 9. Security Requirements

- JWT authentication.
- bcrypt password hashing.
- Zod request validation.
- Helmet security headers.
- Rate limiting.
- Restricted CORS.
- Protected API routes.
- User ownership checks.
- Authenticated Socket.IO connections.
- Emergency room authorization.
- Secure environment variables.
- No hardcoded secrets.
- Protect sensitive location information.
- Restrict access to emergency sessions.
- Apply appropriate data retention policies.

## 10. UI/UX Requirements

Create a modern, attractive, simple, and accessible Android interface.

Suggested design:

- Primary color: Deep red.
- Secondary color: Dark navy.
- Background: White or light grey.
- Emergency button: Large, prominent red circular button.
- Use clean typography.
- Use consistent spacing and rounded cards.
- Add loading, error, empty, and success states.
- Include confirmation dialogs for important actions.
- Ensure responsive layouts.
- neon colors
  The home screen should prioritize the SOS button and provide easy access to emergency contacts, nearby facilities, and fake-call functionality.

## 11. Coding Agent Instructions

1. Implement the project in the exact phase order described above.
2. Authentication and registration must be completed first.
3. Use MongoDB and Mongoose throughout the backend.
4. Do not introduce PostgreSQL or Prisma.
5. Do not implement AI, machine learning, audio processing, or sound classification.
6. Do not add voice keyword detection.
7. Send push notifications only for an SOS, through Expo, and never include a location in them.
8. Do not add SMS fallback or offline emergency alert functionality. Approved exception: offline
   detection, last known location, trip sharing and dead-zone warnings, as described in
   `docs/superpowers/specs/2026-12-20-dead-zones-and-last-location-design.md`.
9. Do not add automatic emergency escalation or countdowns.
10. Do not introduce additional features without approval.
11. Keep the existing working functionality intact when modifying code.
12. Use reusable components and maintain a clean folder structure.
13. Implement proper error handling and input validation.
14. Never use dummy data in production API integrations.
15. Maintain clear documentation and setup instructions.
16. After each phase, test the implementation before proceeding to the next phase.
17. Do not leave incomplete placeholder implementations while claiming a feature is complete.

## 12. Final Deliverables

- Complete React Native Android application.
- Complete Node.js and Express TypeScript backend.
- MongoDB database integration using Mongoose.
- Authentication and registration system.
- Emergency contact management.
- Manual SOS functionality.
- Live location sharing.
- Nearby police and hospital information.
- Fake incoming-call functionality.
- API documentation.
- Environment configuration example.
- README with setup and deployment instructions.
- Tested Android APK.
