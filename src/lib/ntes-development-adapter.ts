import type { Train, Station } from "./train-data";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function value(row: JsonRecord, ...keys: string[]): unknown {
  for (const key of keys) {
    const item = row[key];
    if (item !== undefined && item !== null && item !== "") return item;
  }
  return undefined;
}

function string(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function number(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function time(value: unknown): string {
  const raw = string(value).trim();
  const match = raw.match(/(?:^|\s)(\d{1,2}:\d{2})/);
  if (!match) return "—";
  const [hours, minutes] = match[1].split(":").map(Number);
  return hours <= 23 && minutes <= 59
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
    : "—";
}

function apiDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return `${String(day).padStart(2, "0")}-${date.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}-${year}`;
}

function hasReport(value: unknown): boolean {
  const raw = string(value).trim();
  return Boolean(raw && !/yet to start|not started|unavailable|^—$/i.test(raw));
}

export async function getNtesDevelopmentTrain(
  trainNumber: string,
  journeyDate: string,
  baseUrl: string,
  token: string,
): Promise<Train> {
  const url = new URL(`/v1/trains/${encodeURIComponent(trainNumber)}/live`, baseUrl);
  url.searchParams.set("start_date", apiDate(journeyDate));

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`NTES development adapter returned HTTP ${response.status}`);
  }

  const payload = record(await response.json());
  const rawRows = Array.isArray(payload.STNS) ? payload.STNS.map(record) : [];
  if (!rawRows.length) throw new Error("NTES returned no station rows.");

  const flattened: Array<{ row: JsonRecord; halt: boolean }> = [];
  for (const row of rawRows) {
    flattened.push({ row, halt: true });
    const intermediate = Array.isArray(row.WTTSTNS) ? row.WTTSTNS.map(record) : [];
    for (const point of intermediate) flattened.push({ row: point, halt: false });
  }
  flattened.sort((a, b) => number(value(a.row, "DIST")) - number(value(b.row, "DIST")));

  const stations: Station[] = flattened.map(({ row, halt }) => ({
    name: string(value(row, "SN", "STN_NAME", "stationName"), "Unknown station"),
    code: string(value(row, "SC", "STN_CODE", "stationCode")).toUpperCase(),
    isHalt: halt,
    arrival: time(value(row, "STA")),
    departure: time(value(row, "STD")),
    actualArrival: hasReport(value(row, "ETA")) ? time(value(row, "ETA")) : undefined,
    actualDeparture: hasReport(value(row, "ETD")) ? time(value(row, "ETD")) : undefined,
    distance: number(value(row, "DIST")),
    platform: string(value(row, "PF"), "—") || "—",
    provenance: hasReport(value(row, "ETA", "ETD")) ? "observed" : "schedule",
  })).filter((station) => station.name !== "Unknown station" && station.code);

  if (!stations.length) throw new Error("NTES response contained no usable station names/codes.");

  const lastCode = string(payload.LSTN).toUpperCase();
  const lastName = string(payload.LSTNN);
  const nextCode = string(payload.NPSTN || payload.NSTN).toUpperCase();
  const nextName = string(payload.NPSTNN || payload.NSTNN);
  const lastIndex = stations.findIndex((station) =>
    (lastCode && station.code === lastCode) ||
    (lastName && station.name.toLowerCase() === lastName.toLowerCase())
  );
  const current = lastIndex >= 0 ? stations[lastIndex] : undefined;
  const positionText = string(payload.CPOS, "Position not reported");
  const notStarted = /yet to start|not started/i.test(positionText);
  const completed = /journey completed|reached destination|train reached/i.test(positionText);
  const hasLastReport = hasReport(payload.LTIME) && Boolean(lastCode || lastName);
  const state = notStarted ? "not_started" : completed ? "completed" : hasLastReport ? "running" : "unknown";
  const delay = number(value(payload, "LDEL"), 0);
  const destination = string(value(record(payload.DSTN), "STN", "SC") ?? payload.DSTNN ?? payload.DSTN);
  const origin = string(value(record(payload.SRC), "STN", "SC") ?? payload.SRCN ?? payload.SRC);
  const lastStationDistance = lastIndex >= 0 ? stations[lastIndex].distance : 0;
  const updatedAt = string(payload.LTIME || payload.LUPDFULL || payload.LUPDT);

  return {
    number: trainNumber,
    name: string(value(payload, "TRAIN_NAME", "TRAINNAME", "TN"), trainNumber),
    category: "Indian Railways",
    from: origin || stations[0].name,
    to: destination || stations[stations.length - 1].name,
    duration: "Unavailable",
    distance: stations[stations.length - 1].distance,
    stations,
    current: lastIndex,
    delay,
    live: {
      locationStatus: hasLastReport ? "departed" : notStarted ? "not-started" : "unknown",
      isLive: hasLastReport && state === "running",
      updatedAt,
      startDate: journeyDate,
      status: state,
      statusText: notStarted ? "Not started" : completed ? "Journey completed" : hasLastReport ? "Running · last NTES report" : "Status not confirmed",
      trackingMode: "NTES development adapter",
      distanceCovered: lastStationDistance,
      exceptions: [],
      previousStation: current?.name || lastName,
      currentStation: current?.name || lastName,
      nextStation: nextName,
      nextStationCode: nextCode,
      freshness: hasLastReport ? "RECENT" : "UNKNOWN",
      confidence: "NTES last-reported station; not GPS",
    },
  };
}
