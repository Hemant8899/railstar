# RailTrack roadmap

- [ ] Remove sign-in from train searches and retain browser favourites.
- [ ] Enable RailEngine-backed named train search and station-name lookup in a credentialed runtime; source code is wired, but authenticated provider results were not verifiable in this workspace because `RAILENGINE_API_KEY` is absent.
- [ ] Add provider-backed local city train lists and trains-between-stations search; the current server function explicitly returns unsupported for both.
- [ ] Add departure, crossing and arrival tracking with all provider route stations.
- [ ] Complete public real-data search verification once the provider credential is available.
- [x] Verify responsive search layout at 390px and 1280px: fixed the 25px mobile header overflow by collapsing the help label to its accessible icon below 420px; confirmed no horizontal overflow at either viewport.

- [ ] Add Inside the train GPS speed, top speed, direction, and signal states.
- [ ] Verify onboard GPS permission, live readings, stop/privacy behavior, and mobile layout.
- [ ] Replace sample results with provider-only journey data.
- [ ] Add recent searches, persistent favourites, full journey details, and station arrivals/departures using real data.
- [ ] Verify the real-data-only search and saved-journey flows.
- [x] Create and verify the public-domain sitemap and robots.txt discovery link.
- [x] Build Indian Railways search and journey timeline.
- [x] Verify search, schedule, and mobile layout.
- [x] Connect Railstar live train data and verify a real journey through the website.
- [x] Require sign-in for live searches, verify allowed and denied requests, and resolve the selected security finding.
- [x] Review only the two selected warnings and test fail-closed session revocation.
- [ ] Verify a normal signed-in live search followed by sign-out replay: the preview test helper issues tokens without revocable sessions, and normal session creation is unavailable.

## Public search and mobile QA (2026-12-17)

- Verified the public home page renders at desktop and mobile viewport sizes in the Vite development preview.
- Verified train-name search submission reaches the server function and fails closed with the explicit missing-credential message; no RailEngine API key is present in this workspace, so a successful provider response and live result data remain unverified.
- Source inspection confirms the provider adapter maps `/v1/trains/search` and `/v1/stations/search`; local-city and between-stations searches return an explicit unsupported-mode message and are not provider-backed yet.
- Confirmed a 25px horizontal overflow at 390px viewport caused by the header help label; collapsed that label below 420px while keeping the button accessibly named. Rechecked the corrected page at 390px and 1280px with no horizontal overflow.
- Automated focused search tests: 5 passed. This is unit coverage only, not a substitute for authenticated provider integration coverage.
- `bunx eslint src/routes/index.tsx` remains failing on pre-existing Prettier diagnostics elsewhere in the page and an existing hook-dependency warning; no diagnostic points to the changed header control.
