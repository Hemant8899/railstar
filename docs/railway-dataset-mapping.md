# Railway dataset evaluation and Railstar field mapping

## Candidate source

- Repository: https://github.com/prasenjit-27/Indian-Railway-Data
- Files: `stations.json` (~1.9 MB) and `trains.json` (~96.6 MB)
- Declared license: MIT (retain the license notice when redistributing).
- The source repository currently has a single initial dataset commit. Treat the data as an unverified snapshot, not an authoritative or continuously maintained feed.

## Railstar mapping

| Source field | Railstar destination | Rule |
| --- | --- | --- |
| `trainNumber` | `Train.number` / `railstarSchema.trainNumber` | Keep as a string; preserve leading zeroes. |
| `trainName` | `Train.name` / `trainName` | Keep source spelling; normalize only for search. |
| `type` | `Train.category` / `train.type` | Keep source type; display labels can be mapped separately. |
| `source.name` | `Train.from` / `train.source.name` | Use source name. |
| `destination.name` | `Train.to` / `train.destination.name` | Use destination name. |
| `overallDistanceKm` | `Train.distance` / `train.distance` | Numeric kilometres. |
| `completeOrderedRoute[].sequence` | `route[].sequence` | Preserve ordered stop sequence. |
| `completeOrderedRoute[].stationCode` | `route[].stationCode` / `Station.code` | Uppercase station code. |
| `completeOrderedRoute[].stationName` | `route[].stationName` / `Station.name` | Source station name. |
| `completeOrderedRoute[].arrivalTime` | `route[].scheduledArrival` / `Station.arrival` | Convert `HH:mm:ss` to `HH:mm`; null becomes absent/—. |
| `completeOrderedRoute[].departureTime` | `route[].scheduledDeparture` / `Station.departure` | Convert `HH:mm:ss` to `HH:mm`; null becomes absent/—. |
| `completeOrderedRoute[].journeyDay` | `route[].arrivalDay` and `departureDay` | Copy to both only as a timetable day marker. |
| `completeOrderedRoute[].distance` | `route[].distance` / `Station.distance` | Cumulative kilometres from origin. |
| `runningDays` | `Train.runningDays` | Convert enabled weekday keys to a weekday string array. |
| `stations[].code/name/state/zone/address/coordinates` | Station directory table (to be designed) | Keep station metadata separate from train route stops. |

## Do not fabricate live fields

This dataset is a static timetable/directory source. It does **not** supply a current train location, current delay, actual arrival/departure, platform, live timestamp, live status, GPS coordinates for a train, or disruption feed.

For records created from this source:
- Do not set `isLive: true`.
- Do not set `status: "running"` or `delayMinutes: 0` as if verified.
- Do not invent `startDate`, `lastUpdatedAt`, platform, actual times, or current location.
- Mark the source as scheduled/static and expose the data age/source clearly.
- Keep live tracking on a separate provider or clearly labelled community reports.

## Validation

Run from the Railstar repository root:

```bash
node scripts/validate-railway-dataset.mjs
```

The script downloads both upstream JSON files, checks required fields, duplicate station/train identifiers, route ordering, monotonic distance, time formats, and the 12951 MMCT-to-NDLS sample. It writes `railway-dataset-validation-report.json` locally.

A successful structural report is necessary but not sufficient: before importing to production, compare a representative sample of routes/times against a current authorized railway source and confirm that the dataset's provenance permits Railstar's intended redistribution. The 96.6 MB train file should not be bundled into the browser application. Use indexed server-side storage and a controlled import job instead.

## Current status

- No source dataset has been copied into the app bundle or production database.
- No live-status provider has been replaced.
- Import is blocked pending a successful validation report and freshness/provenance review.
