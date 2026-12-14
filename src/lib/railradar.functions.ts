
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Train } from "./train-data";
import { trainNumberSchema } from "./train-search";

const API_BASE = "https://railway-engine.apkscope.workers.dev";

const inputSchema = z.object({
  number: trainNumberSchema,
  date: z.iso.date(),
});

const stationSchema = z.object({
  code: z.string(),
  name: z.string(),
}).passthrough();

const statusDataSchema = z.object({
  trainNumber: z.string(),
  trainName: z.string(),
  state: z.string().optional(),
  freshness: z.string().optional(),
  delayMinutes: z.number().optional(),
  currentStation: stationSchema.nullish(),
  routeProgress: z.object({
    completedStops: z.number().optional(),
    totalStops: z.number().optional(),
    percent: z.number().optional(),
  }).nullish(),
  journeyDate: z.string().optional(),
  speedKmph: z.number().optional(),
  exceptions: z.array(z.unknown()).optional(),
}).passthrough();

const routeDataSchema = z.object({
  trainNumber: z.string(),
  stops: z.array(z.object({
    sequence: z.number(),
    station: stationSchema,
    isHalt: z.boolean().optional(),
    scheduledArrival: z.string().nullish(),
    scheduledDeparture: z.string().nullish(),
    actualArrival: z.string().nullish(),
    actualDeparture: z.string().nullish(),
    journeyDay: z.number().nullish(),
    platform: z.union([z.string(), z.number()]).nullish(),
    distanceKm: z.number().nullish(),
  }).passthrough()).min(1),
}).passthrough();

const envelopeSchema = z.object({
  status: z.string(),
  data: z.unknown().optional(),
  error: z.object({
    code: z.string().optional(),
    message: z.string().optional(),
  }).nullish(),
});

export type LiveResult = {
  train: Train | null;
  error: string | null;
  status: number;
  code: string | null;
};

function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  if (/^\d{2}:\d{2}$/.test(value)) return value;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function failure(
  error: string,
  status: number,
  code: string,
): LiveResult {
  return { train: null, error, status, code };
}

export const getLiveTrain = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }): Promise<LiveResult> => {
    const apiKey = process.env["RAILENGINE_API_KEY"];

    if (!apiKey) {
      return failure(
        "RailEngine API key is not configured.",
        503,
        "API_KEY_MISSING",
      );
    }

    const headers = {
      "x-api-key": apiKey,
      accept: "application/json",
    };

    try {
      const number = encodeURIComponent(data.number);
      const date = encodeURIComponent(data.date);

      const [statusResponse, routeResponse] = await Promise.all([
        fetch(
          `${API_BASE}/v1/train/${number}/status?date=${date}`,
          {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(20000),
          },
        ),
        fetch(
          `${API_BASE}/v1/train/${number}/route?date=${date}`,
          {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(20000),
          },
        ),
      ]);

      const [statusBody, routeBody] = await Promise.all([
        statusResponse.json(),
        routeResponse.json(),
      ]);

      const statusEnvelope = envelopeSchema.safeParse(statusBody);
      const routeEnvelope = envelopeSchema.safeParse(routeBody);

      if (!statusEnvelope.success) {
        return failure("Invalid live status response.", 502, "INVALID_RESPONSE");
      }

      if (
        !statusResponse.ok ||
        !["SUCCESS", "STALE_DATA"].includes(statusEnvelope.data.status)
      ) {
        return failure(
          statusEnvelope.data.error?.message ?? "Live status unavailable.",
          statusResponse.status,
          statusEnvelope.data.error?.code ?? statusEnvelope.data.status,
        );
      }

      if (!routeEnvelope.success || !routeResponse.ok ||
          !["SUCCESS", "STALE_DATA"].includes(routeEnvelope.data.status)) {
        return failure(
          routeEnvelope.success
            ? routeEnvelope.data.error?.message ?? "Train route unavailable."
            : "Invalid route response.",
          routeResponse.status || 502,
          routeEnvelope.success
            ? routeEnvelope.data.error?.code ?? "ROUTE_UNAVAILABLE"
            : "INVALID_ROUTE_RESPONSE",
        );
      }

      const live = statusDataSchema.safeParse(statusEnvelope.data.data);
      const route = routeDataSchema.safeParse(routeEnvelope.data.data);

      if (!live.success || !route.success) {
        console.error("RailEngine schema mismatch", {
          live: live.success ? null : live.error.message,
          route: route.success ? null : route.error.message,
        });

        return failure(
          "RailEngine response format is not supported.",
          502,
          "INVALID_RESPONSE",
        );
      }

      const info = live.data;
      const stops = [...route.data.stops].sort(
        (a, b) => a.sequence - b.sequence,
      );

      const currentIndex = info.currentStation
        ? stops.findIndex(
            (stop) => stop.station.code === info.currentStation?.code,
          )
        : -1;

      const completedStops = info.routeProgress?.completedStops;

      const finalIndex = currentIndex >= 0
        ? currentIndex
        : completedStops !== undefined
          ? Math.max(0, Math.min(completedStops - 1, stops.length - 1))
          : -1;

      const state = info.state ?? "UNKNOWN";
      const freshness = info.freshness ?? "UNKNOWN";
      const isLive = freshness === "LIVE" || freshness === "RECENT";

      const statusText = info.currentStation?.name
        ? `At ${info.currentStation.name}`
        : state.replace(/[-_]/g, " ");

      const firstStop = stops[0];
      const lastStop = stops[stops.length - 1];

      const train: Train = {
        number: info.trainNumber,
        name: info.trainName,
        category: "Express",
        from: firstStop?.station.name ?? "Unknown",
        to: lastStop?.station.name ?? "Unknown",
        duration: "—",
        distance: lastStop?.distanceKm ?? 0,
        current: state.toUpperCase() === "COMPLETED"
          ? stops.length - 1
          : finalIndex,
        delay: info.delayMinutes ?? 0,

        live: {
          locationStatus: freshness.toLowerCase(),
          isLive,
          updatedAt: "",
          startDate: info.journeyDate ?? data.date,
          status: state,
          statusText,
          trackingMode: "railengine",
          distanceCovered:
            finalIndex >= 0
              ? stops[finalIndex]?.distanceKm ?? 0
              : 0,
          exceptions: (info.exceptions ?? []).map((item) => {
            if (typeof item === "string") return item;

            if (typeof item === "object" && item !== null) {
              const value = item as Record<string, unknown>;
              return String(
                value["message"] ?? value["type"] ?? "Journey exception reported",
              );
            }

            return "Journey exception reported";
          }),
        },

        stations: stops.map((stop, index) => ({
          isHalt: stop.isHalt,
          name: stop.station.name,
          code: stop.station.code,
          arrival: formatTime(stop.scheduledArrival),
          departure: formatTime(stop.scheduledDeparture),
          actualArrival: formatTime(stop.actualArrival),
          actualDeparture: formatTime(stop.actualDeparture),
          distance: stop.distanceKm ?? 0,
          platform: stop.platform == null ? "—" : String(stop.platform),
          provenance: "railengine",
          status:
            index < finalIndex
              ? "completed"
              : index === finalIndex
                ? "current"
                : "upcoming",
          arrivalDay: stop.journeyDay ?? 1,
          departureDay: stop.journeyDay ?? 1,
        })),
      };

      return {
        train,
        error: null,
        status: 200,
        code: freshness === "STALE" ? "STALE_DATA" : null,
      };
    } catch (error) {
      console.error(
        "RailEngine request failed:",
        error instanceof Error ? error.message : "Unknown error",
      );

      return failure(
        "Unable to connect to RailEngine. Please try again.",
        503,
        "NETWORK_ERROR",
      );
    }
  });
