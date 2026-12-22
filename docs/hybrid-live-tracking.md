# Railstar Hybrid Live Tracking — Foundation

## Goal

Build a RailEngine-independent live-location path for Railstar. This document defines the safe first implementation boundary; it does not claim that live train positions are available until a permitted source is connected.

## Data-source policy

1. **Opt-in passenger GPS**: accept a location only from an authenticated, explicitly opted-in passenger session. The app must show a clear sharing control and explain that location is shared for train tracking. Never collect in the background without a separate OS permission and explicit product consent.
2. **Cell-tower positioning**: do not infer cell tower IDs from a normal mobile browser. Web pages do not expose tower identifiers. Add this source only through a lawful, consented Android integration and a supported carrier/device API; otherwise mark it unavailable.
3. **Railway/official feeds**: use only sources whose terms and permissions allow the intended use. Keep provider, observation time, and provenance with every observation.
4. **Fallback**: preserve last-known data but label it STALE with its age. Never turn timetable estimates, scheduled stops, or a cached position into LIVE.

## Normalized observation

Every accepted observation should include:
- train number and service date (Asia/Kolkata)
- latitude, longitude, accuracy in metres
- observedAt (device observation time) and receivedAt (server receipt time)
- source (PASSENGER_GPS, OFFICIAL_FEED, later CELL_TOWER)
- consent/session reference and validation result
- optional speed and heading only when supplied by the device/source

Reject invalid coordinates, impossible accuracy, timestamps too far in the future, replayed observations, and observations outside the train's plausible route corridor. Do not trust client timestamps alone.

## Suggested API contract

- POST /v1/observations: authenticated, rate-limited opt-in GPS submission.
- GET /v1/trains/:number/live?date=YYYY-MM-DD: return the freshest validated observation, source, observedAt, ageSeconds, confidence, and freshness (LIVE, RECENT, STALE, UNAVAILABLE).
- GET /health: service health only; never expose secrets or raw passenger data.

## Freshness and aggregation

- LIVE: validated observation age <= 60 seconds.
- RECENT: age <= 5 minutes.
- STALE: older than 5 minutes; show last-reported time and do not show a LIVE badge.
- UNAVAILABLE: no validated observation.
- Multiple passenger reports should be clustered by train, time window, and spatial proximity. A single report is low confidence; agreement among independent reports raises confidence. Deduplicate sessions and apply per-session/device rate limits.
- Never derive ON TIME from a missing delay field or from location alone.

## Privacy and security requirements

- Explicit opt-in, easy opt-out, and clear disclosure before collection.
- Minimize retention; retain raw precise passenger coordinates only as long as needed for validation/aggregation, then delete or coarsen them under a documented retention policy.
- Do not expose reporter identity, device identifiers, or exact raw reporter coordinates to other passengers.
- Require authenticated submissions, server-side validation, replay protection, per-session rate limits, and abuse reporting.
- Store API credentials only as server-side secrets. Do not place service secrets in the website bundle or Android app.

## Delivery phases

1. Foundation and API contract (this PR): privacy boundaries, freshness rules, and source limitations.
2. Backend implementation (this PR): Cloudflare Worker with Supabase-backed authenticated ingest, basic coordinate/time validation, privacy-reduced public reads, confidence labels, and health endpoint. Deployment is not performed by this PR.
3. Android integration: add explicit opt-in GPS sharing and a clear off switch. A web-only visitor cannot provide reliable background GPS.
4. Railstar integration: consume the new endpoint as a separate source; keep the current provider optional until the new source is proven reliable.
5. Hardening: add route-corridor validation, stronger per-session abuse controls, retention cleanup, and multi-source validation before broad public use.
6. Cell tower: investigate only after a supported, permissioned Android source is available. Do not promise tower-based tracking before then.

## Deployment boundary

This PR adds a standalone Worker project under `services/hybrid-tracking`; it does not change the production website, current provider integration, or any existing Worker. Before deployment, run `services/hybrid-tracking/schema.sql` in Supabase, configure the three Worker secrets, and set the Cloudflare Worker root directory to `services/hybrid-tracking`. Backend deployment and production integration must be reviewed and approved separately.

## Implementation limitations

The first backend accepts only authenticated passenger GPS reports. It does not yet prove that a reporter is physically aboard the named train, validate a route corridor, or provide official railway telemetry. A single report is LOW confidence; the public API rounds coordinates and never exposes reporter identity. Treat results as community reports until Android consent UX and validation hardening are complete.
