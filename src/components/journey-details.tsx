import { useState } from "react";
import type { Train, Station } from "@/lib/train-data";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StationTime } from "./station-time";
import { CheckCircle2, Circle, TrainFront } from "lucide-react";

export function JourneyDetails({ train }: { train: Train }) {
  const live = train.live;
  if (!live) return null;
  const etaTime = live.eta ? new Date(live.eta).getTime() : NaN;
  const etaValue = Number.isFinite(etaTime)
    ? etaTime < Date.now()
      ? "ETA passed · awaiting refreshed update"
      : new Date(live.eta!).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "Unavailable";
  const distanceValue = Number.isFinite(live.distanceCovered) && live.distanceCovered > 0
    ? `${live.distanceCovered} km`
    : "Unavailable";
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
    ["Total distance", Number.isFinite(train.distance) && train.distance > 0 ? `${train.distance} km` : "Unavailable"],
    ["Stations", String(train.stations.length)],
    ["Run status", live.statusText],
    ["Tracking", live.isLive ? live.trackingMode : "Timetable only"],
    ["Reported delay", live.isLive && live.delayAvailable ? `${train.delay} min` : "Unavailable"],
    ["Distance covered", live.isLive ? distanceValue : "Unavailable"],
    ["Previous station", live.previousStation || "Unavailable"],
    ["Next station", live.nextStation || "Unavailable"],
    ["Next station ETA", etaValue],
    ["Observed speed", live.speedKmph != null && Number.isFinite(live.speedKmph) ? `${Math.round(live.speedKmph)} km/h` : "Unavailable"],
    ["Data freshness", live.freshness || "Unknown"],
    ["Data confidence", live.confidence || "Unknown"],
    ["Route progress", live.progressPercent != null && Number.isFinite(live.progressPercent) ? `${live.progressPercent}%` : "Unavailable"],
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

function stationState(train: Train, station: Station, index: number) {
  if (train.live?.isLive && train.current >= 0) {
    if (index < train.current) return station.isHalt === false ? "Skipped · No halt" : "Crossed";
    if (index === train.current) return "Running";
    return station.isHalt === false ? "Upcoming · No halt" : "Upcoming";
  }
  if (train.live?.isLive) {
    const name = station.name.trim().toLowerCase();
    const code = station.code.trim().toUpperCase();
    if (name && name === train.live.currentStation?.trim().toLowerCase()) return "Running";
    if (name && name === train.live.previousStation?.trim().toLowerCase()) return "Crossed";
    if (name && name === train.live.nextStation?.trim().toLowerCase()) return "Upcoming";
    if (code && code === train.live.nextStationCode?.trim().toUpperCase()) return "Upcoming";
  }
  return station.isHalt === false ? "Passing point · no scheduled halt" : "Scheduled";
}

function StateIcon({ state }: { state: string }) {
  if (state === "Crossed" || state.startsWith("Skipped")) return <CheckCircle2 size={15} className="shrink-0 text-emerald-600" aria-label={state} />;
  if (state === "Running") return <TrainFront size={15} className="shrink-0 text-primary" aria-label="Running" />;
  return <Circle size={15} className="shrink-0 text-muted-foreground" aria-label={state} />;
}

export function StationArrivals({ train }: { train: Train }) {
  const [code, setCode] = useState("all");
  const stations = train.stations.filter((station) => code === "all" || station.code === code);
  const liveFallback = [
    { name: train.live?.previousStation, state: "Crossed" },
    { name: train.live?.currentStation, state: "Running" },
    { name: train.live?.nextStation, state: "Upcoming" },
  ].filter((item, index, all): item is { name: string; state: string } =>
    train.live?.isLive === true &&
    Boolean(item.name) &&
    all.findIndex((other) => other.name?.toLowerCase() === item.name?.toLowerCase()) === index
  );

  if (train.stations.length === 0) {
    return (
      <div className="p-6">
        <h3 className="mb-4 text-sm font-bold">Live station board</h3>
        {liveFallback.length > 0 ? (
          <ol className="divide-y">
            {liveFallback.map((item) => (
              <li key={item.name} className="flex items-center gap-3 py-4">
                <StateIcon state={item.state} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold">{item.name}</p>
                  <p className="text-[11px] text-muted-foreground">{item.state}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-muted-foreground">
            Route stations are not available from Loko for this train yet.
          </p>
        )}
        <p className="mt-3 text-[10px] text-muted-foreground">
          Showing live-reported stations only. Full timetable appears when route data is available.
        </p>
      </div>
    );
  }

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
        {stations.map((station) => {
          const index = train.stations.indexOf(station);
          const state = stationState(train, station, index);
          return (
            <div key={`${station.code}:${index}`} className="py-4">
              <div className="flex items-center gap-2">
                <StateIcon state={state} />
                <h3 className="text-xs font-bold">
                  {station.name}{" "}
                  <span className="font-normal text-muted-foreground">{station.code}</span>
                </h3>
                <span className={`ml-auto text-[10px] ${state.includes("No halt") ? "font-semibold text-amber-600" : "text-muted-foreground"}`}>{state}</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                <div>
                  <p className="mb-1 text-[10px] text-muted-foreground">{station.isHalt === false ? "Pass time" : "Arrival"}</p>
                  <StationTime station={station} kind="arrival" live={train.live?.isLive === true} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] text-muted-foreground">{station.isHalt === false ? " " : "Departure"}</p>
                  {station.isHalt !== false && <StationTime station={station} kind="departure" live={train.live?.isLive === true} />}
                </div>
                <div>
                  <p className="mb-1 text-[10px] text-muted-foreground">Platform</p>
                  <p className="text-xs font-semibold">
                    {station.platform === "—" ? "Unavailable" : station.platform}
                  </p>
                  <p className="mt-1 text-[10px] text-muted-foreground">{Number.isFinite(station.distance) ? `${station.distance} km` : "Distance unavailable"}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
