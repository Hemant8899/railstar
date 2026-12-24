import type { Train, Station } from "@/lib/train-data";

type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown, fallback = "") => typeof value === "string" || typeof value === "number" ? String(value) : fallback;
const num = (value: unknown, fallback = Number.NaN) =>
  value === null || value === undefined || value === "" ? fallback : Number.isFinite(Number(value)) ? Number(value) : fallback;
const time = (value: unknown) => {
  const raw = text(value).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : raw || "—";
};
export const parseNtesTimestamp = (value: unknown) => {
  let raw = text(value).trim();
  if (!raw) return null;
  // NTES timestamps without an explicit zone are Indian Standard Time.
  const hasExplicitZone = /(?:Z|GMT|UTC|[+-]\\d{2}:?\\d{2})$/i.test(raw);
  if (/\\sIST$/i.test(raw)) raw = raw.replace(/\\sIST$/i, "");
  const parsed = Date.parse(hasExplicitZone ? raw : `${raw} GMT+0530`);
  return Number.isFinite(parsed) ? parsed : null;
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
        name: mainName, code: text(main.SC), isHalt: true, arrival: time(main.ETA), departure: time(main.ETD),
        distance: num(main.DIST), platform: text(main.PF, "—"), provenance: "scheduled",
      });
      if (Array.isArray(main.WTTSTNS)) for (const rawMiddle of main.WTTSTNS) {
        const middle = record(rawMiddle);
        const name = text(middle.SN, text(middle.SC));
        if (name) stations.push({
          name, code: text(middle.SC), isHalt: false, arrival: time(middle.STA), departure: time(middle.STD),
          distance: num(middle.DIST), platform: "—", provenance: "route",
        });
      }
    }
    stations.sort((a, b) => (Number.isFinite(a.distance) ? a.distance : 0) - (Number.isFinite(b.distance) ? b.distance : 0));
    const lastCode = text(root.LSTN).toUpperCase();
    const lastName = text(root.LSTNN);
    const updateDate = text(root.LUPDT);
    const updateClock = text(root.LTIME);
    const lastUpdate = updateDate && updateClock && !/T|\d{1,2}:\d{2}/.test(updateDate) ? `${updateDate} ${updateClock}` : updateDate;
    const observation = parseNtesTimestamp(lastUpdate);
    const age = observation === null ? null : Date.now() - observation;
    const fresh = age !== null && age >= -60_000 && age <= 3 * 60_000;
    const current = fresh ? stations.findIndex(s => (lastCode && s.code === lastCode) || (lastName && s.name.toLowerCase() === lastName.toLowerCase())) : -1;
    const cpos = text(root.CPOS, "unknown").trim();
    const normalizedCpos = cpos.toLowerCase();
    const providerNotStarted = /yet to start|not started|has not started/.test(normalizedCpos);
    const providerCompleted = /journey completed|reached destination|train reached|terminated/.test(normalizedCpos);
    const providerCancelled = /cancelled|canceled/.test(normalizedCpos);
    const positionReported = fresh && current >= 0 && !providerNotStarted && !providerCompleted && !providerCancelled;
    const firstStation = stations[0];
    const lastStation = stations[stations.length - 1];
    const train: Train = {
      number, name: text(root.TNM, text(root.TNAME, text(root.TRAIN_NAME, number))), category: "Indian Railways",
      from: firstStation?.name ?? "—", to: lastStation?.name ?? "—",
      duration: "—", distance: num(lastStation?.distance), stations, current, travelClasses: [], runningDays: [],
      delay: 0, scheduledDeparture: firstStation?.departure, scheduledArrival: lastStation?.arrival,
      live: {
        isLive: fresh && current >= 0, updatedAt: lastUpdate, startDate: date,
        status: cpos || "unknown",
        statusText: providerNotStarted ? "Yet to start"
          : providerCompleted ? "Journey completed"
          : providerCancelled ? "Cancelled"
          : positionReported ? (/\\brunning\\b|on the way/i.test(cpos) ? "Running" : "Position reported")
          : "Live status unavailable",
        trackingMode: "NTES", locationStatus: positionReported ? "position-reported" : "not-reported",
        freshness: positionReported ? "FRESH" : "UNKNOWN", delayAvailable: false, distanceCovered: num(stations[current]?.distance),
        currentStation: positionReported ? (lastName || lastCode) : "", nextStation: positionReported ? text(root.NSTNN, text(root.NPSTNN)) : "",
        nextStationCode: positionReported ? text(root.NSTN, text(root.NPSTN)) : "", exceptions: [],
      },
    };
    return { train, error: null, status: 200, code: null };
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "NTES live data is unavailable.";
    return { train: null, error, status: 502, code: "NTES_REQUEST_FAILED" };
  }
}
