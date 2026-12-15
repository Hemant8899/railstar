import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (data: unknown) => unknown = (data) => data;
    const builder = {
      inputValidator: (validator: typeof validate) => {
        validate = validator;
        return builder;
      },
      handler:
        (handler: (args: { data: unknown }) => unknown) =>
        async ({ data }: { data: unknown }) =>
          handler({ data: validate(data) }),
    };
    return builder;
  },
}));
import { getLiveTrain } from "@/lib/railradar.functions";
import { searchRailTrains } from "@/lib/railradar-catalog.functions";
describe("Public RailRadar searches", () => {
  beforeEach(() => {
    vi.stubEnv("LOVABLE_API_KEY", "test-key");
    vi.stubEnv("UDC_RAILRADAR_API_KEY", "test-connection");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ success: false, error: { code: "TRAIN_NOT_FOUND" } }), {
            status: 404,
          }),
        ),
    );
  });
  it("allows train searches without sign-in and includes crossing stations", async () => {
    const result = await getLiveTrain({ data: { number: "12951", date: "2026-12-11" } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(
      "https://connector-gateway.lovable.dev/udc_railradar/v1/trains/12951/live?date=2026-12-11&haltsOnly=false",
    );
    expect(vi.mocked(fetch).mock.calls[0]?.[1]).toMatchObject({
      headers: {
        Authorization: "Bearer test-key",
        "X-Connection-Api-Key": "test-connection",
      },
    });
    expect(result.code).toBe("TRAIN_NOT_FOUND");
    expect(result.train).toBeNull();
  });
  it("maps the RailRadar live response into the journey model", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({
        success: true,
        data: {
          success: true,
          data: {
            trainNumber: "12951",
            trainName: "Mumbai Rajdhani Express",
            startDate: "2026-12-15",
            lastUpdatedAt: "2026-12-15T20:10:00+05:30",
            status: "running",
            delayMinutes: 7,
            isLive: true,
            trackingMode: "real-time",
            train: {
              category: "Rajdhani",
              source: { code: "MMCT", name: "Mumbai Central" },
              destination: { code: "NDLS", name: "New Delhi" },
              distance: 1384,
              duration: 932,
            },
            currentLocation: {
              stationCode: "ST",
              stationName: "Surat",
              sequence: 2,
              status: "departed",
              distanceFromOriginKm: 263,
            },
            route: [
              {
                sequence: 1,
                stationCode: "MMCT",
                stationName: "Mumbai Central",
                isHalt: true,
                scheduledDeparture: "2026-12-15T16:00:00+05:30",
                actualDeparture: "2026-12-15T16:07:00+05:30",
                distance: 0,
                platform: "1",
                status: "departed",
              },
              {
                sequence: 2,
                stationCode: "ST",
                stationName: "Surat",
                isHalt: true,
                scheduledArrival: "2026-12-15T19:00:00+05:30",
                actualArrival: "2026-12-15T19:07:00+05:30",
                scheduledDeparture: "2026-12-15T19:05:00+05:30",
                actualDeparture: "2026-12-15T19:12:00+05:30",
                distance: 263,
                platform: "2",
                status: "departed",
              },
            ],
            exceptions: [],
          },
        },
      }), { status: 200 }),
    );

    const result = await getLiveTrain({ data: { number: "12951", date: "2026-12-15" } });

    expect(result.error).toBeNull();
    expect(result.train).toMatchObject({
      number: "12951",
      name: "Mumbai Rajdhani Express",
      from: "Mumbai Central",
      to: "New Delhi",
      current: 1,
      delay: 7,
      live: {
        isLive: true,
        status: "running",
        distanceCovered: 263,
      },
    });
    expect(result.train?.stations[1]).toMatchObject({
      code: "ST",
      arrival: "19:00",
      actualArrival: "19:07",
      distance: 263,
    });
  });
  it("rejects invalid train numbers before spending provider quota", async () => {
    await expect(
      getLiveTrain({ data: { number: "../../secret", date: "2026-12-11" } }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects impossible dates before spending provider quota", async () => {
    await expect(getLiveTrain({ data: { number: "12951", date: "2026-02-30" } })).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("returns genuine named local trains from RailRadar", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { "90001": "Bandra - Borivali Local" } })),
    );
    const result = await searchRailTrains({ data: { mode: "local", city: "Mumbai" } });
    expect(result.trains[0]).toMatchObject({
      number: "90001",
      name: "Bandra - Borivali Local",
      type: "Local",
    });
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(
      "https://connector-gateway.lovable.dev/udc_railradar/v1/lookup/trains/local?city=Mumbai",
    );
  });
  it("asks the provider for real express trains between the selected stations", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            trains: [
              {
                train: { number: "19304", name: "Bhopal - Indore Express", type: "Mail/Express" },
                from: { code: "UJN", name: "Ujjain", departure: "03:05", day: 2 },
                to: { code: "INDB", name: "Indore", arrival: "04:45" },
              },
            ],
          },
        }),
      ),
    );
    const result = await searchRailTrains({
      data: { mode: "between", from: "UJN", to: "INDB", date: "2026-12-11", type: "express" },
    });
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(
      "https://connector-gateway.lovable.dev/udc_railradar/v1/trains/between/UJN/INDB?date=2026-12-11&live=true&type=express",
    );
    expect(result.trains[0]).toMatchObject({
      number: "19304",
      startDate: "2026-12-10",
      status: "Timetable · open for latest tracking",
    });
  });
  it("rejects the same departure and arrival station", async () => {
    await expect(
      searchRailTrains({
        data: { mode: "between", from: "NDLS", to: "NDLS", date: "2026-12-11", type: "all" },
      }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
