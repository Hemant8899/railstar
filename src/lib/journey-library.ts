import { z } from "zod";
import type { Train, Station } from "./train-data";
import { trainNumberSchema } from "./train-search";

export const journeyReferenceSchema = z.object({
  number: trainNumberSchema,
  name: z.string().min(1),
  date: z.iso.date(),
});
export type JourneyReference = z.infer<typeof journeyReferenceSchema>;
export function journeyReference(train: Train): JourneyReference | null {
  if (!train.live) return null;
  const result = journeyReferenceSchema.safeParse({
    number: train.number,
    name: train.name,
    date: train.live.startDate,
  });
  return result.success ? result.data : null;
}
export function addRecent(
  previous: JourneyReference[],
  journey: JourneyReference,
): JourneyReference[] {
  return [
    journey,
    ...previous.filter((item) => item.number !== journey.number || item.date !== journey.date),
  ].slice(0, 10);
}

export function toggleSaved(
  previous: JourneyReference[],
  journey: JourneyReference,
): JourneyReference[] {
  const exists = previous.some(
    (item) => item.number === journey.number && item.date === journey.date,
  );
  return exists
    ? previous.filter((item) => item.number !== journey.number || item.date !== journey.date)
    : [journey, ...previous];
}

export function removeSaved(
  previous: JourneyReference[],
  journey: JourneyReference,
): JourneyReference[] {
  return previous.filter((item) => item.number !== journey.number || item.date !== journey.date);
}
export function readJourneys(value: string | null): JourneyReference[] {
  try {
    const parsed = z.array(journeyReferenceSchema).safeParse(JSON.parse(value ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
export function stationTime(
  station: Station,
  kind: "arrival" | "departure",
  observedRun: boolean,
  scheduleOnly = false,
) {
  const scheduled = kind === "arrival" ? station.arrival : station.departure;
  const actual = kind === "arrival" ? station.actualArrival : station.actualDeparture;
  const hasActual = observedRun && !scheduleOnly && Boolean(actual && actual !== "—");
  return {
    scheduled,
    shown: hasActual ? (actual ?? scheduled) : scheduled,
    day: kind === "arrival" ? station.arrivalDay : station.departureDay,
    label: hasActual ? (station.provenance === "observed" ? "Actual" : "Estimated") : "Scheduled",
    hasActual,
  };
}
