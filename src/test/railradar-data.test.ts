import { describe, expect, it } from "vitest";
import { istTime, mapRailRadar, railRadarSchema } from "@/lib/railradar-data";

const fixture = {
  trainNumber: "12951",
  trainName: "Rajdhani Express",
  startDate: "2026-12-07",
  status: "running",
  isLive: true,
  delayMinutes: 11,
  train: {
    source: { name: "Mumbai Central" },
    destination: { name: "New Delhi" },
    distance: 1386.5,
    duration: 932,
  },
  currentLocation: {
    sequence: 83,
    stationName: "Vadodara Jn",
    status: "at-station",
    distanceFromOriginKm: 393.4,
  },
  route: [
    {
      sequence: 1,
      stationCode: "MMCT",
      stationName: "Mumbai Central",
      scheduledDeparture: "2026-12-07T17:00:00+05:30",
      distance: 0,
    },
    {
      sequence: 83,
      stationCode: "BRC",
      stationName: "Vadodara Jn",
      scheduledArrival: "2026-12-07T21:06:00+05:30",
      actualArrival: "2026-12-07T21:17:00+05:30",
      provenance: "observed",
      distance: 393.4,
    },
    {
      sequence: 120,
      stationCode: "RTM",
      stationName: "Ratlam Jn",
      scheduledArrival: "2026-12-08T00:25:00+05:30",
      actualArrival: "2026-12-08T00:38:00+05:30",
      provenance: "predicted",
      arrivalDay: 2,
      distance: 654,
    },
  ],
};
describe("RailRadar journey mapping", () => {
  it("maps provider sequences to halt indexes", () => {
    expect(mapRailRadar(railRadarSchema.parse(fixture)).current).toBe(1);
  });
  it("preserves observed and predicted arrival times separately", () => {
    const train = mapRailRadar(railRadarSchema.parse(fixture));
    expect(train.stations[1]?.arrival).toBe("21:06");
    expect(train.stations[1]?.actualArrival).toBe("21:17");
    expect(train.stations[1]?.provenance).toBe("observed");
    expect(train.stations[2]?.provenance).toBe("predicted");
    expect(train.stations[2]?.arrivalDay).toBe(2);
  });
  it("does not label timetable-only responses as live", () => {
    expect(mapRailRadar(railRadarSchema.parse({ ...fixture, isLive: false })).live?.isLive).toBe(
      false,
    );
  });
  it("keeps cancelled run status", () => {
    expect(
      mapRailRadar(railRadarSchema.parse({ ...fixture, status: "cancelled" })).live?.statusText,
    ).toBe("Cancelled");
  });
  it("converts UTC timestamps to IST", () => {
    expect(istTime("2026-12-07T15:47:00Z")).toBe("21:17");
  });
});
