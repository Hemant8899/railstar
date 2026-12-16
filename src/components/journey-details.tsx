import { useState } from "react";
import type { Train } from "@/lib/train-data";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StationTime } from "./station-time";

export function JourneyDetails({ train }: { train: Train }) {
  const live = train.live;
  if (!live) return null;
  const items = [
    ["Train", `${train.number} · ${train.name}`],
    ["Category", train.category],
    ["Origin", train.from],
    ["Destination", train.to],
    ["Journey start", live.startDate],
    ["Scheduled duration", train.duration],
    ["Scheduled departure", train.scheduledDeparture || "Unavailable"],
    ["Scheduled arrival", train.scheduledArrival || "Unavailable"],
    ["Travel classes", train.travelClasses?.join(", ") || "Unavailable"],
    ["Running days", train.runningDays?.join(", ") || "Unavailable"],
    ["Total distance", `${train.distance} km`],
    ["Stations", String(train.stations.length)],
    ["Run status", live.statusText],
    ["Tracking", live.isLive ? live.trackingMode : "Timetable only"],
    ["Reported delay", live.isLive ? `${train.delay} min` : "Unavailable"],
    ["Distance covered", live.isLive ? `${live.distanceCovered} km` : "Unavailable"],
    ["Previous station", live.previousStation || "Unavailable"],
    ["Next station", live.nextStation || "Unavailable"],
    [
      "Next station ETA",
      live.eta
        ? new Date(live.eta).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
        : "Unavailable",
    ],
    [
      "Observed speed",
      live.speedKmph != null && Number.isFinite(live.speedKmph)
        ? `${Math.round(live.speedKmph)} km/h`
        : "Unavailable",
    ],
    ["Data freshness", live.freshness || "Unknown"],
    ["Data confidence", live.confidence || "Unknown"],
    [
      "Route progress",
      live.progressPercent != null && Number.isFinite(live.progressPercent)
        ? `${live.progressPercent}%`
        : "Unavailable",
    ],
    [
      "Last update (IST)",
      live.updatedAt
        ? new Date(live.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
        : "Unavailable",
    ],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-5 p-6 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[10px] text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words text-xs font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StationArrivals({ train }: { train: Train }) {
  const [code, setCode] = useState("all");
  const stations = train.stations.filter((station) => code === "all" || station.code === code);
  return (
    <div className="p-6">
      <Select value={code} onValueChange={setCode}>
        <SelectTrigger aria-label="Station">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All journey stations</SelectItem>
          {train.stations.map((station) => (
            <SelectItem key={station.code} value={station.code}>
              {station.name} · {station.code}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="mt-5 divide-y">
        {stations.map((station) => (
          <div key={station.code} className="py-4">
            <h3 className="text-xs font-bold">
              {station.name}{" "}
              <span className="font-normal text-muted-foreground">{station.code}</span>
            </h3>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <div>
                <p className="mb-1 text-[10px] text-muted-foreground">Arrival</p>
                <StationTime station={station} kind="arrival" live={train.live?.isLive === true} />
              </div>
              <div>
                <p className="mb-1 text-[10px] text-muted-foreground">Departure</p>
                <StationTime
                  station={station}
                  kind="departure"
                  live={train.live?.isLive === true}
                />
              </div>
              <div>
                <p className="mb-1 text-[10px] text-muted-foreground">Platform</p>
                <p className="text-xs font-semibold">
                  {station.platform === "—" ? "Unavailable" : station.platform}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground">{station.distance} km</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
