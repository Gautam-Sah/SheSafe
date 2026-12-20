# About SheSafe

SheSafe is an Android personal safety app. It lets someone alert trusted contacts, share their live
location, and get help nearby. It also warns them before they enter an area with no network.

> **SheSafe does not replace emergency services.** An alert can be late or fail. In immediate danger,
> call your local emergency number (112 in India).

**Contents:** [Features](#features) · [Account](#account) · [Privacy and security](#privacy-and-security) ·
[Tech stack](#tech-stack) · [Architecture](#architecture) · [Current limits](#current-limits) ·
[Setup needed](#setup-needed)

## Features

| Feature | What it does | Works without internet? |
| --- | --- | --- |
| [SOS alert](#sos-alert) | Alerts trusted contacts and shares live location | No. It can be ended offline |
| [Live location](#live-location) | Shows contacts where the person is during an SOS | Saves locations and sends them later |
| [Share my trip](#share-my-trip) | Shares location without starting an SOS | Must be started online |
| [Last known location](#connection-lost-and-last-known-location) | Shows contacts the last location if the phone goes silent | Yes, that is its purpose |
| [No-network warnings](#no-network-warnings) | Warns before entering an area with no network | Warns while still online |
| [Trusted contacts](#trusted-contacts) | Chooses who gets alerts | No |
| [Nearby help](#nearby-help) | Finds police stations and hospitals | No |
| [Fake call](#fake-call) | Simulates an incoming call as an excuse to leave | Yes |

### SOS alert

- Hold the SOS button for **3 seconds** to start. Letting go early cancels it.
- The alert goes out straight away. It does not wait for GPS or the location permission question, and
  the location follows as soon as it is known.
- Contacts get an alert in the app and, once [push notifications are set up](#setup-needed), a phone
  notification even when SheSafe is closed. Tapping it opens the SOS.
- Notifications contain the person's name but never their location.
- If the server does not answer, the app says the SOS is not confirmed, so the person knows to try
  again or call for help.
- The person ends the SOS from their own phone, and contacts are told. An SOS ended offline is
  reported once the phone is back online.

### Live location

- During an SOS, contacts see the latest location on a map, its time, and recent points.
- They can open the location in Google Maps or call the person with one tap.
- Sharing continues while the phone is locked or another app is open. Android shows a "Sharing your
  location" notification during that time.
- Locations recorded offline are saved on the phone and uploaded after reconnecting.

### Share my trip

- Lets contacts follow a journey without raising an alarm.
- Before it starts, the app lists which contacts will be able to see the trip.
- A trip lasts up to **12 hours**. It can be ended at any time, or extended in its last 30 minutes.
- Contacts see only the latest location, not the route.

### Connection lost and last known location

- The phone checks in with the server about every 5 seconds during an SOS or trip.
- After about **20 seconds** of silence, contacts see **"Connection lost"** with the last location and
  its time. This returns to "Connected" when the phone reconnects.
- On the person's own phone, a banner says when they are offline. With neither mobile data nor Wi-Fi,
  it appears in about 2 seconds.

### No-network warnings

The phone vibrates and shows a warning about **500 m** before a known no-network area, or earlier when
moving fast. SheSafe learns about these areas in four ways:

| Source | When it warns |
| --- | --- |
| **"No network here" button** | The person is warned about areas they marked themselves |
| **Their own phone** | After losing network in the same area on 2 different days |
| **Other users** | After 3 people report the same area within 30 days |
| **Cell tower data** (optional) | Where tower data suggests weak coverage. No data is imported yet |

- Each area is a square about 550 m wide.
- The same area causes at most one warning every 2 hours.
- Marks can be removed on Home while in the area, or all at once in Profile.

### Trusted contacts

- Save up to **5** contacts, each with a name, phone number and priority from 1 to 5. Priority sets
  their order in the list. Everyone is alerted at the same time.
- While adding a contact, the app shows whether that phone number has a SheSafe account.
- Contacts need their own SheSafe account with the **same phone number**. Otherwise they cannot
  receive alerts or see locations.

### Nearby help

- Lists police stations and hospitals around the current location, with a map and distances.
- Opens directions in Google Maps.

### Fake call

- Shows a realistic incoming call screen with a ringtone. No real call is made.
- The caller's name, photo, ringtone (3 choices) and delay (5 seconds to 5 minutes) can be changed.
- A shortcut on Home starts one after 5 seconds.

## Account

- Sign up with a name, email, phone number and password, then edit the profile or change the password
  at any time.
- The app opens without internet if the person is already signed in.
- Deleting the account also deletes its contacts, SOS history, locations and trips from the server.

## Privacy and security

- Only the person and the contacts they saved can see an SOS or trip.
- Trips keep only the latest location. It is deleted when the trip ends, or within 24 hours of last
  contact if the phone goes silent.
- No-network reports do not include a name or exact location, and expire after 30 days. Sharing them
  can be turned off in Profile.
- Passwords are stored hashed, and repeated failed sign-ins are limited.

## Tech stack

### Mobile app (`mobile/`)

| Purpose | Technology |
| --- | --- |
| App framework | React Native 0.88, React 19, Expo SDK 58 |
| Language | TypeScript 6 |
| Screens and navigation | Expo Router |
| App state | Zustand |
| Server requests | Axios |
| Live updates | Socket.IO client |
| Location, also while locked | expo-location, expo-task-manager |
| Offline storage | expo-sqlite |
| Sign-in token storage | expo-secure-store |
| Connection detection | expo-network, plus a regular check that the server answers |
| Push notifications | expo-notifications |
| Fake call sound and photo | expo-audio, expo-image-picker |

### Backend (`backend/`)

| Purpose | Technology |
| --- | --- |
| Server | Node.js 22+, Express 5 |
| Language | TypeScript 5.9 |
| Database | MongoDB with Mongoose 9 |
| Live updates | Socket.IO 4 |
| Sign-in | JSON Web Tokens, bcrypt password hashing |
| Input checks | Zod |
| Protection | Helmet, express-rate-limit |
| Map images | Google Static Maps, or OpenStreetMap assembled with sharp |

### Outside services and tools

| Purpose | Technology |
| --- | --- |
| Police stations and hospitals | Google Places API |
| Push delivery | Expo Push Service and Firebase Cloud Messaging |
| Cell tower data (optional) | OpenCelliD |
| App builds | EAS Build |
| Tests | Vitest, Supertest, in-memory MongoDB |

## Architecture

```mermaid
flowchart LR
    subgraph phones [Android phones]
        P[Person's app]
        C[Contact's app]
    end

    subgraph server [Backend]
        API[Express REST API]
        WS[Socket.IO]
        S[Shared services<br/>SOS, trips, presence, zones]
    end

    DB[(MongoDB)]
    G[Google Maps and Places]
    X[Expo Push and Firebase]

    P -->|requests| API
    P <-->|live check-ins| WS
    C -->|requests| API
    WS -->|live alerts and locations| C
    API --> S
    WS <--> S
    S --> DB
    API --> G
    S --> X
    X -->|alert when the app is closed| C
```

The app never talks to Google directly for places or map images. The backend does, so the API key stays
private.

### What happens during an SOS

```mermaid
sequenceDiagram
    participant P as Person's app
    participant B as Backend
    participant D as MongoDB
    participant C as Contact's app

    P->>B: Start SOS, with a recent location if known
    B->>D: Save the SOS
    B-->>C: Live alert and push notification
    loop Every 5 seconds or so
        P->>B: Still here, with the latest location
        B->>D: Save last seen and last location
        B-->>C: Update the live view
    end
    Note over P,B: The phone loses network
    P->>P: Save locations on the phone
    B-->>C: After 20 seconds: Connection lost, with the last location
    Note over P,B: The network returns
    P->>B: Upload saved locations
    B-->>C: Connected again
    P->>B: End SOS
    B-->>C: SOS has ended
```

### Key design choices

| Choice | Why |
| --- | --- |
| The server decides who is connected, from when it last heard from each phone | A phone without network cannot report that it is offline |
| SOS alerts go out before GPS is ready | Waiting for a location could delay or block the call for help |
| Locations are saved on the phone before they are sent | Losing the connection does not lose the route. The newest 2,000 are kept |
| Check-ins use the live socket on screen, and ordinary requests while locked | Android pauses the socket in the background |
| SOS and trip requests have their own limit for each account | Other people or other app activity cannot use it up |
| No-network areas are stored as map squares with one-way codes | People can be counted without storing who reported what |

### Project structure

```text
SheSafe/
├── about.md              This file
├── readme.md             Setup guide and project requirements
├── docs/API.md           API and live event reference
├── mobile/
│   ├── app/              Screens, one file per route
│   ├── src/
│   │   ├── components/   Reusable interface parts
│   │   ├── store/        App state: sign-in, SOS, trips, network, zones
│   │   ├── services/     Server requests, location, sockets
│   │   ├── storage/      Data saved on the phone
│   │   └── lib/          Plain logic: offline queue, warnings, map squares
│   └── tests/
└── backend/
    ├── src/
    │   ├── modules/      One folder per feature, such as emergency, trips, zones and push
    │   ├── models/       Database collections
    │   ├── sockets/      Live updates
    │   ├── middleware/   Sign-in checks, input checks, request limits
    │   └── scripts/      Cell tower import
    └── tests/
```

### Data stored on the server

| Collection | Holds |
| --- | --- |
| Users | Name, email, phone number, hashed password |
| Emergency contacts | Each person's trusted contacts |
| Emergency sessions | Each SOS: start, end, last location, last seen |
| Location history | Points recorded during an SOS |
| Trip sessions | The current trip and its latest location only |
| Devices and push tokens | Connection status, and where to send alerts |
| Zone reports | Anonymous no-network reports, deleted after 30 days |
| Tower tiles | Coverage estimated from cell tower data |

## Current limits

- **An SOS pressed without internet is not sent.** There is no SMS backup.
- **Phone numbers are not verified.** Someone could register with a contact's number and see what that
  contact sees. This must be fixed before a public release.
- Sharing stops if SheSafe is swiped away from the recent apps list. Some phones may also stop it to
  save battery.
- No-network warnings only work while SheSafe is open on screen.
- People must sign in again after 7 days.
- The newest features have automated tests but still need full testing on real phones.

## Setup needed

| Feature | What it needs |
| --- | --- |
| Alerts while SheSafe is closed | Firebase setup and a SheSafe build. Does not work in Expo Go |
| Sharing while the phone is locked | A SheSafe build. Does not work in Expo Go |
| Nearby help | A Google Places API key on the server |
| Cell tower warnings | An import of tower data on the server |

See the [readme](readme.md) for setup steps and the [API reference](docs/API.md) for every endpoint and
live event.
