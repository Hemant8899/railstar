import { describe, expect, it } from "vitest";
import { journeyStartDate, trackingStations, trainNumberSchema } from "@/lib/train-search";
import { mapRailstar, railstarSchema } from "@/lib/railstar-data";
const train = mapRailstar(
  railstarSchema.parse({
    trainNumber: "12919",
    trainName: "Malwa Express",
    startDate: "2026-12-11",
    status: "running",
    isLive: true,
    train: { source: { name: "Origin" }, destination: { name: "Destination" } },
    currentLocation: { sequence: 2, status: "between-stations" },
    route: [
      { stationCode: "AAA", stationName: "Departed", sequence: 1, isHalt: true },
      { stationCode: "BBB", stationName: "Crossing", sequence: 2, isHalt: false },
      { stationCode: "CCC", stationName: "Next halt", sequence: 3, isHalt: true },
    ],
  }),
);
describe("Station tracking", () => {
  it("preserves crossing stations separately from halts", () => {
    expect(train.stations[1]?.isHalt).toBe(false);
  });
  it("identifies departed, crossing, and arriving stations from the provider location", () => {
    const result = trackingStations(train);
    expect(result.departed?.code).toBe("AAA");
    expect(result.crossing?.code).toBe("BBB");
    expect(result.arriving?.code).toBe("CCC");
  });
  it("never simulates station movements for schedule-only data", () => {
    if (!train.live) throw new Error("Missing live fixture");
    expect(
      trackingStations({ ...train, live: { ...train.live, isLive: false } }).crossing,
    ).toBeUndefined();
  });
  it("converts a day-two station departure date into the journey start date", () => {
    expect(journeyStartDate("2026-12-11", 2)).toBe("2026-12-10");
  });
  it("rejects special-service identifiers until the backend supports them", () => {
    expect(trainNumberSchema.safeParse("7-SPL 1").success).toBe(false);
  });
  it("does not gate confirmed tracking on provider-specific status wording", () => {
    const descriptiveStatus = {
      ...train,
      live: { ...train.live!, status: "Running late by 15 minutes" },
    };
    expect(trackingStations(descriptiveStatus).crossing?.code).toBe("BBB");
  });
});
