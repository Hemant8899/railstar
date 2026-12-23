import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchLokoTrain, searchLokoBetween } from "@/lib/loko-client";

describe("Loko train mapping", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maps live status and a schedule returned as a data array", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          running_status: "running",
          updated_at: new Date().toISOString(),
          delay_mins: 0,
          curStn: { code: "BRC", name: "Vadodara Junction" },
          nextStn: { code: "RTM", name: "Ratlam Junction" },
        },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [
          { station_code: "MMCT", station_name: "Mumbai Central", departure_time: "17:00", distance_km: 0 },
          { station_code: "BRC", station_name: "Vadodara Junction", arrival_time: "21:13", distance_km: 392 },
          { station_code: "RTM", station_name: "Ratlam Junction", arrival_time: "00:10", distance_km: 653 },
        ],
      }), { status: 200 }));

    const result = await fetchLokoTrain("12951", "2026-12-23");

    expect(result.error).toBeNull();
    expect(result.train?.stations).toHaveLength(3);
    expect(result.train?.current).toBe(1);
    expect(result.train?.delay).toBe(0);
    expect(result.train?.live?.delayAvailable).toBe(true);
    expect(result.train?.live?.isLive).toBe(true);
  });

  it("keeps the timetable when the live status endpoint is blocked", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response("Have a nice day!", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          stations: [
            { station_code: "MMCT", station_name: "Mumbai Central", departure_time: "17:00", distance_km: 0 },
            { station_code: "NDLS", station_name: "New Delhi", arrival_time: "08:32", distance_km: 1384 },
          ],
          origin: { name: "Mumbai Central" },
          destination: { name: "New Delhi" },
        },
      }), { status: 200 }));

    const result = await fetchLokoTrain("12841", "2026-12-23");

    expect(result.train).not.toBeNull();
    expect(result.train?.stations).toHaveLength(2);
    expect(result.train?.live?.isLive).toBe(false);
    expect(result.train?.live?.statusText).toBe("Live status unavailable");
    expect(result.error).toContain("blocked");
  });

  it("does not claim delay is zero when Loko omits delay", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { running_status: "running", updated_at: new Date().toISOString() },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { stations: [] } }), { status: 200 }));

    const result = await fetchLokoTrain("12951", "2026-12-23");

    expect(result.train?.delay).toBe(0);
    expect(result.train?.live?.delayAvailable).toBe(false);
  });

  it("keeps missing station and train distances unavailable", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { running_status: "not_started", updated_at: new Date().toISOString() },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { stations: [{ station_code: "MMCT", station_name: "Mumbai Central" }] },
      }), { status: 200 }));

    const result = await fetchLokoTrain("12951", "2026-12-23");

    expect(Number.isNaN(result.train?.distance)).toBe(true);
    expect(Number.isNaN(result.train?.stations[0]?.distance)).toBe(true);
  });

  it("normalizes a US-formatted browser date to the correct ISO date", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { running_status: "not_started" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { stations: [] } }), { status: 200 }));

    await fetchLokoTrain("12951", "12/22/2026");

    const liveRequest = fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(String(liveRequest?.body))).toEqual({
      train_number: "12951",
      date: "2026-12-22",
    });
  });

  it("falls back to the requested date when Loko echoes an unrecognized date", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { running_status: "not_started", date: "22-12-2026" },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { stations: [] } }), { status: 200 }));

    const result = await fetchLokoTrain("12951", "2026-12-22");

    expect(result.error).toBeNull();
    expect(result.train?.live?.startDate).toBe("2026-12-22");
  });

  it("rejects an impossible ISO journey date before making requests", async () => {
    const fetchMock = vi.mocked(fetch);
    const result = await fetchLokoTrain("12951", "2026-02-30");

    expect(result.train).toBeNull();
    expect(result.error).toContain("valid journey start date");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});


describe("Loko between-stations search", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maps the documented root trains array and camel-case train number", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      from: "HYB",
      to: "CSMT",
      count: 1,
      trains: [{
        trainNo: "17032",
        name: "Mumbai Express",
        from: { code: "HYB", name: "Hyderabad Deccan" },
        to: { code: "CSMT", name: "Mumbai CSMT" },
        departure: "20:10",
        arrival: "08:15",
      }],
    }), { status: 200 }));

    const result = await searchLokoBetween("HYB", "CSMT", "2026-12-23");

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      number: "17032",
      name: "Mumbai Express",
      from: "Hyderabad Deccan",
      to: "Mumbai CSMT",
      departure: "20:10",
      arrival: "08:15",
    });
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body))).toEqual({
      from: "HYB",
      to: "CSMT",
      date: "2026-12-23",
    });
  });

  it("maps a result array and a train-number keyed object", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        result: [{ train_number: "17032", train_name: "Mumbai Express" }],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { "17032": "Mumbai Express" },
      }), { status: 200 }));

    const first = await searchLokoBetween("HYB", "CSMT", "2026-12-23");
    const second = await searchLokoBetween("HYB", "CSMT", "2026-12-23");

    expect(first[0]?.number).toBe("17032");
    expect(second[0]).toMatchObject({ number: "17032", name: "Mumbai Express" });
  });
});
