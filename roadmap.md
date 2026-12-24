# Railstar roadmap

## Data providers and live status

- [x] Public train-name, station and between-stations search uses direct browser requests to Loko.
- [x] Live-status requests use the Vercel server-side proxy and the token-protected NTES adapter.
- [x] Keep the NTES bearer token server-only; never expose it to the browser.
- [ ] Verify train-name search, station lookup and between-stations results in a real mobile browser session.
- [ ] Verify NTES live status, route mapping, IST timestamps, freshness and station crossing against multiple real train responses.
- [ ] Confirm CRIS/NTES authorization and provider terms before public or revenue-generating use of the unofficial client.
- [ ] Keep timetable-only runs visibly separate from confirmed live positions.

## App experience

- [x] Build the Indian Railways search and journey timeline.
- [x] Keep recent searches and saved journeys in browser storage without requiring sign-in.
- [x] Add onboard device-GPS speed, direction and privacy messaging.
- [ ] Verify PWA installation on Android Chrome and iOS Safari.
- [ ] Verify onboard GPS permission, live readings, stop/privacy behavior and mobile layout.
- [ ] Add a genuine signed Android release only when a tested APK and release page are available; do not link users to raw CI pages.

## Quality and operations

- [x] Publish sitemap.xml and robots.txt.
- [x] Run Lint, unit tests and production build on pull requests.
- [ ] Keep production hosting on Vercel; remove obsolete automatic Cloudflare deployment after this review is merged.
- [ ] Verify the production Vercel NTES proxy and upstream availability with a real authenticated train-status request.
- [ ] Add backend integration tests and monitor upstream timeout/rate-limit behavior.
- [ ] Verify responsive layout at 390px and 1280px after each UI change.

## Audit notes

- Train search and live status currently use different upstream providers (Loko and the NTES adapter). Keep the source label accurate.
- The NTES adapter uses an unofficial client. A successful response is not proof of official CRIS authorization, accuracy or commercial-use permission.
- A backend health response confirms application configuration only; it does not prove NTES upstream reachability.
- Do not show an old station position as live after a failed refresh.
- Automatic background refresh remains disabled; refresh is user-triggered.
