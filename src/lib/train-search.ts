import { z } from "zod";
import type { Train } from "./train-data";

export const trainNumberSchema = z
  .string()
  .trim()
  .regex(/^(?:\d{5}|\d{1,5}-SPL ?\d{1,3})$/i);
export const catalogInputSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("name"), query: z.string().trim().min(1).max(100) }),
  z.object({
    mode: z.literal("local"),
    city: z.enum(["Mumbai", "Kolkata", "Chennai", "Hyderabad"]),
  }),
  z.object({ mode: z.literal("stations"), query: z.string().trim().min(2).max(100) }),
  z
    .object({
      mode: z.literal("between"),
      from: z.string().regex(/^[A-Z0-9]{1,10}$/),
      to: z.string().regex(/^[A-Z0-9]{1,10}$/),
      date: z.iso.date(),
      type: z.enum(["all", "local", "express"]),
    })
    .refine((v) => v.from !== v.to, "Choose different departure and arrival stations."),
]);
export type SearchTrain = {
  number: string;
  name: string;
  type: string;
  from: string;
  to: string;
  departure: string;
  arrival: string;
  startDate: string;
  status: string;
};
export function journeyStartDate(date: string, stationDay: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - Math.max(0, stationDay - 1));
  return value.toISOString().slice(0, 10);
}
export function trackingStations(train: Train) {
  // NTES CPOS is descriptive provider text (for example, "Yet to start"),
  // not a normalized enum. A fresh, matched station observation is the
  // authoritative live gate; do not require status === "running".
  if (!train.live?.isLive || train.current < 0 || train.current >= train.stations.length)
    return { departed: undefined, crossing: undefined, arriving: undefined };
  const current = train.stations[train.current];
  const atStation = train.live.locationStatus === "at-station";
  return {
    departed: atStation
      ? train.stations
          .slice(0, train.current)
          .reverse()
          .find((s) => s.isHalt !== false)
      : train.stations
          .slice(0, train.current + 1)
          .reverse()
          .find((s) => s.isHalt !== false),
    crossing: current,
    arriving: train.stations.slice(train.current + 1).find((s) => s.isHalt !== false),
  };
}
