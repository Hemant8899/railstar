import type { Station } from "@/lib/train-data";
import { stationTime } from "@/lib/journey-library";

export function StationTime({
  station,
  kind,
  scheduleOnly = false,
  live,
}: {
  station: Station;
  kind: "arrival" | "departure";
  scheduleOnly?: boolean;
  live: boolean;
}) {
  const time = stationTime(station, kind, live, scheduleOnly);
  return (
    <div className="station-time">
      {time.shown}
      {time.day && time.day > 1 && (
        <sup className="ml-0.5 text-[8px] text-muted-foreground">+{time.day - 1}d</sup>
      )}
      <small>
        {time.shown === "—"
          ? kind === "arrival"
            ? "Origin / unavailable"
            : "Destination / unavailable"
          : time.label}
      </small>
      {time.hasActual && time.shown !== time.scheduled && (
        <small className="line-through">{time.scheduled}</small>
      )}
    </div>
  );
}
