import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Train, Station } from "./train-data";
import { trainNumberSchema } from "./train-search";

const API_BASE = "https://railway-engine.apkscope.workers.dev";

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

const envelopeSchema = z.object({
  status: z.string(),
  data: z.unknown().optional(),
  error: z.object({
    code: z.string().optional(),
    message: z.string().optional(),
  }).nullable().optional(),
});

const stationSchema = z.object({
  code: z.string(),
  name: z.string(),
});

const routeSchema = z.object({
  trainNumber: z.string(),
  stops: z.array(z.object({
    sequence: z.number(),
    station: stationSchema,
    isHalt: z.boolean().optional(),
    scheduledArrival: z.string().nullable().optional(),
    scheduledDeparture: z.string().nullable().optional(),
    actualArrival: z.string().nullable().optional(),
    actualDeparture: z.string().nullable().optional(),
    journeyDay: z.number().optional(),
    platform: z.union([z.string(), z.number()]).nullable().optional(),
    distanceKm: z.number().nullable().optional(),
  })),
});

const scheduleSchema = z.object({
  trainNumber: z.string(),
  trainName: z.string(),
  origin: stationSchema,
  destination: stationSchema,
  departureTime: z.string(),
  arrivalTime: z.string(),
  travelTime: z.string(),
});

const liveSchema = z.object({
  trainNumber: z.string(),
  trainName: z.string(),
  journeyDate: z.string(),
  status: z.string(),
  currentStation: stationSchema.nullable().optional(),
  speedKmph: z.number().nullable().optional(),
  delayMinutes: z.number().nullable().optional(),
  delay: z.object({
    minutes: z.number(),
  }).optional(),
  freshness: z.object({
    updatedAt: z.string().optional(),
    observedAt: z.string().optional(),
    state: z.string().optional(),
  }).optional(),
  routeProgress: z.object({
    completedStops: z.number().optional(),
  }).optional(),
  exceptions: z.array(z.unknown()).optional(),
  source: z.string().optional(),
});


async function callApi(
endpoint: string,
  apiKey: string,
  date: string,
) {
  const url = `${API_BASE}${endpoint}?date=${encodeURIComponent(date)}`;

  console.log("RailEngine API URL:", endpoint);

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "x-api-key": apiKey,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(20000),
  });

  console.log("RailEngine HTTP STATUS:", response.status);
;const body: unknown = await response.json();
  const parsed = envelopeSchema.safeParse(body);
console.log("RailEngine RESPONSE:", body)
  if (!parsed.success) {
    throw new Error("INVALID_RESPONSE");
  }

  if (
    !response.ok ||
    !["SUCCESS", "STALE_DATA"].includes(parsed.data.status)
  ) {
    throw new Error(
      parsed.data.error?.code ?? `HTTP_${response.status}`,
    );
  }

  if (!parsed.data.data) {
    throw new Error("EMPTY_RESPONSE");
  }

  return parsed.data.data;
}

export const getLiveTrain = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }): Promise<LiveResult> => {
    const apiKey = process.env["RAILENGINE_API_KEY"];

    if (!apiKey) {
      return {
        train: null,
        error: "RailEngine API key is missing.",
        status: 503,
        code: "API_KEY_MISSING",
      };
    }

    try {
      const number = encodeURIComponent(data.number);

      // Sequential calls to avoid simultaneous provider requests.
     console.log("TESTING LIVE STATUS"); const liveRaw = await callApi(
        `/v1/train/${number}/status`,
        apiKey,
        data.date,
      );

      let scheduleRaw: unknown = null;

try {
  scheduleRaw = await callApi(
    `/v1/train/${number}/schedule`,
    apiKey,
    data.date,
  );
} catch (error) {
  console.warn("Schedule unavailable:", error);
}

      let routeRaw: unknown = null;

try {
  routeRaw = await callApi(
    `/v1/train/${number}/route`,
    apiKey,
    data.date,
  );
} catch (error) {
  console.warn("Route unavailable:", error);
}

      const live = liveSchema.parse(liveRaw);
      const schedule = scheduleSchema.parse(scheduleRaw);
      const route = routeRaw
  ? routeSchema.parse(routeRaw)
  : null;

     const stations: Station[] = (route?.stops ?? []).map((stop) => ({
        isHalt: stop.isHalt,
        name: stop.station.name,
        code: stop.station.code,
        arrival: stop.scheduledArrival ?? "",
        departure: stop.scheduledDeparture ?? "",
        actualArrival: stop.actualArrival ?? undefined,
        actualDeparture: stop.actualDeparture ?? undefined,
        distance: stop.distanceKm ?? 0,
        platform: stop.platform == null
          ? ""
          : String(stop.platform),
        arrivalDay: stop.journeyDay,
        departureDay: stop.journeyDay,
        provenance: "RailEngine",
      }));

      const currentCode = live.currentStation?.code;

      const currentIndex = stations.findIndex(
        (station) => station.code === currentCode,
      );

      const currentStation =
        currentIndex >= 0 ? stations[currentIndex] : undefined;

      const lastStation = stations[stations.length - 1];

      const train: Train = {
        number: live.trainNumber,
        name: live.trainName || schedule.trainName,
        category: "Express",
        from: schedule.origin.name,
        to: schedule.destination.name,
        duration: schedule.travelTime,
        distance: lastStation?.distance ?? 0,
        stations,
        current: currentIndex >= 0
          ? currentIndex
          : live.routeProgress?.completedStops ?? 0,
        delay: live.delay?.minutes ?? live.delayMinutes ?? 0,
        live: {
          locationStatus: live.freshness?.state ?? "UNKNOWN",
          isLive: live.freshness?.state === "LIVE",
          updatedAt:
            live.freshness?.updatedAt ??
            live.freshness?.observedAt ??
            "",
          startDate: live.journeyDate,
          status: live.status,
          statusText: live.status,
          trackingMode: live.source ?? "RailEngine",
          distanceCovered: currentStation?.distance ?? 0,
          exceptions: (live.exceptions ?? []).map((item) =>
            typeof item === "string"
              ? item
              : JSON.stringify(item),
          ),
        },
      };

      return {
        train,
        error: null,
        status: 200,
        code: null,
      };
    } catch (error) {
      const code = error instanceof Error
        ? error.message
        : "UNKNOWN_ERROR";

      const messages: Record<string, string> = {
        INVALID_REQUEST: "Invalid train number or journey date.",
        TRAIN_NOT_FOUND: "Train not found.",
        RATE_LIMITED: "RailEngine request limit reached. Try again later.",
        PROVIDER_RATE_LIMITED: "Train data provider is rate limited. Please try again later.",
        PROVIDER_UNAVAILABLE: "RailEngine provider is temporarily unavailable.",
        UNAUTHORIZED: "RailEngine API key is invalid.",
        FORBIDDEN: "RailEngine API access is not allowed.",
        INVALID_RESPONSE: "RailEngine returned an unsupported response.",
        EMPTY_RESPONSE: "RailEngine returned empty data.",
        API_KEY_MISSING: "RailEngine API key is missing.",
      };

      const httpStatus =
        code === "RATE_LIMITED" ||
        code === "PROVIDER_RATE_LIMITED" ? 429 :
        code === "TRAIN_NOT_FOUND" ? 404 :
        code === "INVALID_REQUEST" ? 400 : 503;

      console.error("RailEngine request failed:", code);

      return {
        train: null,
        error: messages[code] ??
          "Unable to fetch train information. Please try again.",
        status: httpStatus,
        code,
      };
    }
  });
