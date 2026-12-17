import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTrainGps } from "@/hooks/use-train-gps";
import {
  compassDirection,
  derivedSpeedKmh,
  distanceMeters,
  gpsSignal,
  gpsSpeedKmh,
  movementState,
  smoothSpeedKmh,
} from "@/lib/train-gps";

const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, "geolocation");
const originalSecureContext = Object.getOwnPropertyDescriptor(window, "isSecureContext");

afterEach(() => {
  if (originalGeolocation) {
    Object.defineProperty(navigator, "geolocation", originalGeolocation);
  } else {
    Reflect.deleteProperty(navigator, "geolocation");
  }
  if (originalSecureContext) {
    Object.defineProperty(window, "isSecureContext", originalSecureContext);
  } else {
    Reflect.deleteProperty(window, "isSecureContext");
  }
});

function mockGpsWatch() {
  let onSuccess: PositionCallback | undefined;
  let onError: PositionErrorCallback | undefined;
  const clearWatch = vi.fn();
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
        onSuccess = success;
        onError = error;
        return 17;
      }),
      clearWatch,
    },
  });
  return {
    clearWatch,
    sendFix: () =>
      onSuccess?.({
        coords: {
          latitude: 19.076,
          longitude: 72.8777,
          speed: 3,
          accuracy: 8,
          heading: 90,
          altitude: null,
          altitudeAccuracy: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition),
    deny: () => onError?.({ code: 1, message: "Permission denied" } as GeolocationPositionError),
  };
}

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

  it("clears readings and ignores queued fixes after tracking stops", () => {
    const gps = mockGpsWatch();
    const { result } = renderHook(() => useTrainGps());

    act(() => result.current.start());
    act(() => gps.sendFix());
    expect(result.current.status).toBe("tracking");
    expect(result.current.reading?.speedKmh).toBe(10.8);

    act(() => result.current.stop());
    act(() => gps.sendFix());
    expect(result.current.status).toBe("idle");
    expect(result.current.reading).toBeNull();
    expect(result.current.peakSpeedKmh).toBe(0);
    expect(gps.clearWatch).toHaveBeenCalledWith(17);
  });

  it("keeps a permission error when a late fix arrives", () => {
    const gps = mockGpsWatch();
    const { result } = renderHook(() => useTrainGps());

    act(() => result.current.start());
    act(() => gps.deny());
    expect(result.current.status).toBe("error");
    expect(result.current.error).toContain("permission was denied");

    act(() => gps.sendFix());
    expect(result.current.status).toBe("error");
    expect(result.current.reading).toBeNull();
  });
});
