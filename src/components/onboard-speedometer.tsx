import {
  AlertTriangle,
  Compass,
  Gauge,
  LocateFixed,
  Navigation,
  Satellite,
  ShieldCheck,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTrainGps } from "@/hooks/use-train-gps";
import { compassDirection, gpsSignal, movementState } from "@/lib/train-gps";

const GAUGE_MAX_KMH = 180;

export function OnboardSpeedometer({ trainNumber }: { trainNumber: string }) {
  const { status, reading, peakSpeedKmh, error, stale, paused, start, stop } = useTrainGps();
  const active = status === "requesting" || status === "tracking";
  const speed = reading?.speedKmh ?? null;
  const gaugeProgress = Math.min((speed ?? 0) / GAUGE_MAX_KMH, 1);
  const direction = compassDirection(reading?.heading ?? null);
  const updatedTime = reading
    ? new Date(reading.measuredAt).toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : null;

  return (
    <section className="onboard-panel" aria-labelledby={`onboard-title-${trainNumber}`}>
      <div className="onboard-header">
        <div>
          <span className="onboard-kicker">
            <LocateFixed size={13} />
            Onboard mode
          </span>
          <h3 id={`onboard-title-${trainNumber}`}>Inside the train</h3>
          <p>Measure your ground speed with this device’s GPS.</p>
        </div>
        <span className="onboard-source">
          <Satellite size={12} />
          Device GPS
        </span>
      </div>

      {error && (
        <div className="onboard-error" role="alert">
          <AlertTriangle size={17} className="shrink-0" />
          <div>
            <p>{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={start}>
              Try GPS again
            </Button>
          </div>
        </div>
      )}

      {!active && !error ? (
        <div className="onboard-start">
          <div className="onboard-start-icon" aria-hidden="true">
            <Gauge size={26} />
          </div>
          <div>
            <p className="text-xs font-bold">Travelling on {trainNumber}?</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Allow location access to see your live speed, top speed and direction.
            </p>
          </div>
          <Button onClick={start} className="onboard-start-button">
            <LocateFixed size={16} />
            Start onboard GPS
          </Button>
        </div>
      ) : null}

      {active ? (
        <div className="onboard-dashboard">
          <div
            className="speed-gauge"
            role="img"
            aria-label={
              speed === null
                ? "Waiting for a GPS speed reading"
                : `GPS speed ${Math.round(speed)} kilometres per hour`
            }
          >
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <circle className="speed-gauge-track" cx="100" cy="100" r="82" pathLength="100" />
              <circle
                className="speed-gauge-value"
                cx="100"
                cy="100"
                r="82"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - gaugeProgress * 100}
              />
            </svg>
            <div className="speed-gauge-center">
              <span className="speed-value">{speed === null ? "—" : Math.round(speed)}</span>
              <span className="speed-unit">km/h</span>
              <span className="speed-caption">
                {stale && speed !== null ? "Last measured" : "GPS speed"}
              </span>
            </div>
          </div>

          <div className="onboard-readings">
            <div className="onboard-state">
              <span className={`onboard-signal-dot ${stale ? "interrupted" : ""}`} />
              <div>
                <p className="text-xs font-bold">
                  {status === "requesting"
                    ? "Requesting location access"
                    : paused
                      ? "GPS paused while this screen is inactive"
                      : stale
                        ? "Acquiring GPS signal"
                        : movementState(speed)}
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                  {status === "requesting"
                    ? "Choose Allow when your browser asks for location."
                    : stale
                      ? updatedTime
                        ? `Holding the last reading from ${updatedTime} IST. Move near a window if the signal is blocked.`
                        : "Waiting for the first position. GPS can take a moment indoors."
                      : `${gpsSignal(reading?.accuracyMeters ?? null)} · Live onboard reading`}
                </p>
              </div>
            </div>

            <dl className="onboard-metrics">
              <div>
                <dt>
                  <Gauge size={13} /> Top speed
                </dt>
                <dd>{Math.round(peakSpeedKmh)} km/h</dd>
              </div>
              <div>
                <dt>
                  <Navigation size={13} /> Direction
                </dt>
                <dd>
                  {direction}
                  {reading?.heading !== null && reading?.heading !== undefined
                    ? ` · ${Math.round(reading.heading)}°`
                    : ""}
                </dd>
              </div>
              <div>
                <dt>
                  <Compass size={13} /> Accuracy
                </dt>
                <dd>
                  {reading?.accuracyMeters === null || reading?.accuracyMeters === undefined
                    ? "Unavailable"
                    : `±${Math.round(reading.accuracyMeters)} m`}
                </dd>
              </div>
            </dl>

            <Button variant="outline" size="sm" onClick={stop} className="w-fit">
              <Square size={13} />
              Stop GPS
            </Button>
          </div>
        </div>
      ) : null}

      <div className="onboard-privacy">
        <ShieldCheck size={13} className="shrink-0" />
        <p>
          GPS speed is approximate and separate from RailEngine live train data. Your location is
          not uploaded or saved. Keep this screen open; GPS may pause in the background or inside
          tunnels.
        </p>
      </div>
    </section>
  );
}
