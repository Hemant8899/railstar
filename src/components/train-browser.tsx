import { useEffect, useRef, useState, type FormEvent } from "react";
import { searchLokoBetween, searchLokoStations, searchLokoTrains } from "@/lib/loko-client";
import type { SearchTrain } from "@/lib/train-search";
import { Button } from "@/components/ui/button";
import { ArrowRight, Search, RefreshCw } from "lucide-react";

export function TrainBrowser({
  date,
  onChoose,
}: {
  date: string;
  onChoose: (number: string, date: string) => void;
}) {
  const [mode, setMode] = useState<"name" | "between">("name");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [stations, setStations] = useState<{ code: string; name: string }[]>([]);
  const [trains, setTrains] = useState<SearchTrain[]>([]);
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "delayed" | "on-time">("all");
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [visibleCount, setVisibleCount] = useState(30);
  const stationLookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stationLookupVersion = useRef(0);

  useEffect(() => () => {
    if (stationLookupTimer.current) clearTimeout(stationLookupTimer.current);
    stationLookupVersion.current += 1;
  }, []);

  function lookupStations(value: string) {
    const query = value.trim();
    const version = ++stationLookupVersion.current;
    if (stationLookupTimer.current) clearTimeout(stationLookupTimer.current);
    if (query.length < 2) {
      setStations([]);
      return;
    }
    stationLookupTimer.current = setTimeout(async () => {
      try {
        const result = await searchLokoStations(query);
        if (version === stationLookupVersion.current) setStations(result);
      } catch {
        if (version === stationLookupVersion.current) {
          setError("Unable to search station names. Please try again.");
        }
      }
    }, 300);
  }
  function changeMode(next: typeof mode) {
    setMode(next);
    setTrains([]);
    setSearched(false);
    setError("");
    setFilter("");
  }
  function stationCode(value: string) {
    return (
      stations.find(
        (station) =>
          `${station.name} · ${station.code}` === value ||
          station.code === value.trim().toUpperCase() ||
          station.name.toLowerCase() === value.toLowerCase(),
      )?.code ?? value.trim().toUpperCase()
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setTrains([]);
    setSearched(false);
    setVisibleCount(30);
    setFilter("");
    try {
      if (mode === "between" && stationCode(from) === stationCode(to)) {
        setError("Choose different departure and arrival stations.");
        return;
      }
      const results = mode === "name"
        ? await searchLokoTrains(query.trim())
        : await searchLokoBetween(stationCode(from), stationCode(to), date);
      setTrains(results);
      setSearched(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Loko search is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const filtered = trains.filter((train) => {
    const matchesText = `${train.number} ${train.name}`.toLowerCase().includes(filter.toLowerCase());
    const status = train.status.toLowerCase();
    const isDelayed = /delay|late|\+\s*\d+\s*min/.test(status);
    const isOnTime = /on[ -]?time|ontime|0\s*min\s*delay/.test(status);
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "delayed" && isDelayed) ||
      (statusFilter === "on-time" && isOnTime);
    return matchesText && matchesStatus;
  });
  return (
    <section className="mt-5 border-t pt-4" aria-label="Browse trains">
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Train search type">
        {(
          [
            ["name", "Train names"],
            ["between", "Between stations"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            role="tab"
            aria-selected={mode === value}
            variant={mode === value ? "default" : "outline"}
            size="sm"
            disabled={busy}
            onClick={() => void changeMode(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <form
        onSubmit={(event) => void submit(event)}
        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {mode === "name" && (
          <label className="sm:col-span-1 lg:col-span-3">
            <span className="field-label">Train name · All Indian Railways</span>
            <input
              className="search-field w-full"
              required
              maxLength={100}
              aria-label="Train name"
              placeholder="Rajdhani, Vande Bharat, Express…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        {mode === "between" && (
          <>
            <label>
              <span className="field-label">Departing station</span>
              <input
                className="search-field w-full"
                list="railway-stations"
                aria-label="Departing station"
                required
                value={from}
                onChange={(event) => { setFrom(event.target.value); void lookupStations(event.target.value); }}
                placeholder="Type 2+ letters or station code"
              />
            </label>
            <label>
              <span className="field-label">Arriving station</span>
              <input
                className="search-field w-full"
                list="railway-stations"
                aria-label="Arriving station"
                required
                value={to}
                onChange={(event) => { setTo(event.target.value); void lookupStations(event.target.value); }}
                placeholder="Station name or code"
              />
            </label>
            <datalist id="railway-stations">
              {stations.map((station) => (
                <option key={station.code} value={`${station.name} · ${station.code}`} />
              ))}
            </datalist>
          </>
        )}
        <Button disabled={busy || !date} type="submit">
          {busy ? <RefreshCw className="animate-spin" /> : <Search />}Find trains
        </Button>
      </form>
      {mode === "between" && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Departure date at your station: {date} · IST
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {error}
        </p>
      )}
      {searched && !error && (
        <div className="mt-4">
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter trains by running status">
            <Button type="button" size="sm" variant={statusFilter === "all" ? "default" : "outline"} onClick={() => setStatusFilter("all")}>All trains</Button>
            <Button type="button" size="sm" variant={statusFilter === "delayed" ? "default" : "outline"} onClick={() => setStatusFilter("delayed")}>Delayed Trains</Button>
            <Button type="button" size="sm" variant={statusFilter === "on-time" ? "default" : "outline"} onClick={() => setStatusFilter("on-time")}>On-Time Trains</Button>
          </div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold">{filtered.length} trains · Loko</span>
            {trains.length > 30 && (
              <input
                className="search-field"
                aria-label="Filter train results"
                placeholder="Filter by name or number"
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setVisibleCount(30);
                }}
              />
            )}
          </div>
          {filtered.length === 0 && (
            <p role="status" className="py-3 text-sm text-muted-foreground">
              No matching trains found.
            </p>
          )}
          <div className="max-h-96 overflow-y-auto divide-y">
            {filtered.slice(0, visibleCount).map((train) => (
              <Button
                key={train.number}
                variant="ghost"
                className="h-auto w-full justify-between gap-3 whitespace-normal rounded-none py-4 text-left"
                onClick={() => onChoose(train.number, train.startDate || date)}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-bold">
                    {train.number} · {train.name}
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {train.type}
                    {train.from && ` · ${train.from}`}
                    {train.to && ` → ${train.to}`}
                  </span>
                  <span className="mt-1 block text-[10px] text-muted-foreground">
                    {train.departure !== "—" &&
                      `Departs ${train.departure} · Arrives ${train.arrival} · `}
                    {train.status}
                  </span>
                </span>
                <ArrowRight className="shrink-0" />
              </Button>
            ))}
          </div>
          {filtered.length > visibleCount && (
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => setVisibleCount((count) => count + 30)}
            >
              Show more trains
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
