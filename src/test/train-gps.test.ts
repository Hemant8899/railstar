import { describe, expect, it } from "vitest";
import {
  compassDirection,
  derivedSpeedKmh,
  distanceMeters,
  gpsSignal,
  gpsSpeedKmh,
  movementState,
  smoothSpeedKmh,
} from "@/lib/train-gps";

describe("Onboard GPS calculations", () => {
  it("converts device speed from metres per second to kilometres per hour", () => {
    expect(gpsSpeedKmh(100 / 3.6)).toBeCloseTo(100, 8);
    expect(gpsSpeedKmh(0)).toBe(0);
    expect(gpsSpeedKmh(null)).toBeNull();
    expect(gpsSpeedKmh(-1)).toBeNull();
  });

  it("calculates distance and fallback speed from two real GPS fixes", () => {
    const previous = {
      latitude: 0,
      longitude: 0,
      speed: null,
      accuracy: 10,
      heading: null,
      timestamp: 0,
    };
    const current = { ...previous, longitude: 0.001, timestamp: 10_000 };
    expect(distanceMeters(previous, current)).toBeCloseTo(111.195, 2);
    expect(derivedSpeedKmh(previous, current)).toBeCloseTo(40.03, 2);
  });

  it("does not derive speed from fixes with no elapsed time", () => {
    const fix = {
      latitude: 19.076,
      longitude: 72.8777,
      speed: null,
      accuracy: 10,
      heading: null,
      timestamp: 5000,
    };
    expect(derivedSpeedKmh(fix, fix)).toBeNull();
  });

  it("uses a median to reduce single-reading GPS jitter", () => {
    expect(smoothSpeedKmh([48, 180, 50])).toBe(50);
    expect(smoothSpeedKmh([20, 40])).toBe(30);
    expect(smoothSpeedKmh([])).toBeNull();
  });

  it("labels movement and signal quality without calling GPS official train data", () => {
    expect(movementState(2)).toBe("Stopped or barely moving");
    expect(movementState(60)).toBe("Moving");
    expect(movementState(100)).toBe("High-speed travel");
    expect(gpsSignal(20)).toBe("Strong GPS");
    expect(gpsSignal(120)).toBe("Weak GPS");
  });

  it("normalizes GPS headings to compass directions", () => {
    expect(compassDirection(0)).toBe("N");
    expect(compassDirection(90)).toBe("E");
    expect(compassDirection(225)).toBe("SW");
    expect(compassDirection(360)).toBe("N");
    expect(compassDirection(null)).toBe("Unavailable");
  });
});
