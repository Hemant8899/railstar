import { z } from "zod";
import type { Train } from "./train-data";
const stopSchema = z.object({
  isHalt: z.boolean().optional(),
  stationCode: z.string(),
  stationName: z.string(),
  sequence: z.number(),
  distance: z.number().default(0),
  scheduledArrival: z.string().optional(),
  scheduledDeparture: z.string().optional(),
  actualArrival: z.string().optional(),
  actualDeparture: z.string().optional(),
  arrivalDay: z.number().optional(),
  departureDay: z.number().optional(),
  status: z.string().optional(),
  platform: z.union([z.string(), z.number()]).optional(),
  provenance: z.string().optional(),
});
export const railRadarSchema = z.object({
  trainNumber: z.string(),
  trainName: z.string(),
  startDate: z.string(),
  lastUpdatedAt: z.string().optional(),
  status: z.string(),
  isLive: z.boolean(),
  trackingMode: z.string().optional(),
  delayMinutes: z.number().default(0),
  train: z.object({
    category: z.string().optional(),
    type: z.string().optional(),
    distance: z.number().default(0),
    duration: z.number().default(0),
    source: z.object({ name: z.string() }),
    destination: z.object({ name: z.string() }),
  }),
  currentLocation: z
    .object({
      stationName: z.string().optional(),
      stationCode: z.string().optional(),
      status: z.string().optional(),
      sequence: z.number().optional(),
      distanceFromOriginKm: z.number().optional(),
    })
    .nullish(),
  route: z.array(stopSchema).min(1),
  exceptions: z
    .array(z.object({ type: z.string().optional(), message: z.string().optional() }).passthrough())
    .default([]),
});
export function istTime(value: string | undefined): string {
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
export function mapRailRadar(input: z.infer<typeof railRadarSchema>): Train {
  const location = input.currentLocation;
  const currentIndex =
    location?.sequence === undefined
      ? -1
      : input.route.reduce(
          (latest, stop, index) => (stop.sequence <= (location.sequence ?? 0) ? index : latest),
          -1,
        );
  const state = input.status.replace(/[-_]/g, " ");
  const statusText =
    input.status !== "running"
      ? state.charAt(0).toUpperCase() + state.slice(1)
      : location?.stationName
        ? `${location.status === "at-station" ? "At" : "Near"} ${location.stationName}`
        : "Journey in progress";
  return {
    number: input.trainNumber,
    name: input.trainName,
    category: input.train.type ?? input.train.category ?? "Express",
    from: input.train.source.name,
    to: input.train.destination.name,
    distance: input.train.distance,
    duration: `${Math.floor(input.train.duration / 60)}h ${input.train.duration % 60}m`,
    current: input.status === "completed" ? input.route.length - 1 : currentIndex,
    delay: input.delayMinutes,
    live: {
      locationStatus: location?.status ?? "unknown",
      isLive: input.isLive,
      updatedAt: input.lastUpdatedAt ?? "",
      startDate: input.startDate,
      status: input.status,
      statusText,
      trackingMode: input.trackingMode ?? "schedule",
      distanceCovered: location?.distanceFromOriginKm ?? 0,
      exceptions: input.exceptions.map(
        (item) => item.message ?? item.type ?? "Journey disruption reported",
      ),
    },
    stations: input.route.map((stop) => ({
      ...(stop.isHalt === undefined ? {} : { isHalt: stop.isHalt }),
      name: stop.stationName,
      code: stop.stationCode,
      arrival: istTime(stop.scheduledArrival),
      departure: istTime(stop.scheduledDeparture),
      distance: stop.distance,
      platform: stop.platform === undefined ? "—" : String(stop.platform),
      actualArrival: istTime(stop.actualArrival),
      actualDeparture: istTime(stop.actualDeparture),
      provenance: stop.provenance ?? "scheduled",
      status: stop.status ?? "upcoming",
      arrivalDay: stop.arrivalDay ?? 1,
      departureDay: stop.departureDay ?? 1,
    })),
  };
}
