import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Train, Station } from "./train-data";
import { trainNumberSchema } from "./train-search";

const API_BASE = "https://railway-engine.apkscope.workers.dev";
const inputSchema = z.object({ number: trainNumberSchema, date: z.iso.date() });

export type LiveResult = {
  train: Train | null;
  error: string | null;
  status: number;
  code: string | null;
};

type JsonRecord = Record<string, unknown>;
const envelopeSchema = z
  .object({
    status: z.string(),
    data: z.unknown().optional(),
    error: z
      .object({ code: z.string().optional(), message: z.string().optional() })
      .nullable()
      .optional(),
    meta: z
      .object({ generatedAt: z.string().optional(), source: z.string().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}
function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}
function num(value: unknown, fallback = 0): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}
function formatTime(value: unknown): string {
  const raw = text(value);
  if (!raw) return "—";
  const iso = raw.match(/T(\d{2}:\d{2})/);
  if (iso?.[1]) return iso[1];
  return /^\d{2}:\d{2}/.test(raw) ? raw.slice(0, 5) : "—";
}
function journeyDay(value: unknown, startDate: string): number | undefined {
  const date = text(value).match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  if (!date) return undefined;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const current = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(start) && Number.isFinite(current)
    ? Math.max(1, Math.round((current - start) / 86_400_000) + 1)
    : undefined;
}
function mapError(code: string, message?: string): { message: string; status: number } {
  if (code === "INVALID_REQUEST" && /api.?key|x-api-key/i.test(message ?? "")) {
    return {
      message:
        "RailEngine API key is missing or invalid. Add a valid RAILENGINE_API_KEY in Vercel Environment Variables.",
      status: 401,
    };
  }
  const errors: Record<string, { message: string; status: number }> = {
    INVALID_REQUEST: { message: "Invalid train number or journey date.", status: 400 },
    TRAIN_NOT_FOUND: { message: "Train not found for the selected journey date.", status: 404 },
    NOT_FOUND: { message: "Train not found for the selected journey date.", status: 404 },
    RATE_LIMITED: { message: "RailEngine request limit reached. Try again later.", status: 429 },
    UNAUTHORIZED: {
      message: "RailEngine API key is invalid. Check RAILENGINE_API_KEY in Vercel.",
      status: 401,
    },
    FORBIDDEN: { message: "RailEngine API access is not allowed.", status: 403 },
    PROVIDER_UNAVAILABLE: {
      message: "RailEngine data provider is temporarily unavailable.",
      status: 503,
    },
  };
  return (
    errors[code] ?? {
      message: message || "Unable to fetch train information from RailEngine.",
      status: 503,
    }
  );
}
async function railRequest(path: string, apiKey: string) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers: { "x-api-key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  const raw: unknown = await response.json().catch(() => null);
  const parsed = envelopeSchema.safeParse(raw);
  if (!parsed.success) throw new Error("RailEngine returned an unsupported response format.");
  return { response, body: parsed.data };
}

export const getLiveTrain = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }): Promise<LiveResult> => {
    const apiKey = process.env["RAILENGINE_API_KEY"] ?? process.env["RAIL_ENGINE_API_KEY"];
    if (!apiKey) {
      return {
        train: null,
        error:
          "RailEngine API key is missing. Add RAILENGINE_API_KEY in Vercel Environment Variables.",
        status: 503,
        code: "API_KEY_MISSING",
      };
    }
    try {
      const number = encodeURIComponent(data.number);
      const date = encodeURIComponent(data.date);
      const liveResult = await railRequest(`/v1/train/${number}/status?date=${date}`, apiKey);
      const envelope = liveResult.body;
      const liveData = record(envelope.data);
      if (
        !liveResult.response.ok ||
        (envelope.status !== "SUCCESS" && envelope.status !== "STALE_DATA")
      ) {
        const code =
          envelope.error?.code ??
          (liveResult.response.status === 401
            ? "UNAUTHORIZED"
            : liveResult.response.status === 429
              ? "RATE_LIMITED"
              : liveResult.response.status === 404
                ? "TRAIN_NOT_FOUND"
                : "PROVIDER_UNAVAILABLE");
        const mapped = mapError(code, envelope.error?.message);
        return {
          train: null,
          error: mapped.message,
          status: liveResult.response.status || mapped.status,
          code,
        };
      }

      // Route provides the complete stop-by-stop timetable. Keep live status usable
      // even when this optional endpoint is temporarily unavailable.
      let routeData: JsonRecord = {};
      try {
        const routeResult = await railRequest(`/v1/train/${number}/route?date=${date}`, apiKey);
        if (routeResult.response.ok && routeResult.body.status === "SUCCESS")
          routeData = record(routeResult.body.data);
      } catch (routeError) {
        console.warn(
          "RailEngine route request unavailable; live status will be shown without route:",
          routeError,
        );
      }

      let scheduleData: JsonRecord = {};
      try {
        const scheduleResult = await railRequest(
          `/v1/train/${number}/schedule?date=${date}`,
          apiKey,
        );
        if (scheduleResult.response.ok && scheduleResult.body.status === "SUCCESS") {
          scheduleData = record(scheduleResult.body.data);
        }
      } catch (scheduleError) {
        console.warn(
          "RailEngine schedule request unavailable; continuing with route data:",
          scheduleError,
        );
      }

      const route = record(liveData.route);
      const stopsRaw = Array.isArray(routeData.stops)
        ? routeData.stops
        : Array.isArray(route.stops)
          ? route.stops
          : [];
      const stations: Station[] = stopsRaw.map((item) => {
        const stop = record(item);
        const station = record(stop.station);
        const scheduledArrival = stop.scheduledArrival ?? stop.scheduled_arrival;
        const scheduledDeparture = stop.scheduledDeparture ?? stop.scheduled_departure;
        const actualArrival = stop.actualArrival ?? stop.actual_arrival;
        const actualDeparture = stop.actualDeparture ?? stop.actual_departure;
        const stopDate = stop.date ?? stop.scheduledArrival ?? stop.scheduledDeparture;
        const day = num(stop.journeyDay ?? stop.journey_day, journeyDay(stopDate, data.date) ?? 1);
        const platform = stop.platform ?? stop.platformNumber ?? stop.platform_number;
        return {
          name: text(station.name ?? stop.stationName ?? stop.station_name, "Unknown station"),
          code: text(station.code ?? stop.stationCode ?? stop.station_code),
          isHalt:
            typeof stop.isHalt === "boolean"
              ? stop.isHalt
              : typeof stop.is_halt === "boolean"
                ? stop.is_halt
                : undefined,
          arrival: formatTime(scheduledArrival),
          departure: formatTime(scheduledDeparture),
          actualArrival: actualArrival ? formatTime(actualArrival) : undefined,
          actualDeparture: actualDeparture ? formatTime(actualDeparture) : undefined,
          distance: num(stop.distanceKm ?? stop.distance_km),
          platform: platform == null || platform === "" ? "—" : text(platform),
          arrivalDay: day,
          departureDay: day,
          provenance: actualArrival || actualDeparture ? "observed" : undefined,
        };
      });

      const origin = record(liveData.origin);
      const destination = record(liveData.destination);
      const current = record(liveData.currentStation);
      const previous = record(liveData.previousStation);
      const next = record(liveData.nextStation);
      const freshness = record(liveData.freshness);
      // RailEngine documents freshness as LIVE/RECENT/STALE (string); tolerate
      // the object form too, but never treat an unknown value as live.
      const freshnessValue = text(liveData.freshness, text(freshness.state)).toUpperCase();
      const delay = record(liveData.delay);
      const progress = record(liveData.routeProgress);
      const currentCode = text(current.code);
      const currentIndex = stations.findIndex(
        (station) => station.code.toUpperCase() === currentCode.toUpperCase(),
      );
      const completedStops = num(progress.completedStops, 0);
      const fallbackIndex =
        stations.length > 0 && completedStops > 0
          ? Math.min(completedStops - 1, stations.length - 1)
          : -1;
      const resolvedIndex = currentIndex >= 0 ? currentIndex : fallbackIndex;
      const state = text(liveData.status ?? liveData.state, "UNKNOWN").toUpperCase();
      const freshnessState =
        freshnessValue || (envelope.status === "STALE_DATA" ? "STALE" : "UNKNOWN");
      const locationStatus = text(current.status ?? current.state, "unknown").toLowerCase();
      const exceptions = Array.isArray(liveData.exceptions)
        ? liveData.exceptions.map((item) =>
            typeof item === "string" ? item : text(record(item).message, JSON.stringify(item)),
          )
        : [];
      const lastStation = stations[stations.length - 1];
      const eta = record(liveData.eta);
      const position = record(liveData.position);
      const train: Train = {
        number: text(liveData.trainNumber, data.number),
        name: text(liveData.trainName, "Unknown Train"),
        category: "Indian Railways",
        from: text(origin.name ?? origin.code, stations[0]?.name ?? ""),
        to: text(destination.name ?? destination.code, lastStation?.name ?? ""),
        duration: text(scheduleData.travelTime, text(routeData.travelTime, "Unavailable")),
        scheduledDeparture: text(scheduleData.departureTime),
        scheduledArrival: text(scheduleData.arrivalTime),
        travelClasses: Array.isArray(scheduleData.classes)
          ? scheduleData.classes.map((item) => text(item)).filter(Boolean)
          : [],
        runningDays: Array.isArray(scheduleData.runningDays)
          ? scheduleData.runningDays.map((item) => text(item)).filter(Boolean)
          : [],
        distance: num(lastStation?.distance),
        stations,
        current: resolvedIndex,
        delay: num(delay.minutes, num(liveData.delayMinutes)),
        live: {
          locationStatus,
          isLive: state === "RUNNING" && (freshnessState === "LIVE" || freshnessState === "RECENT"),
          updatedAt: text(
            freshness.updatedAt,
            text(freshness.observedAt, text(liveData.observedAt, text(envelope.meta?.generatedAt))),
          ),
          startDate: text(liveData.journeyDate, data.date),
          status: state.toLowerCase(),
          statusText:
            state === "RUNNING"
              ? "Running"
              : state === "COMPLETED"
                ? "Journey completed"
                : state === "NOT_STARTED"
                  ? "Not started"
                  : state === "CANCELLED"
                    ? "Cancelled"
                    : state,
          trackingMode: "RailEngine",
          distanceCovered: num(stations[resolvedIndex]?.distance),
          exceptions,
          previousStation: text(previous.name ?? previous.code),
          nextStation: text(next.name ?? next.code),
          nextStationCode: text(next.code),
          eta: text(eta.value),
          speedKmph: num(liveData.speedKmph, NaN),
          freshness: freshnessState,
          confidence: text(liveData.confidence),
          latitude: num(position.latitude, NaN),
          longitude: num(position.longitude, NaN),
          progressPercent: num(progress.percent, NaN),
        },
      };
      return { train, error: null, status: 200, code: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
      console.error("RailEngine live request failed:", message);
      return {
        train: null,
        error: message.includes("unsupported response")
          ? message
          : "Unable to load train status from RailEngine. Check the API key and try again.",
        status: 503,
        code: "RAILENGINE_REQUEST_FAILED",
      };
    }
  });
