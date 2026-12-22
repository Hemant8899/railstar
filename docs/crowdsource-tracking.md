# Railstar Crowdsource Live Tracking

## Goal

Provide one shared live-location backend for the Railstar website and native Android app. This system is independent of NTES and third-party live-train APIs. It only reports community-observed positions when opted-in participants are actually sharing location; it must never fabricate a live position when there are no fresh observations.

## Current repository facts

- The website is a TanStack Start app and already uses the linked Supabase project.
- The Android app is a native Kotlin app (not a WebView). It already requests foreground location permission and displays GPS speed locally.
- The Android app currently does not submit passenger location observations to a shared tracking service.
- The linked Supabase project currently has the existing timetable tables only; crowd-tracking tables are not present.
- Lovable owns database schema changes in this repository. Do not hand-edit `supabase/migrations/` or `drizzle/`; request schema changes through Lovable.

## Data flow

1. A user explicitly selects a train and taps **Share train location**.
2. Android requests/uses foreground location permission. Sharing is visibly active and can be stopped at any time.
3. The app sends a short-lived observation to the Railstar server over HTTPS. It sends a random per-install participant ID, not a name, phone number, IMEI, SIM number, or account identity.
4. The server validates the train number, coordinates, accuracy, timestamp, rate, and participant token; rejects impossible jumps and stale/future timestamps.
5. The server stores observations with a short retention period and updates a per-train aggregate only when enough independent participants agree.
6. Website and Android clients read the same aggregate endpoint and subscribe/poll for updates.

## Cell information limits

- GPS is the primary position source.
- Android may provide serving-cell information through `TelephonyManager.getAllCellInfo()`, subject to Android version, device vendor, permissions, radio state, and OS throttling.
- Cell data is supplementary metadata only. Do not assume that a Cell ID is a latitude/longitude. A tower-coordinate lookup database is not bundled or guaranteed.
- Never infer a precise position from a single Cell ID. If no trusted tower coordinate source exists, store only a privacy-preserving hashed cell fingerprint / radio metadata and use it as a consistency signal alongside GPS.
- The app must continue working when cell information is unavailable or permission is denied.

## Suggested schema (Lovable-managed)

### `train_location_observations`

- `id uuid primary key default gen_random_uuid()`
- `train_number text not null` (five digits)
- `participant_id_hash text not null` (random app-install ID hashed server-side)
- `latitude double precision not null`
- `longitude double precision not null`
- `accuracy_m double precision not null`
- `speed_mps double precision null`
- `heading_deg double precision null`
- `cell_fingerprint text null`
- `observed_at timestamptz not null`
- `received_at timestamptz not null default now()`
- indexes on `(train_number, observed_at desc)` and `(participant_id_hash, observed_at desc)`
- retention: delete raw observations after 24 hours (or shorter if product policy requires).

### `train_live_aggregates`

- `train_number text primary key`
- `latitude double precision not null`
- `longitude double precision not null`
- `speed_kmh double precision null`
- `heading_deg double precision null`
- `confidence text not null` (low / medium / high)
- `participant_count integer not null`
- `last_observed_at timestamptz not null`
- `updated_at timestamptz not null default now()`

### Security

- Enable RLS on both tables.
- Do not allow public direct inserts into raw observations.
- Ingestion must go through a server endpoint that validates and rate-limits submissions.
- Public clients may read only fresh aggregate rows (not raw observations or participant identifiers).
- Keep Supabase service-role credentials server-side only.
- Never expose precise participant trails or cell fingerprints to other users.
- Provide clear consent text, a visible sharing indicator, and a stop-sharing control.
- Do not enable background collection in the first release; foreground-only sharing is the initial safe baseline.

## API contract

### `POST /api/tracking/observations`

Request:
```json
{
  "trainNumber": "12951",
  "participantId": "random-install-scoped-id",
  "latitude": 19.076,
  "longitude": 72.8777,
  "accuracyM": 18,
  "speedMps": 21.5,
  "headingDeg": 42,
  "cellFingerprint": "optional-hash",
  "observedAt": "2026-12-22T06:30:00+05:30"
}
```

The server must derive a participant hash, validate bounds and freshness, enforce per-participant rate limits, and return an accepted/rejected result without echoing sensitive cell data.

### `GET /api/tracking/trains/:trainNumber`

Returns only a fresh aggregate:
```json
{
  "trainNumber": "12951",
  "source": "community",
  "isLive": true,
  "latitude": 19.076,
  "longitude": 72.8777,
  "speedKmh": 77.4,
  "confidence": "medium",
  "participantCount": 3,
  "lastObservedAt": "2026-12-22T06:30:00+05:30"
}
```

If no sufficiently fresh observation exists, return `isLive: false` and a clear `NO_COMMUNITY_OBSERVATIONS` status. Do not show schedule-derived or simulated values as live.

## Aggregation rules

- Initially require at least 2 independent participants for a public live aggregate.
- Reject low-accuracy GPS fixes (initial threshold 100 m; tune with real tests).
- Reject impossible speed / distance jumps and stale reports.
- Use a robust median/cluster approach rather than trusting the newest single point.
- Mark data stale after 3 minutes without a fresh accepted observation.
- Estimate speed only from sequential trusted observations; otherwise return null.
- A route/station snap may be added later only when verified route geometry exists.

## Rollout

1. Lovable creates the two tables, indexes, RLS policies, and a server-only ingestion function.
2. Implement and test the shared server endpoints.
3. Add opt-in foreground GPS and optional cell metadata collection to the native Kotlin app.
4. Add a website **Share train location** entry point for browsers that support geolocation.
5. Add the public aggregate display with explicit **Community reported** and freshness labels.
6. Test on multiple phones and real journeys before enabling broadly.

## Acceptance criteria

- Website and Android read the same API and aggregate.
- No NTES or external live-train API is called by this feature.
- No location is shown as live without fresh, validated community observations.
- Users can stop sharing immediately.
- Public endpoints never expose raw observations, participant IDs, or cell fingerprints.
- Build, lint, and automated tests pass before merge.
