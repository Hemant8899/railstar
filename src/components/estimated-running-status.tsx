import { useEffect, useMemo, useState } from "react";
import type { Train, Station } from "@/lib/train-data";

type TimedStop = { station: Station; arrival: number | null; departure: number | null };

function clockMinutes(date: string, time: string, dayOffset: number): number | null {
  if (!/^\d{2}:\d{2}$/.test(time) || time === "—") return null;
  const [hours, minutes] = time.split(":").map(Number);
  if (hours > 23 || minutes > 59) return null;
  const base = Date.parse(`${date}T00:00:00+05:30`);
  return Number.isFinite(base) ? Math.floor(base / 60000) + dayOffset * 1440 + hours * 60 + minutes : null;
}

function buildTimeline(stations: Station[], date: string): TimedStop[] {
  let previous = Math.floor(Date.parse(`${date}T00:00:00+05:30`) / 60000);
  return stations.map((station, index) => {
    const explicitArrivalDay = Number.isFinite(station.arrivalDay) ? Math.max(1, station.arrivalDay!) - 1 : null;
    const explicitDepartureDay = Number.isFinite(station.departureDay) ? Math.max(1, station.departureDay!) - 1 : null;
    let arrival = station.arrival && station.arrival !== "—"
      ? clockMinutes(date, station.arrival, explicitArrivalDay ?? 0)
      : null;
    let departure = station.departure && station.departure !== "—"
      ? clockMinutes(date, station.departure, explicitDepartureDay ?? 0)
      : null;
    if (arrival !== null && explicitArrivalDay === null && arrival < previous - 360) arrival += 1440;
    if (arrival !== null) previous = Math.max(previous, arrival);
    if (departure !== null && explicitDepartureDay === null && departure < previous - 360) departure += 1440;
    if (departure !== null) previous = Math.max(previous, departure);
    if (arrival !== null && departure !== null && departure < arrival) departure += 1440;
    if (index === 0 && arrival === null) arrival = null;
    return { station, arrival, departure };
  });
}

export function EstimatedRunningStatus({ train, journeyDate }: { train: Train; journeyDate: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    const onVisible = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const estimate = useMemo(() => {
    if (!journeyDate || train.stations.length < 2) return null;
    const stops = buildTimeline(train.stations, journeyDate);
    const valid = stops.filter((stop) => stop.arrival !== null || stop.departure !== null);
    if (valid.length < 2) return null;
    const current = Math.floor(now / 60000);
    const firstDeparture = stops.find((stop) => stop.departure !== null)?.departure ?? null;
    const lastArrival = [...stops].reverse().find((stop) => stop.arrival !== null)?.arrival ?? null;
    if (firstDeparture === null || lastArrival === null) return null;
    if (current < firstDeparture) return { kind: "before" as const, first: stops.find((stop) => stop.departure !== null)!.station };
    if (current > lastArrival) return { kind: "ended" as const, last: [...stops].reverse().find((stop) => stop.arrival !== null)!.station };

    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      if (stop.arrival !== null && stop.departure !== null && current >= stop.arrival && current <= stop.departure) {
        return { kind: "halt" as const, station: stop.station, next: stops[i + 1]?.station ?? null };
      }
      const depart = stop.departure ?? stop.arrival;
      const next = stops[i + 1];
      const nextArrival = next?.arrival ?? null;
      if (depart !== null && nextArrival !== null && current >= depart && current < nextArrival) {
        return { kind: "between" as const, previous: stop.station, next: next.station };
      }
    }
    const lastPassed = [...stops].reverse().find((stop) => stop.departure !== null && stop.departure <= current);
    const nextStop = stops.find((stop) => stop.arrival !== null && stop.arrival > current);
    if (lastPassed && nextStop) return { kind: "between" as const, previous: lastPassed.station, next: nextStop.station };
    return null;
  }, [train.stations, journeyDate, now]);

  return (
    <section className="border-b bg-muted/20 px-6 py-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold">Estimated running status</p>
          <p className="mt-1 text-[10px] text-muted-foreground">Timetable-based estimate • refreshed every 30 seconds • GPS not required</p>
        </div>
        <span className="rounded bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-bold text-amber-700">ESTIMATED · NOT LIVE-VERIFIED</span>
      </div>
      {!estimate ? (
        <p className="mt-2 text-[11px] text-muted-foreground">A complete timetable is not available, so Railstar cannot estimate this train's current progress.</p>
      ) : estimate.kind === "before" ? (
        <p className="mt-2 text-[11px]">Scheduled departure from <strong>{estimate.first.name}</strong> has not yet passed.</p>
      ) : estimate.kind === "halt" ? (
        <div className="mt-3 grid gap-2 text-[11px] sm:grid-cols-2">
          <p>Estimated at scheduled stop: <strong>{estimate.station.name}</strong></p>
          <p>Next scheduled halt: <strong>{estimate.next?.name ?? "Destination"}</strong></p>
        </div>
      ) : estimate.kind === "between" ? (
        <div className="mt-3 grid gap-2 text-[11px] sm:grid-cols-2">
          <p>Last scheduled departure: <strong>{estimate.previous.name}</strong></p>
          <p>Estimated next halt: <strong>{estimate.next.name}</strong></p>
        </div>
      ) : (
        <p className="mt-2 text-[11px]">The scheduled arrival time at <strong>{estimate.last.name}</strong> has passed. Actual arrival is not verified.</p>
      )}
      <p className="mt-2 text-[10px] text-muted-foreground">This is calculated from scheduled times only. Delays, diversions, cancellations and actual station crossings are not known without a live railway data source.</p>
    </section>
  );
}
