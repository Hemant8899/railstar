import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchNtesTrain, parseNtesTimestamp } from "@/lib/ntes-client";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mockNtes(payload: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  ));
}

describe("NTES response mapping", () => {
  it("interprets timezone-less NTES timestamps as IST", () => {
    expect(parseNtesTimestamp("25-Dec-2026 00:05")).toBe(
      new Date("2026-12-24T18:35:00.000Z").getTime(),
    );
    expect(parseNtesTimestamp("2026-12-24T18:35:00Z")).toBe(
      new Date("2026-12-24T18:35:00.000Z").getTime(),
    );
    expect(parseNtesTimestamp("")).toBeNull();
  });

  it("does not report a live movement when NTES says yet to start", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T18:36:00.000Z"));
    mockNtes({
      CPOS: "Yet to start...",
      LUPDT: "00:05 25-Dec",
      LTIME: "25-Dec-2026 00:05",
      LSTN: "MMCT",
      LSTNN: "Mumbai Central",
      STNS: [{ SC: "MMCT", SN: "Mumbai Central", DIST: 0, ETD: "17:00" }],
    });

    const result = await fetchNtesTrain("12951", "2026-12-25");

    expect(result.error).toBeNull();
    expect(result.train?.live?.isLive).toBe(false);
    expect(result.train?.live?.statusText).toBe("Yet to start");
    expect(result.train?.live?.currentStation).toBe("");
  });

  it("accepts a fresh, matched running position", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T18:36:00.000Z"));
    mockNtes({
      CPOS: "Running",
      LUPDT: "00:05 25-Dec",
      LTIME: "25-Dec-2026 00:05",
      LSTN: "MMCT",
      LSTNN: "Mumbai Central",
      NSTN: "ST",
      NSTNN: "Surat",
      STNS: [
        { SC: "MMCT", SN: "Mumbai Central", DIST: 0, ETD: "17:00" },
        { SC: "ST", SN: "Surat", DIST: 263, ETA: "19:43", ETD: "19:48" },
      ],
    });

    const result = await fetchNtesTrain("12951", "2026-12-25");

    expect(result.train?.live?.isLive).toBe(true);
    expect(result.train?.live?.statusText).toBe("Running");
    expect(result.train?.current).toBe(0);
    expect(result.train?.to).toBe("Surat");
  });

  it("does not mark completed or cancelled journeys as running", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T18:36:00.000Z"));
    for (const cpos of ["Completed", "Train cancelled"]) {
      mockNtes({
        CPOS: cpos,
        LUPDT: "25-Dec-2026",
        LTIME: "00:05",
        LSTN: "MMCT",
        LSTNN: "Mumbai Central",
        STNS: [{ SC: "MMCT", SN: "Mumbai Central", DIST: 0, ETD: "17:00" }],
      });
      const result = await fetchNtesTrain("12951", "2026-12-25");
      expect(result.train?.live?.isLive).toBe(false);
      expect(result.train?.live?.statusText).not.toBe("Running");
    }
  });

  it("does not invent Mumbai-to-Delhi endpoints when route data is absent", async () => {
    mockNtes({ CPOS: "Unknown", STNS: [] });

    const result = await fetchNtesTrain("99999", "2026-12-25");

    expect(result.train?.from).toBe("—");
    expect(result.train?.to).toBe("—");
    expect(result.train?.stations).toEqual([]);
    expect(result.train?.live?.isLive).toBe(false);
  });
});
