import { useState } from "react";
import type { Train, Station } from "@/lib/train-data";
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

type StationChoice = { name: string; code?: string; station?: Station };

export function StationTracking({ train }: { train: Train }) {
  const choices: StationChoice[] = train.stations.length > 0
    ? train.stations.map((station) => ({ name: station.name, code: station.code, station }))
    : [
        train.from,
        train.live?.previousStation,
        train.live?.currentStation,
        train.live?.nextStation,
        train.to,
      ]
        .filter((name): name is string => Boolean(name?.trim()))
        .filter((name, index, all) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === index)
        .map((name) => ({ name }));

  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(Math.max(1, choices.length - 1));
  const safeFrom = Math.min(from, Math.max(0, choices.length - 2));
  const safeTo = Math.max(safeFrom + 1, Math.min(to, choices.length - 1));
  const tracking = trackingStations(train);
  const departure = choices[safeFrom];
  const arrival = choices[safeTo];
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
            value={String(safeFrom)}
            onValueChange={(value) => {
              const next = Number(value);
              setFrom(next);
              if (next >= safeTo) setTo(Math.min(choices.length - 1, next + 1));
            }}
          >
            <SelectTrigger aria-label="Your departing station">
              <SelectValue placeholder="Select departure" />
            </SelectTrigger>
            <SelectContent>
              {choices.slice(0, -1).map((station, index) => (
                <SelectItem key={`${station.code || station.name}:${index}`} value={String(index)}>
                  {station.name}{station.code ? ` · ${station.code}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ArrowRight className="hidden text-muted-foreground sm:block" size={16} />
        <div>
          <p className="mb-2 text-[10px] text-muted-foreground">Your arriving station</p>
          <Select value={String(safeTo)} onValueChange={(value) => setTo(Number(value))}>
            <SelectTrigger aria-label="Your arriving station">
              <SelectValue placeholder="Select arrival" />
            </SelectTrigger>
            <SelectContent>
              {choices.map((station, index) =>
                index > safeFrom ? (
                  <SelectItem key={`${station.code || station.name}:${index}`} value={String(index)}>
                    {station.name}{station.code ? ` · ${station.code}` : ""}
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
            Departure {departure.station ? <StationTime station={departure.station} kind="departure" live={train.live?.isLive === true} /> : "Time unavailable"}
          </span>
          <span>
            Arrival {arrival.station ? <StationTime station={arrival.station} kind="arrival" live={train.live?.isLive === true} /> : "Time unavailable"}
          </span>
        </div>
      )}
      <div className="mt-3 flex max-h-28 flex-wrap gap-x-3 gap-y-2 overflow-y-auto text-[10px] text-muted-foreground">
        {choices.slice(safeFrom + 1, safeTo).map((station, index) => (
          <span key={`${station.code || station.name}:${index}`} className="inline-flex items-center gap-1">
            <MapPin size={10} />
            {station.name}
            {station.station?.isHalt === false ? " · crossing" : " · station"}
          </span>
        ))}
      </div>
      {train.stations.length === 0 && (
        <p className="mt-3 text-[10px] text-muted-foreground">
          Showing available live-reported stations only. Full timetable and timings are not available from the current train data.
        </p>
      )}
    </section>
  );
}
