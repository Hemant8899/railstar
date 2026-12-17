import { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw, TrainFront } from "lucide-react";
import type { Train } from "@/lib/train-data";

type SimulationPhase = "running" | "crossed" | "stopped";

export function TrainSimulation({ train }: { train: Train }) {
  const stations = train.stations;
  const initialIndex = Math.max(0, Math.min(train.current, Math.max(0, stations.length - 1)));
  const [active, setActive] = useState(false);
  const [phase, setPhase] = useState<SimulationPhase>("stopped");
  const [stationIndex, setStationIndex] = useState(initialIndex);
  const currentStation = stations[stationIndex];
  const nextStation = stations[Math.min(stationIndex + 1, stations.length - 1)];
  const phaseLabel = useMemo(() => ({
    running: "TRAIN RUNNING",
    crossed: "STATION CROSSED",
    stopped: "TRAIN STOPPED",
  })[phase], [phase]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setPhase((current) => {
        if (current === "running") return "crossed";
        if (current === "crossed") return "stopped";
        setStationIndex((index) => stations.length > 1 ? (index + 1) % stations.length : index);
        return "running";
      });
    }, 2600);
    return () => window.clearInterval(timer);
  }, [active, stations.length]);

  function reset() {
    setActive(false);
    setPhase("stopped");
    setStationIndex(initialIndex);
  }

  return (
    <section className="train-sim-panel" aria-label="Animated train demo simulation">
      <div className="train-sim-header">
        <div>
          <div className="train-sim-kicker"><TrainFront size={13} /> TRAIN MOVEMENT PREVIEW</div>
          <h3>{train.number} · {train.name}</h3>
          <p>{train.from} <span aria-hidden="true">→</span> {train.to}</p>
        </div>
        <span className="train-sim-demo">DEMO SIMULATION</span>
      </div>

      <div className="train-sim-stage">
        <div className="train-sim-skyline" aria-hidden="true">
          <span /><span /><span /><span /><span />
        </div>
        <div className={`train-sim-train-wrap phase-${phase}`} aria-label={`${train.number} ${phaseLabel.toLowerCase()}`}>
          <div className="train-sim-train">
            <div className="train-sim-engine">
              <div className="train-sim-windshield" />
              <div className="train-sim-headlight" />
              <span className="train-sim-number">{train.number}</span>
            </div>
            {[0, 1, 2, 3].map((coach) => (
              <div className="train-sim-coach" key={coach}>
                <div className="train-sim-windows"><i /><i /><i /><i /></div>
                {coach === 1 && <span className="train-sim-coach-name">{train.name}</span>}
              </div>
            ))}
            <span className="train-sim-wheel wheel-a" /><span className="train-sim-wheel wheel-b" />
            <span className="train-sim-wheel wheel-c" /><span className="train-sim-wheel wheel-d" />
          </div>
        </div>
        <div className="train-sim-track" aria-hidden="true"><span /><span /></div>
        <div className="train-sim-station" aria-hidden="true"><span className="train-sim-platform" /><span className="train-sim-station-sign">{nextStation?.code || "STN"}</span></div>
      </div>

      <div className="train-sim-footer">
        <div className="min-w-0">
          <span className={`train-sim-state state-${phase}`}><span />{phaseLabel}</span>
          <p>{phase === "stopped"
            ? `Stopped at ${currentStation?.name || train.live?.currentStation || "reported station"}`
            : phase === "crossed"
              ? `Crossed ${currentStation?.name || "the station"} · moving onward`
              : `Running towards ${nextStation?.name || train.to}`}</p>
        </div>
        <div className="train-sim-controls">
          <button type="button" onClick={() => setActive((value) => !value)} aria-pressed={active}>
            {active ? <Pause size={14} /> : <Play size={14} />}
            {active ? "Pause" : "Start"}
          </button>
          <button type="button" className="train-sim-reset" onClick={reset} aria-label="Reset train simulation"><RotateCcw size={14} /></button>
        </div>
      </div>
      <p className="train-sim-note">Illustrative animation only. Live train position and station confirmations are shown separately above.</p>
    </section>
  );
}
