import { useEffect, useRef, useState } from "react";
import { TrainFront } from "lucide-react";
import type { Train } from "@/lib/train-data";
import { Train3DViewer } from "@/components/train-3d-viewer";

type SimulationPhase = "waiting" | "running" | "crossed" | "skipping" | "stopped";
type TrainModelKey = "rajdhani" | "shatabdi" | "vande-bharat" | "duronto" | "tejas" | "humsafar" | "express" | "superfast" | "utkrisht" | "icf";

function resolveTrainModel(train: Train): { key: TrainModelKey; locomotive: string; label: string; rake: string } {
  const identity = `${train.category} ${train.name}`.toLowerCase().replace(/[_-]+/g, " ");
  if (/vande\s*bharat/.test(identity)) return { key: "vande-bharat", locomotive: "VANDE BHARAT TRAINSET", label: "VANDE BHARAT", rake: "Vande Bharat trainset" };
  if (/tejas/.test(identity)) return { key: "tejas", locomotive: "WAP-7", label: "TEJAS", rake: "Tejas orange patterned LHB rake" };
  if (/rajdhani/.test(identity)) return { key: "rajdhani", locomotive: "WAP-7", label: "RAJDHANI", rake: "Tejas orange patterned LHB rake" };
  if (/superfast|super fast|\bsf\b/.test(identity)) return { key: "superfast", locomotive: "WAP-7", label: "SUPERFAST", rake: "Red and grey LHB rake" };
  if (/\bicf\b/.test(identity)) return { key: "icf", locomotive: "WAP-7", label: "EXPRESS", rake: "Blue ICF coach rake" };
  if (/shatabdi/.test(identity)) return { key: "shatabdi", locomotive: "WAP-5", label: "SHATABDI", rake: "Blue LHB rake" };
  if (/duronto/.test(identity)) return { key: "duronto", locomotive: "WAP-7", label: "DURONTO", rake: "Green LHB rake" };
  if (/humsafar/.test(identity)) return { key: "humsafar", locomotive: "WAP-7", label: "HUMSAFAR", rake: "Teal LHB rake" };
  return { key: "utkrisht", locomotive: "WAP-7", label: "EXPRESS", rake: "Utkrisht cream-yellow rake with maroon stripe" };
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
  const isConfirmedMoving = /\\b(running|moving|underway|in[- ]motion|en[- ]route)\\b/.test(liveMovementText) ||
    (typeof train.live?.speedKmph === "number" && train.live.speedKmph > 0);
  const previousIndex = useRef<number | null>(null);
  const [phase, setPhase] = useState<SimulationPhase>(isDemoMode ? "running" : "waiting");
  const [crossedStationName, setCrossedStationName] = useState("");
  const [viewMode, setViewMode] = useState<"animation" | "3d">("animation");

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
        .map((station) => station?.name ?? station?.code).filter(Boolean);
      setCrossedStationName(passedNames.join(" · ") || "previous station");
      setPhase(skippedStops.length ? "skipping" : "crossed");
      const timer = window.setTimeout(() => setPhase(isConfirmedMoving ? "running" : "waiting"), 2600);
      return () => window.clearTimeout(timer);
    }
    setPhase(isConfirmedMoving ? "running" : "waiting");
  }, [currentIndex, isLive, hasValidStation, isActuallyAtStation, isConfirmedMoving, stations]);

  const currentStation = isLive ? stations[currentIndex] : undefined;
  const liveSpeed = typeof train.live?.speedKmph === "number" && Number.isFinite(train.live.speedKmph)
    ? Math.round(train.live.speedKmph) : null;
  const phaseLabel = isDemoMode ? "3D DEMO · NOT LIVE" : ({
    waiting: "AWAITING LIVE POSITION", running: "TRAIN IN MOTION", crossed: "STATION CROSSED",
    skipping: "PASSING · NO HALT", stopped: "TRAIN STOPPED",
  } as Record<SimulationPhase, string>)[phase];
  const nextHalt = isLive && hasValidStation
    ? stations.slice(currentIndex + 1).find((station) => station.isHalt !== false) : undefined;
  const trainMoving = phase === "running" || phase === "crossed" || phase === "skipping" || isDemoMode;

  return (
    <section className="train-sim-panel" aria-label="3D train movement simulation">
      <div className="train-sim-header">
        <div>
          <div className="train-sim-kicker"><TrainFront size={13} /> 3D TRAIN MOVEMENT</div>
          <h3>{train.number} · {train.name}</h3>
          <p>{train.from} <span aria-hidden="true">→</span> {train.to}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" className="rounded-md border border-primary/40 px-3 py-2 text-[10px] font-bold text-primary" aria-pressed={viewMode === "3d"} onClick={() => setViewMode(viewMode === "3d" ? "animation" : "3d")}>{viewMode === "3d" ? "BACK TO ANIMATION" : "3D MODE · FREE CAMERA"}</button><span className="train-sim-demo">{isDemoMode ? "3D DEMO · NOT LIVE" : "RAILENGINE LIVE ANIMATION"}</span></div>
      </div>

      {viewMode === "3d" ? <Train3DViewer train={train} /> : <div className={`rail-3d-scene rail-3d-${model.key} phase-${phase}`}>
        <div className="rail-3d-sky"><span className="rail-3d-sun" /><span className="rail-3d-cloud cloud-a" /><span className="rail-3d-cloud cloud-b" /></div>
        <div className="rail-3d-speed"><strong>{liveSpeed === null ? "—" : liveSpeed}</strong><span>km/h</span><small>{liveSpeed === null ? "LIVE SPEED UNAVAILABLE" : "RAILENGINE LIVE SPEED"}</small></div>
        <div className="rail-3d-landscape"><i /><i /><i /><i /><i /></div>
        <div className="rail-3d-station-building"><span>INDIAN RAILWAYS</span><i /><i /><i /></div>
        <div className="rail-3d-platform"><span className="rail-3d-platform-edge" /><span className="rail-3d-platform-marking" /></div>
        <div className="rail-3d-canopy"><span /><span /><span /><span /></div>
        <div className="rail-3d-overhead-wire" />
        <div className={`rail-3d-train-motion ${trainMoving ? "is-moving" : ""}`}>
          <div className="rail-3d-train">
            {model.key === "vande-bharat" ? (
              <>
                {[0, 1, 2, 3].map((coach) => <div className="rail-3d-car rail-3d-vb-car" key={coach}><div className="rail-3d-roof" /><div className="rail-3d-side"><div className="rail-3d-windows">{[0,1,2,3,4].map((w) => <i key={w} />)}</div><b>VANDE BHARAT</b></div><div className="rail-3d-wheels"><i /><i /><i /><i /></div></div>)}
                <div className="rail-3d-nose"><i /><b>VB</b></div>
              </>
            ) : (
              <>
                {[0, 1, 2, 3].map((coach) => <div className="rail-3d-car" key={coach}><div className="rail-3d-roof" /><div className="rail-3d-side"><div className="rail-3d-windows">{[0,1,2,3,4].map((w) => <i key={w} />)}</div><b>{coach === 0 ? model.label : train.number}</b><span className="rail-3d-stripe" /></div><div className="rail-3d-wheels"><i /><i /><i /><i /></div></div>)}
                <div className="rail-3d-loco"><div className="rail-3d-loco-roof"><i /></div><div className="rail-3d-loco-side"><span className="rail-3d-windscreen" /><span className="rail-3d-windscreen second" /><b>{model.locomotive}</b><span className="rail-3d-loco-stripe" /></div><div className="rail-3d-loco-front"><i /><i /></div><div className="rail-3d-wheels"><i /><i /><i /><i /></div></div>
              </>
            )}
          </div>
        </div>
        <div className="rail-3d-track"><div className="rail-3d-sleepers" /><div className="rail-3d-rail rail-a" /><div className="rail-3d-rail rail-b" /></div>
        <div className="rail-3d-station-sign">{train.live?.nextStationCode || nextHalt?.code || "INDIAN RAILWAYS"}</div>
      </div>}

      <div className="train-sim-footer">
        <div className="min-w-0">
          <span className={`train-sim-state state-${phase}`}><span />{phaseLabel}</span>
          <p>{isDemoMode ? `${train.name} · Illustrative 3D movement; live position unavailable` : phase === "stopped"
            ? `${train.name} · Stopped at ${currentStation?.name || train.live?.currentStation || "reported station"}`
            : phase === "skipping" ? `${train.name} · Passed without halt: ${crossedStationName}`
            : phase === "crossed" ? `${train.name} · Crossed ${crossedStationName}`
            : `${train.name} · Running near ${currentStation?.name || train.live?.currentStation || train.live?.nextStation || "station not reported"}`}</p>
        </div>
        {isLive && nextHalt && <p className="train-sim-next-halt">Next scheduled halt: <strong>{nextHalt.name}</strong> · {nextHalt.code}</p>}
      </div>
      <p className="train-sim-note">{viewMode === "3d" ? "Interactive free-camera 3D coach preview. The station environment and live movement scene are shown in Animation mode." : `${model.locomotive} · ${model.rake}. Station platform, canopy, overhead wires and surroundings are shown for every train category. ${liveSpeed === null ? "Actual speed is shown only when RailEngine reports it." : "Speed from RailEngine live data."} The animation is illustrative and does not create a separate API request.`}</p>
    </section>
  );
}
