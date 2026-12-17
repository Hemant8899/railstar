import { useCallback, useEffect, useRef, useState } from "react";
import { derivedSpeedKmh, gpsSpeedKmh, smoothSpeedKmh, type GpsFix } from "@/lib/train-gps";

export type OnboardReading = {
  speedKmh: number | null;
  accuracyMeters: number | null;
  heading: number | null;
  measuredAt: number;
  receivedAt: number;
};

type GpsStatus = "idle" | "requesting" | "tracking" | "error";

export function useTrainGps() {
  const [status, setStatus] = useState<GpsStatus>("idle");
  const [reading, setReading] = useState<OnboardReading | null>(null);
  const [peakSpeedKmh, setPeakSpeedKmh] = useState(0);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [paused, setPaused] = useState(false);
  const watchId = useRef<number | null>(null);
  const previousFix = useRef<GpsFix | null>(null);
  const recentSpeeds = useRef<number[]>([]);
  const latestReading = useRef<OnboardReading | null>(null);
  const lastPaint = useRef(0);
  const mounted = useRef(true);
  const session = useRef(0);

  const clearWatch = useCallback(() => {
    if (watchId.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation?.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current += 1;
      clearWatch();
    };
  }, [clearWatch]);

  const stop = useCallback(() => {
    session.current += 1;
    clearWatch();
    previousFix.current = null;
    recentSpeeds.current = [];
    latestReading.current = null;
    if (!mounted.current) return;
    setReading(null);
    setPeakSpeedKmh(0);
    setError("");
    setStale(false);
    setPaused(false);
    setStatus("idle");
  }, [clearWatch]);

  const start = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError(
        "This browser does not support GPS tracking. Try a location-enabled mobile browser.",
      );
      setStatus("error");
      return;
    }
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setError(
        "Onboard GPS needs a secure HTTPS connection. Open the published website and try again.",
      );
      setStatus("error");
      return;
    }
    if (watchId.current !== null) return;

    clearWatch();
    const activeSession = ++session.current;
    previousFix.current = null;
    recentSpeeds.current = [];
    latestReading.current = null;
    lastPaint.current = 0;
    setReading(null);
    setPeakSpeedKmh(0);
    setError("");
    setStale(true);
    setPaused(false);
    setStatus("requesting");

    const onSuccess = (position: GeolocationPosition) => {
      if (session.current !== activeSession) return;
      const coordinates = position.coords;
      const fix: GpsFix = {
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        speed: coordinates.speed,
        accuracy: Number.isFinite(coordinates.accuracy) ? coordinates.accuracy : null,
        heading:
          coordinates.heading === null || !Number.isFinite(coordinates.heading)
            ? null
            : coordinates.heading,
        timestamp: position.timestamp,
      };
      const directSpeed = gpsSpeedKmh(coordinates.speed);
      const instantSpeed =
        directSpeed ?? (previousFix.current ? derivedSpeedKmh(previousFix.current, fix) : null);
      previousFix.current = fix;

      if (instantSpeed !== null) {
        recentSpeeds.current = [...recentSpeeds.current, instantSpeed].slice(-3);
      }
      const speedKmh = smoothSpeedKmh(recentSpeeds.current);
      if (speedKmh !== null) {
        setPeakSpeedKmh((peak) => Math.max(peak, speedKmh));
      }
      const nextReading: OnboardReading = {
        speedKmh,
        accuracyMeters: fix.accuracy,
        heading: fix.heading,
        measuredAt: fix.timestamp,
        receivedAt: Date.now(),
      };
      const shouldPaint = latestReading.current === null || Date.now() - lastPaint.current >= 2500;
      latestReading.current = nextReading;
      if (!mounted.current) return;
      setStale(false);
      setStatus("tracking");
      if (shouldPaint) {
        lastPaint.current = Date.now();
        setReading(nextReading);
      }
    };

    const onError = (positionError: GeolocationPositionError) => {
      if (session.current !== activeSession) return;
      session.current += 1;
      clearWatch();
      previousFix.current = null;
      recentSpeeds.current = [];
      latestReading.current = null;
      if (!mounted.current) return;
      const messages: Record<number, string> = {
        1: "Location permission was denied. Allow location in your browser settings, then try again.",
        2: "GPS position is unavailable. Move near a window and try again.",
        3: "GPS took too long to respond. Keep this page open and try again.",
      };
      setReading(null);
      setPeakSpeedKmh(0);
      setStale(false);
      setError(
        messages[positionError.code] ?? "Unable to read this device’s GPS. Please try again.",
      );
      setStatus("error");
    };

    watchId.current = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      maximumAge: 2000,
      timeout: 15000,
    });
  }, [clearWatch]);

  useEffect(() => {
    if (status !== "tracking") return;
    const checkSignal = () => {
      const latest = latestReading.current;
      setPaused(document.hidden);
      setStale(latest === null || Date.now() - latest.receivedAt > 15000);
    };
    const onVisibilityChange = () => checkSignal();
    checkSignal();
    const interval = window.setInterval(checkSignal, 5000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [status]);

  return {
    status,
    reading,
    peakSpeedKmh,
    error,
    stale,
    paused,
    start,
    stop,
  };
}
