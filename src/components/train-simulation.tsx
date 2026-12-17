import { useEffect, useRef, useState } from "react";
import { TrainFront } from "lucide-react";
import type { Train } from "@/lib/train-data";

type SimulationPhase = "waiting" | "running" | "crossed" | "stopped";

export function TrainSimulation({ train }: { train: Train }) {
  const stations = train.stations;
  const currentIndex = train.current;
  // Live movement can be confirmed even when RailEngine has not resolved a station index yet.
  // Do not suppress the train animation just because the station marker is temporarily unavailable.
  const isLive = train.live?.isLive === true;
  const hasValidStation = currentIndex >= 0 && currentIndex < stations.length;
  const locationStatus = (train.live?.locationStatus ?? "").toLowerCase().replace(/[_ ]/g, "-");
  const isActuallyAtStation = ["at-station", "stopped", "arrived", "halted", "stationary"].includes(locationStatus);
  const liveMovementText = `${train.live?.status ?? ""} ${train.live?.statusText ?? ""} ${locationStatus}`.toLowerCase();
  const isConfirmedMoving = /\b(running|moving|underway|in[- ]motion|en[- ]route)\b/.test(liveMovementText) || (typeof train.live?.speedKmph === "number" && train.live.speedKmph > 0);
  const previousIndex = useRef<number | null>(null);
  const [phase, setPhase] = useState<SimulationPhase>("waiting");
  const [crossedStationName, setCrossedStationName] = useState("");

  useEffect(() => {
    if (!isLive) {
      previousIndex.current = null;
      setPhase("waiting");
      setCrossedStationName("");
      return;
    }

    const priorIndex = previousIndex.current;
    previousIndex.current = currentIndex;

    if (hasValidStation && isActuallyAtStation) {
      setPhase("stopped");
      return;
    }

    if (priorIndex !== null && hasValidStation && currentIndex > priorIndex) {
      setCrossedStationName(stations[priorIndex]?.name ?? stations[priorIndex]?.code ?? "previous station");
      setPhase("crossed");
      const timer = window.setTimeout(() => setPhase(isConfirmedMoving ? "running" : "waiting"), 2600);
      return () => window.clearTimeout(timer);
    }

    setPhase(isConfirmedMoving ? "running" : "waiting");
  }, [currentIndex, isLive, hasValidStation, isActuallyAtStation, isConfirmedMoving, stations]);

  const currentStation = isLive ? stations[currentIndex] : undefined;
  const nextStation = isLive ? stations[Math.min(currentIndex + 1, stations.length - 1)] : undefined;
  const liveSpeed = typeof train.live?.speedKmph === "number" && Number.isFinite(train.live.speedKmph) ? Math.round(train.live.speedKmph) : null;
  const phaseLabel = ({
    waiting: "AWAITING LIVE CROSSING",
    running: "TRAIN IN MOTION",
    crossed: "STATION CROSSED",
    stopped: "TRAIN STOPPED",
  })[phase];

  return (
    <section className="train-sim-panel" aria-label="Live-triggered train movement animation">
      <div className="train-sim-header">
        <div>
          <div className="train-sim-kicker"><TrainFront size={13} /> TRAIN MOVEMENT</div>
          <h3>{train.number} · {train.name}</h3>
          <p>{train.from} <span aria-hidden="true">→</span> {train.to}</p>
        </div>
        <span className="train-sim-demo">LIVE-TRIGGERED ANIMATION</span>
      </div>

      <div className={`train-sim-stage phase-${phase}`}>
        <div className="train-sim-skyline" aria-hidden="true">
          <span /><span /><span /><span /><span />
        </div>
        <div className="train-sim-speed" aria-live="polite"><strong>{liveSpeed === null ? "—" : liveSpeed}</strong><span>km/h</span><small>{liveSpeed === null ? "LIVE SPEED UNAVAILABLE" : "LIVE SPEED"}</small></div>
        <div className={`train-sim-train-wrap phase-${phase}`} aria-label={`${train.number} ${phaseLabel.toLowerCase()}`}>
          <div className="train-sim-train" aria-hidden="true">
            {[0, 1, 2, 3].map((coach) => (
              <div className="train-sim-coach tejas-coach" key={coach}>
                <div className="train-sim-roof-detail" />
                <div className="train-sim-windows"><i /><i /><i /><i /><i /></div>
                <span className="train-sim-coach-name">{coach === 0 ? "TEJAS" : train.number}</span>
                <span className="train-sim-coach-stripe" />
                <span className="train-sim-bogie" />
              </div>
            ))}
            <div className="train-sim-engine wap7-engine">
              <span className="train-sim-pantograph" />
              <div className="train-sim-windshield" /><div className="train-sim-windshield second" />
              <div className="train-sim-headlight" />
              <span className="train-sim-number">{train.number}</span>
              <span className="train-sim-loco-stripe" /><span className="train-sim-loco-grille" />
              <span className="train-sim-bogie" />
            </div>
          </div>
          </div>
        </div>
        <div className="train-sim-track" aria-hidden="true"><span /><span /></div>
        <div className="train-sim-station" aria-hidden="true"><span className="train-sim-platform" /><span className="train-sim-station-sign">{nextStation?.code || "STN"}</span></div>
      </div>

      <div className="train-sim-footer">
        <div className="min-w-0">
          <span className={`train-sim-state state-${phase}`}><span />{phaseLabel}</span>
          <p>{!isLive
            ? `${train.name} · waiting for confirmed live station position`
            : phase === "stopped"
              ? `${train.name} · Stopped at ${currentStation?.name || train.live?.currentStation || "reported station"}`
              : phase === "crossed"
                ? `${train.name} · Crossed ${crossedStationName}`
                : `${train.name} · Running near ${currentStation?.name || train.live?.currentStation || nextStation?.name || "station not reported"}`}</p>
        </div>
      </div>
      <p className="train-sim-note">WAP-7 locomotive · Tejas-style coaches. Speed uses RailEngine live data only; unavailable speed is shown as —. No separate API calls or page refresh.</p>
    </section>
  );
}
