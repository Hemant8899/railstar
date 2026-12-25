import type { Train, Station } from "@/lib/train-data";

type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown, fallback = "") => typeof value === "string" || typeof value === "number" ? String(value) : fallback;
const num = (value: unknown, fallback = Number.NaN) =>
  value === null || value === undefined || value === "" ? fallback : Number.isFinite(Number(value)) ? Number(value) : fallback;

const MONTH_INDEX: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const istTimestamp = (year: number, month: number, day: number, hour: number, minute: number, second = 0) => {
  if (
    !Number.isInteger(year) || month < 0 || month > 11 || day < 1 || day > 31 ||
    hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59
  ) return null;
  const utc = Date.UTC(year, month, day, hour, minute, second);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month ||
    check.getUTCDate() !== day || check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute || check.getUTCSeconds() !== second
  ) return null;
  // NTES timestamps without a zone are Indian Standard Time (UTC+05:30).
  return utc - 330 * 60_000;
};

export const parseNtesTimestamp = (value: unknown, journeyDate?: string) => {
  const raw = text(value).trim().replace(/\s+IST$/i, "");
  if (!raw) return null;

  // LASTUPD may wrap the timestamp in a human-readable event sentence.
  // Extract once and parse locally; recursive parsing loops on the extracted timestamp.
  const embedded = raw.match(/(\d{1,2}-[A-Za-z]{3}-\d{4})[ T](\d{1,2}:\d{2}(?::\d{2})?)/);
  const timestampText = embedded ? embedded[1] + " " + embedded[2] : raw;

  const full = timestampText.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (full) {
    const month = MONTH_INDEX[full[2].toLowerCase()];
    if (month === undefined) return null;
    return istTimestamp(Number(full[3]), month, Number(full[1]), Number(full[4]), Number(full[5]), Number(full[6] ?? 0));
  }

  const short = timestampText.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(\d{1,2})-([A-Za-z]{3})(?:-(\d{4}))?$/);
  if (short) {
    const month = MONTH_INDEX[short[5].toLowerCase()];
    if (month === undefined) return null;
    const year = Number(short[6] ?? journeyDate?.slice(0, 4));
    if (!Number.isFinite(year)) return null;
    return istTimestamp(year, month, Number(short[4]), Number(short[1]), Number(short[2]), Number(short[3] ?? 0));
  }

  const iso = timestampText.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (iso) {
    return istTimestamp(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4]), Number(iso[5]), Number(iso[6] ?? 0));
  }

  const hasExplicitZone = /(?:Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i.test(timestampText);
  const parsed = Date.parse(hasExplicitZone ? timestampText : `${timestampText} GMT+0530`);
  return Number.isFinite(parsed) ? parsed : null;
};

const time = (value: unknown, unavailable = false) => {
  if (unavailable) return "—";
  const raw = text(value).trim();
  if (!raw || /^(?:source|destination|\*\*ua\*\*|ua|n\/a|not available|—|-)$/i.test(raw)) return "—";
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "—";
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return "—";
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
};

export async function fetchNtesTrain(number: string, date: string) {
  try {
    const response = await fetch(`/api/ntes/trains/${encodeURIComponent(number)}/live?date=${encodeURIComponent(date)}`, {
      headers: { Accept: "application/json" }, cache: "no-store",
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const body = record(payload);
      throw new Error(text(body.error, text(body.detail, `NTES request failed (HTTP ${response.status}).`)));
    }
    const root = record(payload);
    const rawStations = Array.isArray(root.STNS) ? root.STNS : [];
    const stations: Station[] = [];
    for (const raw of rawStations) {
      const main = record(raw);
      const mainName = text(main.SN, text(main.SC));
      if (mainName) stations.push({
        name: mainName, code: text(main.SC), isHalt: true,
        arrival: time(text(main.STA) || main.ETA),
        departure: time(text(main.STD) || main.ETD),
        distance: num(main.DIST), platform: text(main.PF, "—"), provenance: "scheduled",
      });
      if (Array.isArray(main.WTTSTNS)) for (const rawMiddle of main.WTTSTNS) {
        const middle = record(rawMiddle);
        const name = text(middle.SN, text(middle.SC));
        if (name) stations.push({
          name, code: text(middle.SC), isHalt: false,
          arrival: time(middle.STA), departure: time(middle.STD),
          distance: num(middle.DIST), platform: "—", provenance: "route",
        });
      }
    }
    stations.sort((a, b) => (Number.isFinite(a.distance) ? a.distance : 0) - (Number.isFinite(b.distance) ? b.distance : 0));

    const cpos = text(root.CPOS, "unknown").trim();
    const cposStation = cpos.match(/(?:arrived at|departed from|at|near)\s+(.+?)\s*\(([A-Z0-9]{2,6})\)/i);
    const lastCode = (text(root.LSTN) || cposStation?.[2] || "").toUpperCase();
    const lastName = text(root.LSTNN) || cposStation?.[1]?.trim() || "";
    // LASTUPD is the human-readable provider update; LTIME is the event timestamp.
    const updateValue = text(root.LASTUPD) || text(root.LUPDT) || text(root.LTIME);
    const observation = parseNtesTimestamp(updateValue, date) ?? parseNtesTimestamp(root.LTIME, date);
    const age = observation === null ? null : Date.now() - observation;
    const fresh = age !== null && age >= -60_000 && age <= 3 * 60_000;
    const current = fresh ? stations.findIndex(s =>
      (lastCode && s.code.toUpperCase() === lastCode) ||
      (lastName && s.name.toLowerCase() === lastName.toLowerCase())
    ) : -1;

    const normalizedCpos = cpos.toLowerCase();
    const providerNotStarted = /yet to start|not started|has not started/.test(normalizedCpos);
    // An intermediate-station arrival is not journey completion.
    const providerCompleted = /completed|reached (?:its )?destination|journey complete|terminated at destination/.test(normalizedCpos);
    const providerCancelled = /cancelled|canceled/.test(normalizedCpos);
    // ISPTT can coexist with a dated CPOS/LASTUPD event report.
    const timetableOnly = text(root.SchType).toUpperCase() === "WTT";
    // A recent timestamp alone is not proof of a live position. Explicit WTT
    // responses are timetable-derived and must never be promoted to live tracking.
    const positionReported = !timetableOnly && fresh && current >= 0 &&
      !providerNotStarted && !providerCompleted && !providerCancelled;

    const firstStation = stations[0];
    const lastStation = stations[stations.length - 1];
    const nextStation = text(root.NPSTNN) || text(root.NSTNN);
    const nextStationCode = text(root.NPSTN) || text(root.NSTN);
    const updatedAt = observation === null ? updateValue : new Date(observation).toISOString();

    const train: Train = {
      number, name: text(root.TNM, text(root.TNAME, text(root.TRAIN_NAME, number))), category: "Indian Railways",
      from: firstStation?.name ?? "—", to: lastStation?.name ?? "—",
      duration: "—", distance: num(lastStation?.distance), stations, current, travelClasses: [], runningDays: [],
      delay: 0, scheduledDeparture: firstStation?.departure, scheduledArrival: lastStation?.arrival,
      live: {
        isLive: positionReported, updatedAt, startDate: date,
        status: cpos || "unknown",
        statusText: timetableOnly ? "Timetable only"
          : providerCancelled ? "Cancelled"
          : providerCompleted ? "Journey completed"
          : providerNotStarted ? "Yet to start"
          : positionReported ? ( /\brunning\b|on the way/i.test(cpos) ? "Running" : "Position reported")
          : "Live status unavailable",
        trackingMode: "NTES", locationStatus: positionReported ? "position-reported" : "not-reported",
        freshness: positionReported ? "FRESH" : fresh ? "RECENT · NOT LIVE" : "STALE / UNKNOWN",
        delayAvailable: false, distanceCovered: positionReported ? num(stations[current]?.distance) : Number.NaN,
        currentStation: positionReported ? (lastName || lastCode) : "",
        nextStation: positionReported ? nextStation : "",
        nextStationCode: positionReported ? nextStationCode : "", exceptions: [],
      },
    };
    return { train, error: null, status: 200, code: null };
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "NTES live data is unavailable.";
    return { train: null, error, status: 502, code: "NTES_REQUEST_FAILED" };
  }
}
