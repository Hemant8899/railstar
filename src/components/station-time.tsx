import type { Station } from "@/lib/train-data";
import { stationTime } from "@/lib/journey-library";

function formatRailwayTime(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return value;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (minutes > 59 || hours > (meridiem ? 12 : 23) || hours < (meridiem ? 1 : 0)) return value;
  if (meridiem === "AM" && hours === 12) hours = 0;
  if (meridiem === "PM" && hours !== 12) hours += 12;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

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
  const shown = formatRailwayTime(time.shown);
  const scheduled = formatRailwayTime(time.scheduled);
  return (
    <div className="station-time">
      {shown}
      {time.day && time.day > 1 && (
        <sup className="ml-0.5 text-[8px] text-muted-foreground">+{time.day - 1}d</sup>
      )}
      <small>
        {shown === "—"
          ? kind === "arrival"
            ? "Origin / unavailable"
            : "Destination / unavailable"
          : time.label}
      </small>
      {time.hasActual && shown !== scheduled && (
        <small className="line-through">{scheduled}</small>
      )}
    </div>
  );
}
