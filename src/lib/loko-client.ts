import type { Station, Train } from "@/lib/train-data";

const LOKO_BASE_URL = "https://lokox.devh.in";
const LOKO_REQUEST_TIMEOUT_MS = 10_000;

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function first(...values: unknown[]): unknown {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function asText(value: unknown, fallback = ""): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  return fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatTime(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "object") {
    const record = asRecord(value);
    return formatTime(first(record.time, record.value, record.hhmm, record.hh_mm, record.scheduled, record.arrival, record.departure));
  }
  const raw = String(value).trim();
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(raw)) return raw.slice(0, 5).padStart(5, "0");
  if (/^\d{3,4}$/.test(raw)) {
    const digits = raw.padStart(4, "0");
    const hours = Number(digits.slice(0, 2));
    const minutes = Number(digits.slice(2));
    if (hours <= 23 && minutes <= 59) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(parsed);
}

class LokoApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "LokoApiError";
  }
}

function isTrueFlag(value: unknown): boolean {
  return value === true || value === 1 || (typeof value === "string" && ["true", "1", "yes"].includes(value.trim().toLowerCase()));
}

function parseObservationTimestamp(value: string): number | null {
  if (!value.trim()) return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 10_000_000_000 ? numeric * 1000 : numeric;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeJourneyDate(value: string): string {
  const trimmed = value.trim();
  const toIsoDate = (year: number, month: number, day: number): string => {
    const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const parsedDate = new Date(`${candidate}T00:00:00Z`);
    if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== candidate) {
      throw new Error("Choose a valid journey start date.");
    }
    return candidate;
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split("-").map(Number);
    return toIsoDate(year, month, day);
  }

  const slashDate = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashDate) {
    const firstPart = Number(slashDate[1]);
    const secondPart = Number(slashDate[2]);
    const year = Number(slashDate[3]);
    // Support both Indian DD/MM/YYYY and browser/US MM/DD/YYYY displays.
    // If one component exceeds 12, the format is unambiguous.
    if (firstPart > 12 && secondPart <= 12) return toIsoDate(year, secondPart, firstPart);
    if (secondPart > 12 && firstPart <= 12) return toIsoDate(year, firstPart, secondPart);
    if (firstPart <= 12 && secondPart <= 12) return toIsoDate(year, secondPart, firstPart);
    throw new Error("Choose a valid journey start date.");
  }

  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) throw new Error("Choose a valid journey start date.");
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(parsed);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

async function lokoGet(path: string): Promise<unknown> {
  const response = await fetch(`${LOKO_BASE_URL}${path}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(LOKO_REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });
  const raw = await response.text();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch {
    if (raw.trim() === "Have a nice day!") throw new LokoApiError("Loko blocked this request. Open Railstar directly in a supported browser and retry.", response.status);
    throw new LokoApiError("Loko returned an unexpected non-JSON response.", response.status);
  }
  if (!response.ok) {
    const record = asRecord(parsed);
    const error = asRecord(record.error);
    throw new LokoApiError(asText(first(error.message, record.message), `Loko request failed (HTTP ${response.status}).`), response.status);
  }
  const record = asRecord(parsed);
  if (record.success === false || record.status === "error" || record.error) {
    const error = asRecord(record.error);
    throw new LokoApiError(asText(first(error.message, record.message), "Loko could not complete this request."), response.status);
  }
  return parsed;
}

function responseRows(value: unknown, keys: string[]): JsonRecord[] {
  if (Array.isArray(value)) return value.map(asRecord).filter((row) => Object.keys(row).length > 0);
  const root = asRecord(value);
  const data = asRecord(root.data);
  const result = asRecord(root.result);
  const payload = asRecord(root.payload);
  for (const candidate of [root, data, result, payload]) {
    for (const key of keys) {
      const rows = candidate[key];
      if (Array.isArray(rows)) return rows.map(asRecord).filter((row) => Object.keys(row).length > 0);
    }
  }
  for (const candidate of [root.data, root.result, root.payload, data.data, data.result, result.data]) {
    if (Array.isArray(candidate)) return candidate.map(asRecord).filter((row) => Object.keys(row).length > 0);
  }
  return [];
}

function trainNumberFromRow(row: JsonRecord): string {
  const nestedTrain = asRecord(row.train);
  return asText(first(
    row.number, row.train_no, row.trainNo, row.train_number, row.trainNumber,
    nestedTrain.number, nestedTrain.train_no, nestedTrain.trainNo, nestedTrain.train_number,
  ));
}

function rowsFromNumberMap(value: unknown): JsonRecord[] {
  const root = asRecord(value);
  const containers = [root, asRecord(root.data), asRecord(root.result), asRecord(root.payload)];
  for (const candidate of containers) {
    const entries = Object.entries(candidate).filter(([key, item]) => /^\d{5}$/.test(key) && (typeof item === "string" || (item && typeof item === "object")));
    if (entries.length) return entries.map(([number, item]) => ({
      ...(typeof item === "object" && !Array.isArray(item) ? asRecord(item) : { name: item }),
      number,
    }));
  }
  return [];
}

function trackedRunRecord(value: unknown, trainNumber: string): JsonRecord | null {
  const root = asRecord(value);
  const data = root.data;
  const candidates: JsonRecord[] = [];
  const add = (item: unknown) => {
    if (Array.isArray(item)) candidates.push(...item.map(asRecord));
    else if (item && typeof item === "object") candidates.push(asRecord(item));
  };
  add(data);
  add(root.trains);
  add(root.results);
  add(root.run);
  add(root);
  const match = candidates.find((row) =>
    asText(first(row.trainNo, row.train_no, row.train_number, row.train, row.number)) === trainNumber
  );
  // The endpoint is already scoped to one train. If it omits the number,
  // accept its payload only when it contains exactly one candidate; never guess
  // by selecting an arbitrary row from a multi-train response.
  return match ?? (candidates.length === 1 ? candidates[0] : null);
}

export type LokoSearchTrain = { number: string; name: string; type: string; from: string; to: string; departure: string; arrival: string; startDate: string; status: string };
export type LokoSearchStation = { code: string; name: string };

export async function searchLokoTrains(query: string): Promise<LokoSearchTrain[]> {
  const value = await lokoGet(`/api/v1/search/train?q=${encodeURIComponent(query.trim())}`);
  const root = asRecord(value);
  const rows = responseRows(value, ["trains", "results", "items"]);
  const source = rows.length ? rows : Array.isArray(root.data) ? (root.data as unknown[]).map(asRecord) : [];
  const mapped = source.flatMap((row) => {
    if (row.number || row.train_no || row.train_number) {
      const number = asText(first(row.number, row.train_no, row.train_number));
      return number ? [{ number, name: asText(first(row.name, row.train_name), number), type: asText(first(row.type, row.category), "Train"), from: asText(first(row.from, row.from_name, row.source)), to: asText(first(row.to, row.to_name, row.destination)), departure: formatTime(first(row.departure, row.departure_time)), arrival: formatTime(first(row.arrival, row.arrival_time)), startDate: asText(first(row.run_date, row.start_date)), status: asText(row.status, "Schedule available") }] : [];
    }
    return Object.entries(row).flatMap(([number, name]) => /^\d{5}$/.test(number) ? [{ number, name: asText(name, number), type: "Train", from: "", to: "", departure: "—", arrival: "—", startDate: "", status: "Open for latest tracking" }] : []);
  });
  return mapped;
}

export async function searchLokoStations(query: string): Promise<LokoSearchStation[]> {
  const value = await lokoGet(`/api/v1/search/station?q=${encodeURIComponent(query.trim())}`);
  return responseRows(value, ["stations", "results", "items"]).flatMap((row) => {
    const code = asText(first(row.code, row.station_code, row.stationCode)).toUpperCase();
    const name = asText(first(row.name, row.station_name, row.stationName));
    return code && name ? [{ code, name }] : [];
  });
}

export async function searchLokoBetween(from: string, to: string, date: string): Promise<LokoSearchTrain[]> {
  const value = await lokoPost("/api/v1/search/route", { from, to, date: normalizeJourneyDate(date) });
  const rows = responseRows(value, ["trains", "results", "items", "direct_trains", "directTrains"]);
  const source = rows.length ? rows : rowsFromNumberMap(value);
  return source.flatMap((row) => {
    const number = trainNumberFromRow(row);
    if (!/^\d{5}$/.test(number)) return [];
    const origin = asRecord(first(row.from, row.origin, row.source));
    const destination = asRecord(first(row.to, row.destination, row.dest));
    return [{
      number,
      name: asText(first(row.name, row.train_name, row.trainName, asRecord(row.train).name), number),
      type: asText(first(row.type, row.category, row.train_type), "Train"),
      from: asText(first(origin.name, origin.station_name, origin.code, row.from_name, row.from_code, typeof row.from === "string" ? row.from : undefined), from),
      to: asText(first(destination.name, destination.station_name, destination.code, row.to_name, row.to_code, typeof row.to === "string" ? row.to : undefined), to),
      departure: formatTime(first(row.departure, row.departure_time, row.dep_time, row.from_departure)),
      arrival: formatTime(first(row.arrival, row.arrival_time, row.arr_time, row.to_arrival)),
      startDate: normalizeJourneyDate(date),
      status: "Direct train",
    }];
  });
}

async function lokoPost(path: string, body: JsonRecord): Promise<JsonRecord> {
  const response = await fetch(`${LOKO_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LOKO_REQUEST_TIMEOUT_MS),
    // Do not set Origin here: browsers add the real Railstar site Origin.
    cache: "no-store",
  });

  const raw = await response.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (raw.trim() === "Have a nice day!") {
      const origin = typeof window !== "undefined" ? window.location.origin : "unavailable";
      const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "unavailable";
      const contentType = response.headers.get("content-type") ?? "unknown";
      const diagnostic = `origin=${origin}; userAgent=${userAgent}; contentType=${contentType}; responseBytes=${new TextEncoder().encode(raw).length}`;
      console.error("[Railstar Loko] Provider blocked request:", diagnostic);
      throw new LokoApiError(`Loko blocked this request. Diagnostic: ${diagnostic}`, response.status);
    }
    throw new LokoApiError("Loko returned an unexpected non-JSON response.", response.status);
  }

  const result = asRecord(parsed);
  if (!response.ok) {
    const error = asRecord(result.error);
    throw new LokoApiError(asText(first(error.message, result.message), `Loko request failed (HTTP ${response.status}).`), response.status);
  }
  if (result.success === false || result.status === "error" || result.error) {
    const error = asRecord(result.error);
    throw new LokoApiError(asText(first(error.message, result.message), "Loko could not find train data."), response.status);
  }
  return result;
}

function unwrap(value: JsonRecord): JsonRecord {
  const payload = value.data ?? value.result ?? value;
  if (Array.isArray(payload)) return { ...value, stations: payload };
  // Preserve envelope metadata and let the nested payload override it.
  return { ...value, ...asRecord(payload) };
}

function findRows(...sources: unknown[]): JsonRecord[] {
  for (const source of sources) {
    if (Array.isArray(source)) {
      const rows = source.map(asRecord).filter((row) => Object.keys(row).length > 0);
      if (rows.length) return rows;
    }
    if (Array.isArray(source)) return source.map(asRecord).filter((row) => Object.keys(row).length > 0);
    const record = asRecord(source);
    for (const key of ["stations", "route", "schedule", "stops", "days_schedule", "daysSchedule", "daySchedules", "stop_times", "data", "results"]) {
      const candidate = record[key];
      if (Array.isArray(candidate)) return candidate.map(asRecord).filter((row) => Object.keys(row).length > 0);
      const nested = asRecord(candidate);
      for (const nestedKey of ["stations", "route", "stops", "schedule", "days_schedule", "daysSchedule", "stop_times"]) {
        if (Array.isArray(nested[nestedKey])) {
          return (nested[nestedKey] as unknown[]).map(asRecord).filter((row) => Object.keys(row).length > 0);
        }
      }
    }
  }
  return [];
}

function mapStation(row: JsonRecord): Station | null {
  const stationValue = asRecord(first(row.station, row.stop, row.location));
  const timetable = asRecord(row.timetable);
  const name = asText(first(
    row.station_name, row.stationName, row.stn_name, row.stnName, row.stop_name, row.stopName,
    row.halt_name, row.haltName, row.name, stationValue.name, stationValue.station_name,
    stationValue.stationName, stationValue.stn_name,
    typeof row.station === "string" ? row.station : undefined,
  ));
  const code = asText(first(
    row.station_code, row.stationCode, row.stn_code, row.stnCode, row.code,
    stationValue.code, stationValue.station_code, stationValue.stationCode,
    stationValue.stn_code, stationValue.stnCode,
  )).toUpperCase();
  if (!name && !code) return null;

  // Support both descriptive and compact timetable field names.
  const arrival = first(
    row.scheduled_arrival, row.scheduledArrival, row.sch_arrival, row.sch_arr,
    row.arrival, row.arr, row.sta, row.arrival_time, row.arrivalTime, row.arr_time, row.arrTime,
    timetable.arrival, timetable.scheduled_arrival, timetable.sch_arr, timetable.sta,
  );
  const departure = first(
    row.scheduled_departure, row.scheduledDeparture, row.sch_departure, row.sch_dep,
    row.departure, row.dep, row.std, row.departure_time, row.departureTime, row.dep_time, row.depTime,
    timetable.departure, timetable.scheduled_departure, timetable.sch_dep, timetable.std,
  );
  const actualArrival = first(row.actual_arrival, row.actualArrival, row.act_arr, row.ata, timetable.actual_arrival);
  const actualDeparture = first(row.actual_departure, row.actualDeparture, row.act_dep, row.atd, timetable.actual_departure);
  const arrivalDay = asNumber(first(row.arrival_day, row.arrivalDay, row.arr_day, row.day), 1);
  const departureDay = asNumber(first(row.departure_day, row.departureDay, row.dep_day, row.day), 1);
  const haltFlag = first(row.is_halt, row.isHalt, row.halt, row.stoppage, row.stop_flag);
  return {
    name: name || code,
    code,
    arrival: formatTime(arrival),
    departure: formatTime(departure),
    actualArrival: actualArrival ? formatTime(actualArrival) : undefined,
    actualDeparture: actualDeparture ? formatTime(actualDeparture) : undefined,
    distance: asNumber(first(row.distance_km, row.distanceKm, row.distance, row.km, row.km_from_source), NaN),
    platform: asText(first(row.platform, row.platform_number, row.platformNumber), "—"),
    status: asText(first(row.status, row.state)) || undefined,
    isHalt: haltFlag === undefined ? undefined : ![false, 0, "0", "false", "no", "N"].includes(haltFlag as never),
    provenance: actualArrival || actualDeparture ? "observed" : "scheduled",
    arrivalDay,
    departureDay,
  };
}

export async function fetchLokoTrain(
  number: string,
  date: string,
  liveOnly = false,
): Promise<{ train: Train | null; error: string | null; status: number; code: string | null }> {
  try {
    let liveError: unknown = null;
    const liveResponse = await lokoPost("/api/v1/train/live/status", {
      train_number: number,
      date: normalizeJourneyDate(date),
    }).catch((cause) => {
      liveError = cause;
      console.error("[Railstar Loko] Live status API failed:", cause);
      return null;
    });
    const scheduleResponse = liveOnly
      ? null
      : await lokoPost("/api/v1/train/schedule", { train: number }).catch((cause) => {
          console.warn("Loko timetable is unavailable; continuing with live status:", cause);
          return null;
        });
    let live = liveResponse ? unwrap(liveResponse) : {};
    // A current-station label by itself is not proof of a usable live position.
    // Use the documented single-train tracked-run endpoint when the status response
    // has neither coordinates, an explicit live flag, nor an observation timestamp.
    // Never scan the network-wide live map.
    const hasCoordinatesInStatus =
      Number.isFinite(asNumber(first(live.lat, live.latitude), NaN)) &&
      Number.isFinite(asNumber(first(live.lng, live.longitude), NaN));
    const hasLiveFlagInStatus = isTrueFlag(first(live.isLive, live.is_live));
    const hasObservationTimeInStatus = first(
      live.updated_at, live.updatedAt, live.last_updated_at, live.lastUpdatedAt,
      live.last_seen_time, live.lastSeenTime, live.last_seen_at, live.lastSeenAt,
      live.last_update, live.lastUpdate, live.last_update_time, live.lastUpdateTime,
      live.updated_time, live.updatedTime, live.observed_at, live.observedAt, live.timestamp,
    ) !== undefined;
    if (!hasCoordinatesInStatus && !hasLiveFlagInStatus && !hasObservationTimeInStatus) {
      try {
        const trackedResponse = await lokoGet(`/api/v1/live/train/${encodeURIComponent(number)}`);
        const tracked = trackedRunRecord(trackedResponse, number);
        if (tracked) {
          live = {
            ...tracked,
            ...live,
            _trackedRunIsLive: isTrueFlag(first(tracked.isLive, tracked.is_live)),
          };
          // The single-train fallback can still provide live data when the primary
          // status endpoint is blocked.
          liveError = null;
        }
      } catch (cause) {
        console.warn("Loko tracked-run position is unavailable; keeping live status response:", cause);
      }
    }
    if (liveError && !scheduleResponse) throw liveError;
    if (liveError && liveOnly) throw liveError;

    const schedule = scheduleResponse ? unwrap(scheduleResponse) : {};
    const liveRows = findRows(live.days_schedule, live.route, live.stations);
    const scheduleRows = scheduleResponse
      ? findRows(schedule.stations, schedule.route, schedule.schedule, schedule.data, scheduleResponse.data, scheduleResponse.result, scheduleResponse)
      : [];
    const rows = scheduleRows.length ? scheduleRows : liveRows;
    const stations = rows.map(mapStation).filter((station): station is Station => station !== null);

    const trackedRunIsLive = isTrueFlag(live._trackedRunIsLive) || isTrueFlag(first(live.isLive, live.is_live));
    const status = asText(first(live.running_status, live.runningStatus, live.status, trackedRunIsLive ? "running" : undefined), "unknown").toLowerCase();
    const currentStation = first(live.curStn, live.cur_stn, live.current_stn, live.current_station, live.currentStation);
    const currentRecord = asRecord(currentStation);
    const currentCode = asText(first(currentRecord.code, currentRecord.station_code, currentRecord.stationCode, currentRecord.stn_code, typeof currentStation === "string" ? currentStation : undefined)).toUpperCase();
    const reportedCurrentName = asText(first(currentRecord.name, currentRecord.station_name, currentRecord.stationName, currentRecord.stn_name, live.curStnName, live.cur_stn_name, live.current_station_name, stations.find((station) => station.code === currentCode)?.name));
    const delayValue = first(live.delay_min, live.delay_mins, live.delay, live.delayMinutes, live.delay_minutes);
    const delayRecord = asRecord(delayValue);
    const delay = asNumber(first(delayRecord.minutes, delayRecord.mins, delayValue), 0);
    const originValue = first(schedule.origin, schedule.source, live.origin, schedule.src, schedule.src_st);
    const destinationValue = first(schedule.destination, schedule.destination_station, live.destination, schedule.dstn, schedule.dst_st);
    const origin = asRecord(originValue);
    const destination = asRecord(destinationValue);
    const originName = asText(first(origin.name, origin.station_name, origin.stationName, origin.stn_name, schedule.srcName, schedule.src_name, schedule.source_name, typeof originValue === "string" ? originValue : undefined));
    const destinationName = asText(first(destination.name, destination.station_name, destination.stationName, destination.stn_name, schedule.dstnName, schedule.dstn_name, schedule.destination_name, typeof destinationValue === "string" ? destinationValue : undefined));
    const lastStation = stations[stations.length - 1];
    const updatedAt = asText(first(
      live.updated_at, live.updatedAt, live.last_updated_at, live.lastUpdatedAt,
      live.last_seen_time, live.lastSeenTime, live.last_seen_at, live.lastSeenAt,
      live.last_update, live.lastUpdate, live.last_update_time, live.lastUpdateTime,
      live.updated_time, live.updatedTime, live.observed_at, live.observedAt, live.timestamp,
      live.meta && asRecord(live.meta).timestamp, live.meta && asRecord(live.meta).last_seen_time,
    ));
    const trainName = asText(first(
      live.train_name, live.trainName, schedule.train_name, schedule.trainName,
      schedule.name, live.name,
    ), number);
    const lastSeen = parseObservationTimestamp(updatedAt);
    const observationAge = lastSeen === null ? null : Date.now() - lastSeen;
    const hasFreshObservation = observationAge !== null && observationAge <= 3 * 60 * 1000 && observationAge >= -60 * 1000;
    const hasProviderLivePosition = trackedRunIsLive && Number.isFinite(asNumber(first(live.lat, live.latitude), NaN)) && Number.isFinite(asNumber(first(live.lng, live.longitude), NaN));
    // Do not treat an un-timestamped station label (often the destination echoed
    // by the provider) as the train's current position.
    const currentName = hasFreshObservation || hasProviderLivePosition ? reportedCurrentName : "";
    const currentIndex = currentName ? stations.findIndex((station) =>
      (currentCode && station.code === currentCode) ||
      station.name.toLowerCase() === currentName.toLowerCase(),
    ) : -1;
    const nextStationValue = first(live.nextStn, live.next_station);
    const nextStationRecord = asRecord(nextStationValue);
    const nextStationCode = asText(first(nextStationRecord.code, nextStationRecord.station_code, nextStationRecord.stationCode, nextStationRecord.stn_code, live.next_station_code, live.nextStnCode)).toUpperCase();
    const nextStationName = asText(first(nextStationRecord.name, nextStationRecord.station_name, nextStationRecord.stationName, nextStationRecord.stn_name, live.nextStnName, typeof nextStationValue === "string" && !/^[A-Z0-9]{2,6}$/.test(nextStationValue) ? nextStationValue : undefined, stations.find((station) => station.code === nextStationCode)?.name));

    const train: Train = {
      number,
      name: trainName,
      category: asText(first(schedule.type, schedule.category, live.type), "Indian Railways"),
      from: asText(first(originName, origin.code, schedule.from, schedule.source_station, stations[0]?.name), "—"),
      to: asText(first(destinationName, destination.code, schedule.to, schedule.destination_station_name, lastStation?.name), "—"),
      duration: asText(first(schedule.duration, schedule.travel_time, schedule.travelTime, schedule.total_time), "—"),
      scheduledDeparture: formatTime(first(schedule.departure_time, schedule.departureTime, schedule.src_departure, stations[0]?.departure)),
      scheduledArrival: formatTime(first(schedule.arrival_time, schedule.arrivalTime, schedule.dst_arrival, lastStation?.arrival)),
      travelClasses: Array.isArray(schedule.classes) ? schedule.classes.map(String) : [],
      runningDays: Array.isArray(schedule.running_days) ? schedule.running_days.map(String) : [],
      distance: asNumber(first(schedule.distance_km, schedule.distanceKm, schedule.distance, lastStation?.distance), NaN),
      stations,
      current: currentIndex,
      delay,
      live: {
        locationStatus: asText(first(live.location_status, live.locationStatus, live.position_status), "position-reported"),
        isLive: status === "running" && (hasFreshObservation || hasProviderLivePosition),
        updatedAt,
        freshness: hasFreshObservation ? "FRESH" : hasProviderLivePosition ? "PROVIDER_LIVE" : updatedAt ? "STALE" : "UNKNOWN",
        delayAvailable: delayValue !== undefined && delayValue !== null && Number.isFinite(Number(first(delayRecord.minutes, delayRecord.mins, delayValue))),
        // Provider date fields can be absent or use an unexpected display format.
        // The requested ISO date is already validated above, so never discard a valid
        // train response solely because its optional echoed date cannot be parsed.
        startDate: (() => {
          const providerDate = asText(first(live.date, live.start_date, live.startDate));
          if (!providerDate) return normalizeJourneyDate(date);
          try {
            return normalizeJourneyDate(providerDate);
          } catch {
            return normalizeJourneyDate(date);
          }
        })(),
        status,
        // Never present an un-timestamped provider status as confirmed last-known status.
        statusText: !(hasFreshObservation || hasProviderLivePosition) ? "Live status unavailable" : status === "running" ? "Running" : status === "end" || status === "completed" ? "Journey completed" : status === "not_started" ? "Not started" : status === "cancelled" ? "Cancelled" : status,
        trackingMode: "Loko",
        distanceCovered: asNumber(first(live.distance_covered, live.distanceCovered, live.curKm), 0),
        eta: asText(first(live.next_arrival, live.next_arrival_time, live.eta, live.expected_arrival)) || undefined,
        exceptions: [live.cancelled_info, live.rescheduled_info].filter(Boolean).map((item) => typeof item === "string" ? item : JSON.stringify(item)),
        previousStation: asText(first(live.previous_station, live.previousStation)),
        currentStation: currentName || (hasFreshObservation || hasProviderLivePosition ? currentCode : ""),
        nextStation: nextStationName || nextStationCode,
        nextStationCode,
        speedKmph: asNumber(first(live.speed, live.speed_kmph), NaN),
        latitude: asNumber(first(live.lat, live.latitude), NaN),
        longitude: asNumber(first(live.lng, live.longitude), NaN),
      },
    };

    const liveErrorMessage = liveError instanceof Error ? liveError.message : liveError ? "Loko live status is unavailable." : null;
    const liveErrorStatus = liveError instanceof LokoApiError ? liveError.status : liveError ? 503 : 200;
    return {
      train,
      error: liveErrorMessage,
      status: liveErrorStatus,
      code: liveError ? (liveErrorStatus === 400 ? "LOKO_INVALID_REQUEST" : "LOKO_REQUEST_FAILED") : null,
    };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Unable to reach Loko.";
    const status = cause instanceof LokoApiError ? cause.status : 503;
    return { train: null, error: message, status, code: status === 400 ? "LOKO_INVALID_REQUEST" : "LOKO_REQUEST_FAILED" };
  }
}
