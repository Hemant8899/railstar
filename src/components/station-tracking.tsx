import { useEffect, useState } from "react";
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
import { ArrowRight, MapPin, TrainFront, Check } from "lucide-react";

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

  const fallbackCurrentIndex = train.stations.length === 0
    ? choices.findIndex((choice) => Boolean(train.live?.currentStation?.trim()) && choice.name.toLowerCase() === train.live!.currentStation!.trim().toLowerCase())
    : -1;

  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const speed = train.live?.speedKmph ?? 0;
  const observedAt = train.live?.updatedAt ? Date.parse(train.live.updatedAt) : NaN;
  const canEstimateCrossings = train.live?.isLive === true && speed > 0 && Number.isFinite(observedAt) && train.stations.length > 0;
  const elapsedHours = canEstimateCrossings ? Math.max(0, Math.min(0.5, (clock - observedAt) / 3_600_000)) : 0;
  const estimatedDistance = (train.live?.distanceCovered ?? 0) + speed * elapsedHours;
  const expectedCrossingTime = (station: Station) => {
    if (!canEstimateCrossings || !Number.isFinite(station.distance) || station.distance <= estimatedDistance) return null;
    const etaMs = clock + ((station.distance - estimatedDistance) / speed) * 3_600_000;
    if (!Number.isFinite(etaMs) || etaMs - clock > 12 * 3_600_000) return null;
    return new Date(etaMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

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
      <div className="mt-5 rounded-xl border p-3" aria-label="Train route station progress">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-xs font-bold">Train route · Station crossing</p>
          <span className="text-[10px] text-muted-foreground">
            {train.live?.isLive && train.current >= 0 && train.current < train.stations.length
              ? `Live position: ${train.stations[train.current]?.name ?? "Not reported"}`
              : fallbackCurrentIndex >= 0
                ? `Last reported near: ${choices[fallbackCurrentIndex].name}`
                : "Live position not reported"}
          </span>
        </div>
        {train.stations.length > 0 ? (
          <ol className="max-h-80 space-y-1 overflow-y-auto">
            {train.stations.map((station, index) => {
              const hasLivePosition = train.live?.isLive === true && train.current >= 0 && train.current < train.stations.length;
              const isCurrent = hasLivePosition && index === train.current;
              const hasPassed = hasLivePosition && index < train.current;
              return (
                <li
                  key={`${station.code || station.name}:${index}`}
                  className={`flex items-center gap-3 rounded-lg px-2 py-2 text-xs ${isCurrent ? "border border-primary/40 bg-primary/10 font-semibold" : hasPassed ? "text-muted-foreground" : ""}`}
                  aria-current={isCurrent ? "location" : undefined}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                    {isCurrent ? (
                      <TrainFront size={19} className="text-primary" aria-label="Train current position" />
                    ) : hasPassed ? (
                      <Check size={15} className="text-emerald-600" aria-label="Station crossed" />
                    ) : (
                      <MapPin size={15} className="text-muted-foreground" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{station.name}{station.code ? ` · ${station.code}` : ""}</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      {isCurrent ? "Train here · live reported" : hasPassed ? "Crossed · confirmed by live position" : expectedCrossingTime(station) ? `Expected crossing · ~${expectedCrossingTime(station)} (simulation)` : station.isHalt === false ? "Passing station" : "Upcoming station"}
                    </span>
                  </span>
                  {isCurrent ? <span className="text-[10px] font-semibold text-primary">TRAIN</span> : !hasPassed && !isCurrent && expectedCrossingTime(station) ? <span className="text-[10px] font-semibold text-sky-600">EST.</span> : null}
                </li>
              );
            })}
          </ol>
        ) : choices.length > 0 ? (
          <ol className="max-h-80 space-y-1 overflow-y-auto">
            {choices.map((choice, index) => {
              const isCurrent = index === fallbackCurrentIndex;
              const isEarlierReported = fallbackCurrentIndex >= 0 && index < fallbackCurrentIndex;
              return (
                <li
                  key={`fallback:${choice.name}:${index}`}
                  className={`flex items-center gap-3 rounded-lg px-2 py-2 text-xs ${isCurrent ? "border border-primary/40 bg-primary/10 font-semibold" : isEarlierReported ? "text-muted-foreground" : ""}`}
                  aria-current={isCurrent ? "location" : undefined}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                    {isCurrent ? (
                      <TrainFront size={19} className="text-primary" aria-label="Train last reported position" />
                    ) : isEarlierReported ? (
                      <Check size={15} className="text-emerald-600" aria-label="Earlier reported point" />
                    ) : (
                      <MapPin size={15} className="text-muted-foreground" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{choice.name}{choice.code ? ` · ${choice.code}` : ""}</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      {isCurrent ? "Train last reported near here" : isEarlierReported ? "Earlier reported point" : "Route endpoint / next reported point"}
                    </span>
                  </span>
                  {isCurrent && <span className="text-[10px] font-semibold text-primary">TRAIN</span>}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-[11px] text-muted-foreground">Station-by-station route is not available from the provider yet.</p>
        )}
      </div>
      {train.stations.length === 0 && (
        <p className="mt-3 text-[10px] text-muted-foreground">
          Showing available live-reported stations only. Full timetable and timings are not available from the current train data.
        </p>
      )}
    </section>
  );
}
