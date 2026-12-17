import { useEffect, useRef, useState } from "react";
import { TrainFront } from "lucide-react";
import type { Train } from "@/lib/train-data";

type SimulationPhase = "waiting" | "running" | "crossed" | "skipping" | "stopped";
type TrainModelKey = "rajdhani" | "shatabdi" | "vande-bharat" | "duronto" | "tejas" | "humsafar" | "express";

function resolveTrainModel(train: Train): { key: TrainModelKey; locomotive: string; coach: string; label: string; rake: string } {
  const identity = `${train.category} ${train.name}`.toLowerCase();
  if (/vande\s*bharat/.test(identity)) return { key: "vande-bharat", locomotive: "INTEGRATED TRAINSET", coach: "VANDE BHARAT", label: "VANDE BHARAT", rake: "Aerodynamic trainset" };
  if (/rajdhani/.test(identity)) return { key: "rajdhani", locomotive: "WAP-7", coach: "LHB RAJDHANI", label: "RAJDHANI", rake: "Red LHB AC rake" };
  if (/shatabdi/.test(identity)) return { key: "shatabdi", locomotive: "WAP-5", coach: "LHB CHAIR CAR", label: "SHATABDI", rake: "Blue and silver LHB rake" };
  if (/duronto/.test(identity)) return { key: "duronto", locomotive: "WAP-7", coach: "LHB DURONTO", label: "DURONTO", rake: "Green and yellow LHB rake" };
  if (/tejas/.test(identity)) return { key: "tejas", locomotive: "WAP-7", coach: "TEJAS", label: "TEJAS", rake: "Tejas livery rake" };
  if (/humsafar/.test(identity)) return { key: "humsafar", locomotive: "WAP-7", coach: "HUMSAFAR", label: "HUMSAFAR", rake: "Teal Humsafar LHB rake" };
  return { key: "express", locomotive: "WAP-4 / WAP-7", coach: "ICF / LHB", label: "EXPRESS", rake: "Mail / Express passenger rake" };
}

export function TrainSimulation({ train }: { train: Train }) {
  const stations = train.stations;
  const currentIndex = train.current;
  const model = resolveTrainModel(train);
  const isLive = train.live?.isLive === true;
  const isDemoMode = !isLive;
  const hasValidStation = currentIndex >= 0 && currentIndex < stations.length;
  const locationStatus = (train.live?.locationStatus ?? "").toLowerCase().replace(/[_ ]/g, "-");
  const isActuallyAtStation = ["at-station", "stopped", "arrived", "halted", "stationary"].includes(locationStatus);
  const liveMovementText = `${train.live?.status ?? ""} ${train.live?.statusText ?? ""} ${locationStatus}`.toLowerCase();
  const isConfirmedMoving = /\b(running|moving|underway|in[- ]motion|en[- ]route)\b/.test(liveMovementText) || (typeof train.live?.speedKmph === "number" && train.live.speedKmph > 0);
  const previousIndex = useRef<number | null>(null);
  const [phase, setPhase] = useState<SimulationPhase>(isDemoMode ? "running" : "waiting");
  const [crossedStationName, setCrossedStationName] = useState("");

  useEffect(() => {
    if (!isLive) {
      previousIndex.current = null;
      setPhase("running");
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
      const passedStops = stations.slice(priorIndex + 1, currentIndex + 1);
      const skippedStops = passedStops.filter((station) => station.isHalt === false);
      const passedNames = (skippedStops.length ? skippedStops : [stations[priorIndex]])
        .map((station) => station?.name ?? station?.code)
        .filter(Boolean);
      setCrossedStationName(passedNames.join(" · ") || "previous station");
      setPhase(skippedStops.length ? "skipping" : "crossed");
      const timer = window.setTimeout(() => setPhase(isConfirmedMoving ? "running" : "waiting"), 2600);
      return () => window.clearTimeout(timer);
    }
    setPhase(isConfirmedMoving ? "running" : "waiting");
  }, [currentIndex, isLive, hasValidStation, isActuallyAtStation, isConfirmedMoving, stations]);

  const currentStation = isLive ? stations[currentIndex] : undefined;
  const nextStation = isLive ? stations[Math.min(currentIndex + 1, stations.length - 1)] : undefined;
  const liveSpeed = typeof train.live?.speedKmph === "number" && Number.isFinite(train.live.speedKmph) ? Math.round(train.live.speedKmph) : null;
  const phaseLabel = isDemoMode ? "DEMO SIMULATION · TRAIN IN MOTION" : ({ waiting: "AWAITING LIVE POSITION", running: "TRAIN IN MOTION", crossed: "STATION CROSSED", skipping: "PASSING · NO HALT", stopped: "TRAIN STOPPED" })[phase];
  const displayedSpeed = liveSpeed ?? (isDemoMode ? 80 : null);
  const nextHalt = isLive && hasValidStation ? stations.slice(currentIndex + 1).find((station) => station.isHalt !== false) : undefined;

  return (
    <section className="train-sim-panel" aria-label="Live-triggered train movement animation">
      <div className="train-sim-header">
        <div>
          <div className="train-sim-kicker"><TrainFront size={13} /> TRAIN MOVEMENT</div>
          <h3>{train.number} · {train.name}</h3>
          <p>{train.from} <span aria-hidden="true">→</span> {train.to}</p>
        </div>
        <span className="train-sim-demo">{isDemoMode ? "DEMO SIMULATION · NOT LIVE" : "RAILENGINE LIVE ANIMATION"}</span>
      </div>

      <div className={`train-sim-stage phase-${phase} model-${model.key}`}>
        <div className="train-sim-skyline" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <div className="train-sim-speed" aria-live="polite"><strong>{displayedSpeed === null ? "—" : displayedSpeed}</strong><span>km/h</span><small>{isDemoMode ? "DEMO SPEED · NOT REAL" : liveSpeed === null ? "LIVE SPEED UNAVAILABLE" : "RAILENGINE LIVE SPEED"}</small></div>
        <div className={`train-sim-train-wrap phase-${phase}`} aria-label={`${train.number} ${model.label} ${phaseLabel.toLowerCase()}`}>
          <div className={`train-sim-train model-train-${model.key}`} aria-hidden="true">
            {model.key === "vande-bharat" ? (
              <>
                {[0, 1, 2, 3].map((coach) => <div className={`train-sim-coach coach-${model.key}`} key={coach}><div className="train-sim-roof-detail" /><div className="train-sim-windows"><i /><i /><i /><i /><i /></div><span className="train-sim-coach-name">{model.label}</span><span className="train-sim-bogie"><i /><i /></span></div>)}
                <div className="train-sim-vb-nose"><span className="train-sim-vb-windshield" /><span className="train-sim-vb-light" /><span className="train-sim-vb-mark">VB</span></div>
              </>
            ) : (
              <>
                {[0, 1, 2, 3].map((coach) => <div className={`train-sim-coach coach-${model.key}`} key={coach}><div className="train-sim-roof-detail" /><div className="train-sim-windows"><i /><i /><i /><i /><i /></div><span className="train-sim-coach-name">{coach === 0 ? model.label : train.number}</span><span className="train-sim-coach-stripe" /><span className="train-sim-bogie"><i /><i /></span></div>)}
                <div className="train-sim-engine"><span className="train-sim-pantograph" /><div className="train-sim-windshield" /><div className="train-sim-windshield second" /><div className="train-sim-headlight" /><span className="train-sim-number">{model.locomotive}</span><span className="train-sim-loco-stripe" /><span className="train-sim-loco-grille" /><span className="train-sim-bogie" /></div>
              </>
            )}
          </div>
        </div>
        <div className="train-sim-track" aria-hidden="true"><span /><span /></div>
        <div className="train-sim-station" aria-hidden="true"><span className="train-sim-platform" /><span className="train-sim-station-sign">{nextStation?.code || "STN"}</span></div>
      </div>

      <div className="train-sim-footer">
        <div className="min-w-0">
          <span className={`train-sim-state state-${phase}`}><span />{phaseLabel}</span>
          <p>{isDemoMode ? `${train.name} · Demo movement only; RailEngine live position is unavailable` : phase === "stopped" ? `${train.name} · Stopped at ${currentStation?.name || train.live?.currentStation || "reported station"}` : phase === "skipping" ? `${train.name} · Passed without halt: ${crossedStationName}` : phase === "crossed" ? `${train.name} · Crossed ${crossedStationName}` : `${train.name} · Running near ${currentStation?.name || train.live?.currentStation || nextStation?.name || "station not reported"}`}</p>
        </div>
        {isLive && nextHalt && <p className="train-sim-next-halt">Next scheduled halt: <strong>{nextHalt.name}</strong> · {nextHalt.code}</p>}
      </div>
      <p className="train-sim-note">{model.locomotive} · {model.rake}. {isDemoMode ? "Demo animation and 80 km/h demo speed are illustrative only; no real train position or speed is being reported." : "Speed and movement status use RailEngine data only; unavailable live speed is shown as —."} No separate API calls or page refresh.</p>
    </section>
  );
}
