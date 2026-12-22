#!/usr/bin/env node
/**
 * Validate the public Indian Railway Data JSON before any Railstar import.
 * This is an opt-in maintenance script; it is not run during app builds.
 *
 * Usage:
 *   node scripts/validate-railway-dataset.mjs
 */
import { writeFile } from "node:fs/promises";

const BASE =
  "https://raw.githubusercontent.com/prasenjit-27/Indian-Railway-Data/main";
const EXPECTED_SAMPLE = {
  trainNumber: "12951",
  source: "MMCT",
  destination: "NDLS",
};

async function downloadJson(name) {
  const url = `${BASE}/${name}.json`;
  const response = await fetch(url, {
    headers: { "user-agent": "Railstar-dataset-validator/1.0" },
  });
  if (!response.ok) {
    throw new Error(`Download failed for ${name}.json: HTTP ${response.status}`);
  }
  return response.json();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function validateStations(stations) {
  assert(Array.isArray(stations), "stations.json must contain a JSON array");
  const codes = new Set();
  const issues = [];

  for (const [index, station] of stations.entries()) {
    const code = String(station?.code ?? "").trim().toUpperCase();
    if (!code || !station?.name) {
      issues.push(`station[${index}] missing code or name`);
      continue;
    }
    if (codes.has(code)) issues.push(`duplicate station code: ${code}`);
    codes.add(code);

    const lat = station?.coordinates?.latitude;
    const lon = station?.coordinates?.longitude;
    if (
      (lat != null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) ||
      (lon != null && (!Number.isFinite(lon) || lon < -180 || lon > 180))
    ) {
      issues.push(`invalid coordinates for station ${code}`);
    }
  }
  return { count: stations.length, uniqueCodes: codes.size, issues };
}

function validateTrains(trains) {
  assert(Array.isArray(trains), "trains.json must contain a JSON array");
  const numbers = new Set();
  const issues = [];
  let routeStops = 0;

  for (const [index, train] of trains.entries()) {
    const number = String(train?.trainNumber ?? "").trim();
    if (!/^\d{5}$/.test(number)) {
      issues.push(`train[${index}] invalid trainNumber: ${number || "(missing)"}`);
    }
    if (numbers.has(number)) issues.push(`duplicate train number: ${number}`);
    numbers.add(number);

    const route = train?.completeOrderedRoute;
    if (!Array.isArray(route) || route.length < 2) {
      issues.push(`train ${number} has no usable route`);
      continue;
    }
    routeStops += route.length;
    let previousSequence = -Infinity;
    let previousDistance = -Infinity;
    for (const [stopIndex, stop] of route.entries()) {
      const sequence = Number(stop?.sequence);
      const distance = Number(stop?.distance);
      if (!stop?.stationCode || !stop?.stationName) {
        issues.push(`train ${number} stop[${stopIndex}] missing station identity`);
      }
      if (!Number.isFinite(sequence) || sequence <= previousSequence) {
        issues.push(`train ${number} route sequence is not strictly increasing`);
      }
      if (!Number.isFinite(distance) || distance < previousDistance) {
        issues.push(`train ${number} route distance is invalid/non-monotonic`);
      }
      for (const field of ["arrivalTime", "departureTime"]) {
        const value = stop?.[field];
        if (value != null && !/^\d{2}:\d{2}:\d{2}$/.test(value)) {
          issues.push(`train ${number} has invalid ${field}: ${value}`);
        }
      }
      previousSequence = sequence;
      previousDistance = distance;
    }
  }

  const sample = trains.find(
    (train) => String(train?.trainNumber) === EXPECTED_SAMPLE.trainNumber,
  );
  let sampleCheck = { found: Boolean(sample), routeStops: 0, source: null, destination: null };
  if (sample) {
    const route = sample.completeOrderedRoute ?? [];
    sampleCheck = {
      found: true,
      routeStops: route.length,
      source: route[0]?.stationCode ?? null,
      destination: route.at(-1)?.stationCode ?? null,
    };
    if (
      sampleCheck.source !== EXPECTED_SAMPLE.source ||
      sampleCheck.destination !== EXPECTED_SAMPLE.destination
    ) {
      issues.push(
        `12951 endpoints mismatch: ${sampleCheck.source} -> ${sampleCheck.destination}`,
      );
    }
  } else {
    issues.push("required validation sample train 12951 was not found");
  }

  return {
    count: trains.length,
    uniqueNumbers: numbers.size,
    routeStops,
    sample12951: sampleCheck,
    issues,
  };
}

try {
  console.log("Downloading and validating station dataset...");
  const stations = await downloadJson("stations");
  const stationReport = validateStations(stations);

  console.log("Downloading and validating train dataset (about 97 MB)...");
  const trains = await downloadJson("trains");
  const trainReport = validateTrains(trains);

  const report = {
    source: "prasenjit-27/Indian-Railway-Data",
    checkedAt: new Date().toISOString(),
    stations: stationReport,
    trains: trainReport,
    pass:
      stationReport.issues.length === 0 &&
      trainReport.issues.length === 0 &&
      stationReport.count > 0 &&
      trainReport.count > 0,
    note:
      "Structural validation only. It does not prove timetable freshness, official status, or correctness against NTES.",
  };

  await writeFile(
    "railway-dataset-validation-report.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
  if (!report.pass) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
