import type { Train, Station } from "@/lib/train-data";

type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown, fallback = "") => typeof value === "string" || typeof value === "number" ? String(value) : fallback;
const num = (value: unknown, fallback = Number.NaN) => Number.isFinite(Number(value)) ? Number(value) : fallback;

// NTES can return "UA", "**UA**", blank strings, or a usable time in the same
// field. Never let an unavailable actual time hide the scheduled STA/STD value.
const usableTime = (value: unknown): string | null => {
  const raw = text(value).trim();
  if (!raw || /^(?:\*{0,2}UA\*{0,2}|N\/A|NA|NULL|-)$/i.test(raw)) return null;
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : null;
};
const stationTime = (preferred: unknown, scheduled: unknown) =>
  usableTime(preferred) ?? usableTime(scheduled) ?? "—";

const freshTimestamp = (value: unknown) => {
  const raw = text(value).trim();
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

export async function fetchNtesTrain(number: string, date: string) {
  try {
    const response = await fetch(`/api/ntes/trains/${encodeURIComponent(number)}/live?date=${encodeURIComponent(date)}`, {
      headers: { Accept: "application/json" }, cache: "no-store",
    });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error(text(record(payload).error, `NTES request failed (HTTP ${response.status}).`));
    const root = record(payload);
    const rawStations = Array.isArray(root.STNS) ? root.STNS : [];
    const stations: Station[] = [];
    for (const raw of rawStations) {
      const main = record(raw);
      const mainName = text(main.SN, text(main.SC));
      if (mainName) stations.push({
        name: mainName,
        code: text(main.SC),
        isHalt: true,
        // ETA/ETD are preferred when reported; STA/STD are the schedule fallback.
        arrival: stationTime(main.ETA, main.STA),
        departure: stationTime(main.ETD, main.STD),
        distance: num(main.DIST),
        platform: text(main.PF, "—"),
        provenance: "scheduled",
      });
      if (Array.isArray(main.WTTSTNS)) for (const rawMiddle of main.WTTSTNS) {
        const middle = record(rawMiddle);
        const name = text(middle.SN, text(middle.SC));
        if (name) stations.push({
          name,
          code: text(middle.SC),
          isHalt: false,
          arrival: stationTime(middle.STA, middle.STD),
          departure: stationTime(middle.STD, middle.STA),
          distance: num(middle.DIST),
          platform: "—",
          provenance: "route",
        });
      }
    }
    stations.sort((a, b) => (Number.isFinite(a.distance) ? a.distance : 0) - (Number.isFinite(b.distance) ? b.distance : 0));
    const lastCode = text(root.LSTN).toUpperCase();
    const lastName = text(root.LSTNN);
    const updateDate = text(root.LUPDT);
    const updateClock = text(root.LTIME);
    const lastUpdate = updateDate && updateClock && !/T|\d{1,2}:\d{2}/.test(updateDate) ? `${updateDate} ${updateClock}` : updateDate;
    const observation = freshTimestamp(lastUpdate);
    const age = observation === null ? null : Date.now() - observation;
    const fresh = age !== null && age >= -60_000 && age <= 3 * 60_000;
    const current = fresh ? stations.findIndex(s => (lastCode && s.code === lastCode) || (lastName && s.name.toLowerCase() === lastName.toLowerCase())) : -1;
    const firstStation = stations[0];
    const lastStation = stations[stations.length - 1];
    const train: Train = {
      number, name: text(root.TNM, text(root.TNAME, text(root.TRAIN_NAME, number))), category: "Indian Railways",
      from: firstStation?.name ?? "Mumbai Central", to: text(root.DSTNN, lastStation?.name ?? "New Delhi"),
      duration: "—", distance: num(lastStation?.distance), stations, current, travelClasses: [], runningDays: [],
      delay: 0, scheduledDeparture: firstStation?.departure, scheduledArrival: lastStation?.arrival,
      live: {
        isLive: fresh && current >= 0, updatedAt: lastUpdate, startDate: date,
        status: text(root.CPOS, "unknown"), statusText: fresh && current >= 0 ? "Running" : "Live status unavailable",
        trackingMode: "NTES", locationStatus: fresh && current >= 0 ? "position-reported" : "not-reported",
        freshness: fresh ? "FRESH" : "UNKNOWN", delayAvailable: false, distanceCovered: num(stations[current]?.distance, 0),
        currentStation: fresh ? (lastName || lastCode) : "", nextStation: fresh ? text(root.NSTNN, text(root.NPSTNN)) : "",
        nextStationCode: fresh ? text(root.NSTN, text(root.NPSTN)) : "", exceptions: [],
      },
    };
    return { train, error: null, status: 200, code: null };
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "NTES live data is unavailable.";
    return { train: null, error, status: 502, code: "NTES_REQUEST_FAILED" };
  }
}
