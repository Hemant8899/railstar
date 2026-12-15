import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Train, Station } from "./train-data";
import { trainNumberSchema } from "./train-search";

const API_BASE = "https://connector-gateway.lovable.dev/udc_railradar";

const inputSchema = z.object({
  number: trainNumberSchema,
  date: z.iso.date(),
});

export type LiveResult = {
  train: Train | null;
  error: string | null;
  status: number;
  code: string | null;
};

const stationSchema = z.object({
  code: z.string(),
  name: z.string(),
});

const routeStopSchema = z.object({
  sequence: z.number(),
  stationCode: z.string(),
  stationName: z.string(),
  isHalt: z.boolean().optional(),
  scheduledArrival: z.string().nullable().optional(),
  scheduledDeparture: z.string().nullable().optional(),
  actualArrival: z.string().nullable().optional(),
  actualDeparture: z.string().nullable().optional(),
  provenance: z.string().optional(),
  status: z.string().optional(),
  arrivalDay: z.number().optional(),
  departureDay: z.number().optional(),
  platform: z.union([z.string(), z.number()]).nullable().optional(),
  distance: z.number().nullable().optional(),
});

const liveDataSchema = z.object({
  trainNumber: z.string(),
  trainName: z.string().optional(),
  startDate: z.string(),
  lastUpdatedAt: z.string().optional(),
  status: z.enum(["running", "not-started", "completed", "cancelled"]).or(z.string()),
  train: z.object({
    number: z.string().optional(),
    name: z.string().optional(),
    type: z.string().optional(),
    category: z.string().optional(),
    source: stationSchema.optional(),
    destination: stationSchema.optional(),
    distance: z.number().optional(),
    duration: z.number().optional(),
  }).optional(),
  currentLocation: z.object({
    stationCode: z.string().optional(),
    stationName: z.string().optional(),
    sequence: z.number().optional(),
    status: z.string().optional(),
    distanceFromOriginKm: z.number().optional(),
    speedKmh: z.number().optional(),
  }).nullable().optional(),
  delayMinutes: z.number().optional(),
  trackingMode: z.string().optional(),
  route: z.array(routeStopSchema).optional(),
  exceptions: z.array(z.unknown()).optional(),
  isLive: z.boolean().optional(),
});

const gatewayEnvelopeSchema = z.object({
  success: z.boolean(),
  data: z.unknown().optional(),
  error: z.object({
    code: z.string().optional(),
    message: z.string().optional(),
  }).optional(),
});

function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  const match = value.match(/T(\d{2}:\d{2})/);
  if (match?.[1]) return match[1];
  return /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5) : "—";
}

function journeyDay(value: string | null | undefined, startDate: string): number | undefined {
  if (!value) return undefined;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match?.[1]) return undefined;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const current = Date.parse(`${match[1]}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(current)) return undefined;
  return Math.max(1, Math.round((current - start) / 86_400_000) + 1);
}

function formatDuration(minutes: number | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return "Unavailable";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hours ? `${hours}h ${mins}m` : `${mins}m`;
}

function mapError(code: string): { message: string; status: number } {
  const errors: Record<string, { message: string; status: number }> = {
    INVALID_REQUEST: { message: "Invalid train number or journey date.", status: 400 },
    VALIDATION_ERROR: { message: "Invalid train number or journey date.", status: 400 },
    TRAIN_NOT_FOUND: { message: "Train not found for the selected journey date.", status: 404 },
    NOT_FOUND: { message: "Train not found for the selected journey date.", status: 404 },
    TRAIN_NOT_RUNNING: { message: "This train is not scheduled to run on the selected date.", status: 422 },
    RATE_LIMITED: { message: "RailRadar request limit reached. Try again later.", status: 429 },
    TOO_MANY_REQUESTS: { message: "RailRadar request limit reached. Try again later.", status: 429 },
    UNAUTHORIZED: { message: "RailRadar API connection is unauthorized. Check the connected API key.", status: 401 },
    FORBIDDEN: { message: "RailRadar API access is not allowed. Check the plan or connection.", status: 403 },
    PROVIDER_UNAVAILABLE: { message: "RailRadar is temporarily unavailable. Please try again later.", status: 503 },
  };
  return errors[code] ?? {
    message: "Unable to fetch train information. Please try again.",
    status: 503,
  };
}

export const getLiveTrain = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }): Promise<LiveResult> => {
    const gatewayKey = process.env["LOVABLE_API_KEY"];
    const connectionKey = process.env["UDC_RAILRADAR_API_KEY"];

    if (!gatewayKey || !connectionKey) {
      return {
        train: null,
        error: "RailRadar connection is missing. Check LOVABLE_API_KEY and UDC_RAILRADAR_API_KEY in server secrets.",
        status: 503,
        code: "API_KEY_MISSING",
      };
    }

    try {
      const number = encodeURIComponent(data.number);
      const url = `${API_BASE}/v1/trains/${number}/live?date=${encodeURIComponent(data.date)}&haltsOnly=false`;
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          "X-Connection-Api-Key": connectionKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(20000),
        redirect: "manual",
      });

      const text = await response.text();
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new Error("INVALID_RESPONSE");
      }

      const envelope = gatewayEnvelopeSchema.safeParse(raw);
      if (!envelope.success) throw new Error("INVALID_RESPONSE");

      if (!response.ok || !envelope.data.success) {
        const code = envelope.data.error?.code ??
          (response.status === 429 ? "RATE_LIMITED" :
            response.status === 401 ? "UNAUTHORIZED" :
              response.status === 403 ? "FORBIDDEN" :
                response.status === 404 ? "TRAIN_NOT_FOUND" :
                  response.status === 422 ? "TRAIN_NOT_RUNNING" : `HTTP_${response.status}`);
        const mapped = mapError(code);
        return { train: null, error: mapped.message, status: response.status || mapped.status, code };
      }

      // The connector wraps RailRadar's own { success, data } response in its data field.
      const inner = z.object({
        success: z.boolean().optional(),
        data: z.unknown().optional(),
        error: z.object({
          code: z.string().optional(),
          message: z.string().optional(),
        }).optional(),
      }).passthrough().safeParse(envelope.data.data);

      if (!inner.success) throw new Error("INVALID_RESPONSE");
      if (inner.data.success === false) {
        const code = inner.data.error?.code ?? "PROVIDER_UNAVAILABLE";
        const mapped = mapError(code);
        return { train: null, error: inner.data.error?.message ?? mapped.message, status: mapped.status, code };
      }

      const liveRaw = inner.data.data ?? envelope.data.data;
      const parsed = liveDataSchema.safeParse(liveRaw);
      if (!parsed.success) throw new Error("INVALID_RESPONSE");

      const live = parsed.data;
      const stations: Station[] = (live.route ?? []).map((stop) => ({
        isHalt: stop.isHalt,
        name: stop.stationName,
        code: stop.stationCode,
        arrival: formatTime(stop.scheduledArrival),
        departure: formatTime(stop.scheduledDeparture),
        actualArrival: stop.actualArrival ? formatTime(stop.actualArrival) : undefined,
        actualDeparture: stop.actualDeparture ? formatTime(stop.actualDeparture) : undefined,
        distance: stop.distance ?? 0,
        platform: stop.platform == null ? "—" : String(stop.platform),
        arrivalDay: stop.arrivalDay ?? journeyDay(stop.scheduledArrival, live.startDate),
        departureDay: stop.departureDay ?? journeyDay(stop.scheduledDeparture, live.startDate),
        provenance: stop.provenance ?? (stop.actualArrival || stop.actualDeparture ? "observed" : undefined),
        status: stop.status,
      }));

      const currentCode = live.currentLocation?.stationCode;
      const currentIndex = stations.findIndex((station) => station.code === currentCode);
      const currentStation = currentIndex >= 0 ? stations[currentIndex] : undefined;
      const lastStation = stations[stations.length - 1];
      const trainName = live.trainName ?? live.train?.name ?? "Unknown Train";
      const exceptions = (live.exceptions ?? []).map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "message" in item && typeof item.message === "string") {
          return item.message;
        }
        return JSON.stringify(item);
      });

      const train: Train = {
        number: live.trainNumber,
        name: trainName,
        category: live.train?.category ?? live.train?.type ?? "Express",
        from: live.train?.source?.name ?? "",
        to: live.train?.destination?.name ?? "",
        duration: formatDuration(live.train?.duration),
        distance: live.train?.distance ?? lastStation?.distance ?? 0,
        stations,
        current: currentIndex >= 0 ? currentIndex : Math.max(0, (live.currentLocation?.sequence ?? 1) - 1),
        delay: live.delayMinutes ?? 0,
        live: {
          locationStatus: live.currentLocation?.status ?? live.status,
          isLive: live.isLive ?? live.status === "running",
          updatedAt: live.lastUpdatedAt ?? "",
          startDate: live.startDate,
          status: live.status,
          statusText: live.status === "running" ? "Running" :
            live.status === "not-started" ? "Not started" :
              live.status === "completed" ? "Journey completed" :
                live.status === "cancelled" ? "Cancelled" : live.status,
          trackingMode: live.trackingMode ?? "RailRadar",
          distanceCovered: live.currentLocation?.distanceFromOriginKm ?? currentStation?.distance ?? 0,
          exceptions,
        },
      };

      return { train, error: null, status: 200, code: null };
    } catch (error) {
      const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
      const mapped = mapError(code);
      console.error("RailRadar live request failed:", code);
      return {
        train: null,
        error: code === "INVALID_RESPONSE"
          ? "RailRadar returned an unsupported response format."
          : mapped.message,
        status: mapped.status,
        code,
      };
    }
  });
