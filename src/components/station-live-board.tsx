import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Search, TrainFront } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getErailStationLiveBoard, type StationLiveTrain } from "@/lib/erail-station-live.functions";

export function StationLiveBoard() {
  const getBoard = useServerFn(getErailStationLiveBoard);
  const [stationCode, setStationCode] = useState("MMCT");
  const [trains, setTrains] = useState<StationLiveTrain[]>([]);
  const [updatedAt, setUpdatedAt] = useState("");
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);

  async function loadBoard(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await getBoard({ data: { stationCode } });
      setTrains(result.trains);
      setUpdatedAt(result.updatedAt);
      setError(result.error ?? "");
      setSearched(true);
    } catch {
      setTrains([]);
      setError("Unable to load this station board. Check the station code and try again.");
      setSearched(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page-width py-7" aria-label="Station live board">
      <div className="status-panel p-5">
        <div className="mb-4">
          <p className="eyebrow text-primary">Additional railway data</p>
          <h2 className="text-xl font-extrabold">Station Live Board<span className="text-primary">.</span></h2>
          <p className="mt-1 text-xs text-muted-foreground">Arrivals and departures reported for a station. This is not GPS train tracking.</p>
        </div>
        <form onSubmit={(event) => void loadBoard(event)} className="flex flex-wrap gap-2">
          <label className="min-w-0 flex-1">
            <span className="field-label">Station code</span>
            <input
              className="search-field w-full uppercase"
              value={stationCode}
              onChange={(event) => setStationCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              minLength={2}
              maxLength={6}
              required
              aria-label="Station code"
              placeholder="e.g. MMCT"
            />
          </label>
          <Button type="submit" className="self-end" disabled={busy || stationCode.length < 2}>
            {busy ? <RefreshCw className="animate-spin" /> : <Search />}
            {busy ? "Loading…" : "Show board"}
          </Button>
        </form>
        {error && <p role="status" className="mt-3 text-xs text-warning">{error}</p>}
        {searched && !error && (
          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold">{trains.length} trains · {stationCode}</p>
              {updatedAt && <p className="text-[10px] text-muted-foreground">Fetched {new Date(updatedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>}
            </div>
            <div className="max-h-96 divide-y overflow-y-auto">
              {trains.map((train, index) => (
                <div key={`${train.number}:${index}`} className="flex items-start gap-3 py-3">
                  <TrainFront size={17} className="mt-0.5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold">{train.number} · {train.name}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{train.from} → {train.to}</p>
                    <p className="mt-1 text-[11px]">{train.timeAt} · {train.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="mt-3 text-[10px] text-muted-foreground">Source: eRail station-live page via the stationLive parser from your indian-rail-api repository. Availability and refresh frequency depend on the source.</p>
      </div>
    </section>
  );
}
