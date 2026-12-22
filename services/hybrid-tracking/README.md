# Railstar Hybrid Live Tracking API

Standalone Cloudflare Worker for opt-in passenger GPS observations. It does not replace RailEngine yet and does not claim official train telemetry. Supabase stores observations and verifies Supabase Auth sessions.

## Endpoints
- \`GET /health\` — service status.
- \`POST /v1/observations\` — authenticated, explicit-consent GPS submission.
- \`GET /v1/trains/{5-digit-number}/live?date=YYYY-MM-DD\` — public, privacy-reduced community position.

Freshness: LIVE up to 60 seconds, RECENT up to 5 minutes, STALE thereafter, or UNAVAILABLE. One report is LOW confidence; three or more nearby reports are MEDIUM confidence. Public coordinates are rounded to three decimal places and reporter IDs are never returned. Route-corridor validation and stronger abuse scoring remain follow-up work; the API warns that reports are community observations.

## Database
Run \`schema.sql\` once in the Supabase SQL Editor. The table is private to the service role; browser clients cannot read or write it directly.

## Cloudflare deployment
Set Worker root directory to \`services/hybrid-tracking\` and deploy with:

\`\`\`sh
npx wrangler deploy
\`\`\`

Configure these Worker secrets (never commit values): \`SUPABASE_URL\`, \`SUPABASE_ANON_KEY\`, \`SUPABASE_SERVICE_ROLE_KEY\`. The default CORS allowlist contains \`https://railstar.vercel.app\`; add preview origins only when needed via \`ALLOWED_ORIGINS\`.

Enable Supabase Anonymous Sign-Ins in Authentication settings for no-password passenger sessions. The Android app must request OS location permission and show clear, revocable GPS-sharing consent before sending observations. Do not request background location in the first release.

## Example submission
\`\`\`http
POST /v1/observations
Authorization: Bearer <Supabase user access token>
Content-Type: application/json

{
  "trainNumber": "12951",
  "serviceDate": "2026-12-22",
  "latitude": 19.076,
  "longitude": 72.8777,
  "accuracyMeters": 18,
  "observedAt": "2026-12-22T08:20:00.000Z",
  "consent": true
}
\`\`\`

Never send sample coordinates to production. The passenger must actually be on the train and actively opt in.

## Boundaries
- No cell-tower IDs are collected; ordinary browsers do not expose them.
- No PNR, passenger name, phone number, or reporter ID is returned publicly.
- No timetable-derived position is labelled live.
- Keep the current provider until this service has real, validated coverage.
- This PR does not deploy the Worker or change the production website.
