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
      .object({
        generatedAt: z.string().optional(),
        source: z.string().optional(),
        freshness: z.unknown().optional(),
      })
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
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
function nested(value: unknown): JsonRecord {
  return record(value);
}
function formatTime(value: unknown): string {
  const raw = text(value);
  if (!raw) return "—";
  const match = raw.match(/T(\d{2}:\d{2})/);
  if (match?.[1]) return match[1];
  return /^\d{2}:\d{2}/.test(raw) ? raw.slice(0, 5) : "—";
}
function journeyDay(value: unknown, startDate: string): number | undefined {
  const raw = text(value);
  const date = raw.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  if (!date) return undefined;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const current = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(start) && Number.isFinite(current)
    ? Math.max(1, Math.round((current - start) / 86_400_000) + 1)
    : undefined;
}
function durationMinutes(value: unknown): number | undefined {
  const raw = text(value);
  const match = raw.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?$/i);
  if (!match) return undefined;
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
}
function formatDuration(value: unknown): string {
  const raw = text(value);
  if (/\d/.test(raw)) return raw;
  const minutes = durationMinutes(value);
  if (minutes == null) return "Unavailable";
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
function mapError(code: string, message?: string): { message: string; status: number } {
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
async function railRequest(
  path: string,
  apiKey: string,
): Promise<{ response: Response; body: z.infer<typeof envelopeSchema> }> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers: { "x-api-key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
    redirect: "manual",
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
      // Live status is the primary request. Route data is optional: a route
      // endpoint failure must never blank an otherwise valid running status.
      const liveResult = await railRequest(`/v1/train/${number}/status?date=${date}`, apiKey);
      const liveEnvelope = liveResult.body;
      const liveData = record(liveEnvelope.data);
      const liveStatus = liveEnvelope.status;
      if (!liveResult.response.ok || (liveStatus !== "SUCCESS" && liveStatus !== "STALE_DATA")) {
        const code =
          liveEnvelope.error?.code ??
          (liveResult.response.status === 401
            ? "UNAUTHORIZED"
            : liveResult.response.status === 429
              ? "RATE_LIMITED"
              : liveResult.response.status === 404
                ? "TRAIN_NOT_FOUND"
                : "PROVIDER_UNAVAILABLE");
        const mapped = mapError(code, liveEnvelope.error?.message);
        return {
          train: null,
          error: mapped.message,
          status: liveResult.response.status || mapped.status,
          code,
        };
      }

      let routeData: JsonRecord = {};
      try {
        const routeResult = await railRequest(`/v1/train/${number}/route?date=${date}`, apiKey);
        if (routeResult.response.ok && routeResult.body.status === "SUCCESS") {
          routeData = record(routeResult.body.data);
        }
      } catch (routeError) {
        console.warn(
          "RailEngine route request unavailable; showing live status without route:",
          routeError,
        );
      }
      // Some provider responses include route stops with the live payload.
      const stopsRaw = Array.isArray(routeData.stops)
        ? routeData.stops
        : Array.isArray(record(liveData.route).stops)
          ? (record(liveData.route).stops as unknown[])
          : [];
      const stations: Station[] = stopsRaw.map((item) => {
        const stop = record(item);
        const station = record(stop.station);
        const scheduledArrival = stop.scheduledArrival ?? stop.scheduled_arrival;
        const scheduledDeparture = stop.scheduledDeparture ?? stop.scheduled_departure;
        const actualArrival = stop.actualArrival ?? stop.actual_arrival;
        const actualDeparture = stop.actualDeparture ?? stop.actual_departure;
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
          distance: num(stop.distanceKm, num(stop.distance_km)),
          platform:
            (stop.platform ?? stop.platformNumber ?? stop.platform_number) == null
              ? "—"
              : text(stop.platform ?? stop.platformNumber ?? stop.platform_number),
          arrivalDay: num(
            stop.journeyDay,
            num(stop.journey_day, journeyDay(scheduledArrival, data.date) ?? 1),
          ),
          departureDay: num(
            stop.journeyDay,
            num(stop.journey_day, journeyDay(scheduledDeparture, data.date) ?? 1),
          ),
          provenance: actualArrival || actualDeparture ? "observed" : undefined,
        };
      });

      const origin = nested(liveData.origin);
      const destination = nested(liveData.destination);
      const current = nested(liveData.currentStation);
      const freshness = nested(liveData.freshness);
      const delay = nested(liveData.delay);
      const progress = nested(liveData.routeProgress);
      const currentCode = text(current.code);
      const currentIndex = stations.findIndex((station) => station.code === currentCode);
      const progressIndex = Math.max(0, num(progress.completedStops) - 1);
      const resolvedIndex =
        currentIndex >= 0
          ? currentIndex
          : Math.min(progressIndex, Math.max(stations.length - 1, 0));
      const state = text(liveData.state, text(liveData.status, "UNKNOWN")).toUpperCase();
      const exceptions = Array.isArray(liveData.exceptions)
        ? liveData.exceptions.map((item) =>
            typeof item === "string" ? item : text(record(item).message, JSON.stringify(item)),
          )
        : [];
      const first = stations[0];
      const last = stations[stations.length - 1];
      const train: Train = {
        number: text(liveData.trainNumber, data.number),
        name: text(liveData.trainName, "Unknown Train"),
        category: "Indian Railways",
        from: text(origin.name, first?.name ?? ""),
        to: text(destination.name, last?.name ?? ""),
        duration: "Unavailable",
        distance: num(last?.distance, 0),
        stations,
        current: resolvedIndex,
        delay: num(delay.minutes, num(liveData.delayMinutes)),
        live: {
          locationStatus: state.toLowerCase(),
          isLive: state === "RUNNING",
          updatedAt: text(freshness.updatedAt, text(liveEnvelope.meta?.generatedAt)),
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
