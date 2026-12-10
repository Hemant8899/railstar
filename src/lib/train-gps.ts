export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export type GpsFix = GeoPoint & {
  speed: number | null;
  accuracy: number | null;
  heading: number | null;
  timestamp: number;
};

export function gpsSpeedKmh(metersPerSecond: number | null): number | null {
  if (metersPerSecond === null || !Number.isFinite(metersPerSecond) || metersPerSecond < 0) {
    return null;
  }
  return metersPerSecond * 3.6;
}

export function distanceMeters(from: GeoPoint, to: GeoPoint): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function derivedSpeedKmh(previous: GpsFix, current: GpsFix): number | null {
  const elapsedSeconds = (current.timestamp - previous.timestamp) / 1000;
  if (elapsedSeconds <= 0) return null;
  return (distanceMeters(previous, current) / elapsedSeconds) * 3.6;
}

export function smoothSpeedKmh(readings: number[]): number | null {
  const valid = readings
    .filter((speed) => Number.isFinite(speed) && speed >= 0)
    .sort((a, b) => a - b);
  if (!valid.length) return null;
  const middle = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) return valid[middle] ?? null;
  const lower = valid[middle - 1];
  const upper = valid[middle];
  return lower === undefined || upper === undefined ? null : (lower + upper) / 2;
}

export function movementState(speedKmh: number | null): string {
  if (speedKmh === null) return "Acquiring speed";
  if (speedKmh < 3) return "Stopped or barely moving";
  if (speedKmh >= 100) return "High-speed travel";
  return "Moving";
}

export function gpsSignal(accuracyMeters: number | null): string {
  if (accuracyMeters === null) return "GPS accuracy unknown";
  if (accuracyMeters <= 30) return "Strong GPS";
  if (accuracyMeters <= 100) return "Fair GPS";
  return "Weak GPS";
}

export function compassDirection(heading: number | null): string {
  if (heading === null || !Number.isFinite(heading)) return "Unavailable";
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const normalized = ((heading % 360) + 360) % 360;
  return directions[Math.round(normalized / 45) % directions.length] ?? "Unavailable";
}
