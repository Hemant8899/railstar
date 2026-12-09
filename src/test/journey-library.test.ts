import { describe, expect, it } from "vitest";
import { addRecent, journeyReference, readJourneys, stationTime } from "@/lib/journey-library";
import { trains } from "@/lib/train-data";
import { mapRailRadar, railRadarSchema } from "@/lib/railradar-data";

const realJourney = mapRailRadar(
  railRadarSchema.parse({
    trainNumber: "12951",
    trainName: "Rajdhani",
    startDate: "2026-12-09",
    status: "running",
    isLive: true,
    train: { source: { name: "Mumbai" }, destination: { name: "Delhi" } },
    route: [
      {
        stationCode: "BRC",
        stationName: "Vadodara",
        sequence: 1,
        scheduledArrival: "21:06",
        actualArrival: "21:17",
        scheduledDeparture: "21:16",
        actualDeparture: "21:27",
        provenance: "observed",
      },
    ],
  }),
);
describe("Real journey library", () => {
  it("never saves a sample train as a real journey", () => {
    const sample = trains[0];
    expect(sample).toBeDefined();
    if (!sample) throw new Error("Missing fixture");
    expect(journeyReference(sample)).toBeNull();
  });
  it("stores a provider journey reference without cached positions or times", () => {
    expect(journeyReference(realJourney)).toEqual({
      number: "12951",
      name: "Rajdhani",
      date: "2026-12-09",
    });
  });
  it("keeps recent searches newest first and deduplicates only the same run", () => {
    const first = { number: "12951", name: "Rajdhani", date: "2026-12-09" };
    const yesterday = { ...first, date: "2026-12-08" };
    expect(addRecent([yesterday, first], first)).toEqual([first, yesterday]);
  });
  it("rejects invalid stored references", () => {
    expect(readJourneys('[{"number":"12951","name":"Rajdhani","date":"2026-99-99"}]')).toEqual([]);
    expect(readJourneys("broken")).toEqual([]);
  });
  it("uses real arrivals and departures without calculating a simulated delay", () => {
    const stop = realJourney.stations[0];
    if (!stop) throw new Error("Missing stop");
    expect(stationTime(stop, "arrival", true).shown).toBe("21:17");
    expect(stationTime(stop, "departure", true).shown).toBe("21:27");
    expect(stationTime(stop, "arrival", true).label).toBe("Actual");
  });
  it("never shows actual or estimated times for a timetable-only run", () => {
    const stop = realJourney.stations[0];
    if (!stop) throw new Error("Missing stop");
    expect(stationTime(stop, "arrival", false)).toMatchObject({
      shown: "21:06",
      label: "Scheduled",
    });
    expect(stationTime(stop, "departure", true, true)).toMatchObject({
      shown: "21:16",
      label: "Scheduled",
    });
  });
});
