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
import { Button } from "@/components/ui/button";
import { ArrowRight, MapPin, TrainFront, Check, Play, Pause, RotateCcw } from "lucide-react";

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

  const [simulationActive, setSimulationActive] = useState(false);
  const [simulationIndex, setSimulationIndex] = useState<number | null>(null);
  useEffect(() => {
    if (!simulationActive || train.stations.length < 2) return;
    const timer = window.setInterval(() => {
      setSimulationIndex((current) => {
        const next = (current ?? 0) + 1;
        if (next >= train.stations.length - 1) {
          setSimulationActive(false);
          return train.stations.length - 1;
        }
        return next;
      });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [simulationActive, train.stations.length]);

  const startSimulation = () => {
    const initial = simulationIndex ?? (train.current >= 0 && train.current < train.stations.length ? train.current : 0);
    setSimulationIndex(initial >= train.stations.length - 1 ? 0 : initial);
    setSimulationActive(true);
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
            {simulationIndex !== null
              ? `Simulation: ${train.stations[simulationIndex]?.name ?? "Starting"}`
              : train.current >= 0 && train.current < train.stations.length
                ? `Current: ${train.stations[train.current]?.name ?? "Not reported"}`
                : fallbackCurrentIndex >= 0
                  ? `Last reported near: ${choices[fallbackCurrentIndex].name}`
                  : "Position not reported"}
          </span>
        </div>
        {train.stations.length > 0 ? (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] text-muted-foreground">Demo only · simulated movement is not live railway data.</p>
              <div className="flex gap-2">
                {!simulationActive ? (
                  <Button type="button" size="sm" variant="outline" onClick={startSimulation}>
                    <Play size={13} /> {simulationIndex === null ? "Start simulation" : "Resume simulation"}
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => setSimulationActive(false)}>
                    <Pause size={13} /> Pause
                  </Button>
                )}
                <Button type="button" size="sm" variant="ghost" onClick={() => { setSimulationActive(false); setSimulationIndex(null); }}>
                  <RotateCcw size={13} /> Reset
                </Button>
              </div>
            </div>
            {simulationIndex !== null && (
              <p className="mb-2 rounded-md border border-dashed px-3 py-2 text-[10px] text-warning" role="status">
                Local demo: advances one station every 8 seconds. Real RailEngine status is unchanged.
              </p>
            )}
            <ol className="max-h-80 space-y-1 overflow-y-auto">
            {train.stations.map((station, index) => {
              const isCurrent = simulationIndex !== null ? index === simulationIndex : index === train.current;
              const hasPassed = simulationIndex !== null ? index < simulationIndex : train.current >= 0 && index < train.current;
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
                      {simulationIndex !== null ? (isCurrent ? "Simulated train position" : hasPassed ? "Simulated crossed" : station.isHalt === false ? "Passing station" : "Upcoming station") : (isCurrent ? "Train here / last reported" : hasPassed ? "Crossed" : station.isHalt === false ? "Passing station" : "Upcoming station")}
                    </span>
                  </span>
                  {isCurrent && <span className="text-[10px] font-semibold text-primary">TRAIN</span>}
                </li>
              );
            })}
          </ol>
          </>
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
