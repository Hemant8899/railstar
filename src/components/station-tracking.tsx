import { useState } from "react";
import type { Train } from "@/lib/train-data";
import { trackingStations } from "@/lib/train-search";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StationTime } from "./station-time";
import { ArrowRight, MapPin } from "lucide-react";

export function StationTracking({ train }: { train: Train }) {
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(train.stations.length - 1);
  const tracking = trackingStations(train);
  const departure = train.stations[from];
  const arrival = train.stations[to];
  const rows = [
    { label: "Departed station", station: tracking.departed, fallback: train.live?.previousStation },
    {
      label: train.live?.locationStatus === "at-station"
        ? "At station · last reported"
        : "Crossing / near · last reported",
      station: tracking.crossing,
      fallback: train.live?.currentStation,
    },
    { label: "Next arriving halt", station: tracking.arriving, fallback: train.live?.nextStation },
  ];
  return (
    <section className="border-b px-6 py-5" aria-label="Departure crossing and arrival tracking">
      <h3 className="mb-4 text-xs font-bold">Departing · Crossing · Arriving</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        {rows.map(({ label, station, fallback }) => (
          <div key={label} className="min-w-0">
            <p className="text-[10px] text-muted-foreground">{label}</p>
            <p className="mt-1 break-words text-xs font-bold">
              {station ? `${station.name} · ${station.code}` : fallback || "Not reported"}
            </p>
            {station && (
              <StationTime
                station={station}
                kind={label.startsWith("Departed") ? "departure" : "arrival"}
                live={train.live?.isLive === true}
              />
            )}
          </div>
        ))}
      </div>
      {!train.live?.isLive && (
        <p className="mt-3 text-[11px] text-warning">
          Live station movements are unavailable for this run.
        </p>
      )}
      <div className="mt-5 grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <div>
          <p className="mb-2 text-[10px] text-muted-foreground">Your departing station</p>
          <Select
            value={String(from)}
            onValueChange={(value) => {
              const next = Number(value);
              setFrom(next);
              if (next >= to) setTo(next + 1);
            }}
          >
            <SelectTrigger aria-label="Your departing station">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {train.stations.slice(0, -1).map((station, index) => (
                <SelectItem key={`${station.code}:${index}`} value={String(index)}>
                  {station.name} · {station.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ArrowRight className="hidden text-muted-foreground sm:block" size={16} />
        <div>
          <p className="mb-2 text-[10px] text-muted-foreground">Your arriving station</p>
          <Select value={String(to)} onValueChange={(value) => setTo(Number(value))}>
            <SelectTrigger aria-label="Your arriving station">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {train.stations.map((station, index) =>
                index > from ? (
                  <SelectItem key={`${station.code}:${index}`} value={String(index)}>
                    {station.name} · {station.code}
                  </SelectItem>
                ) : null,
              )}
            </SelectContent>
          </Select>
        </div>
      </div>
      {departure && arrival && (
        <div className="mt-3 flex flex-wrap justify-between gap-3 text-[11px]">
          <span>
            Departure{" "}
            <StationTime station={departure} kind="departure" live={train.live?.isLive === true} />
          </span>
          <span>
            Arrival{" "}
            <StationTime station={arrival} kind="arrival" live={train.live?.isLive === true} />
          </span>
        </div>
      )}
      <div className="mt-3 flex max-h-28 flex-wrap gap-x-3 gap-y-2 overflow-y-auto text-[10px] text-muted-foreground">
        {train.stations.slice(from + 1, to).map((station, index) => (
          <span key={`${station.code}:${index}`} className="inline-flex items-center gap-1">
            <MapPin size={10} />
            {station.name}
            {station.isHalt === false ? " · crossing" : " · halt"}
          </span>
        ))}
      </div>
    </section>
  );
}
