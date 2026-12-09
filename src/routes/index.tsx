import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { getLiveTrain } from "@/lib/railradar.functions";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { TrainSignIn, useTrainAuth } from "@/components/train-auth";
import { supabase } from "@/integrations/supabase/client";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Flag,
  Info,
  MapPin,
  Radio,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  TrainFront,
  RefreshCw,
  LogIn,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { delayedTime, findTrain, trains, type Train, type Station } from "@/lib/train-data";

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "RailTrack — Live train status for Indian Railways" },
      {
        name: "description",
        content:
          "Find your Indian Railways train, explore its station-by-station journey and check arrival and departure times with RailTrack. Live journey updates powered by RailRadar.",
      },
      { property: "og:title", content: "RailTrack — Live train status for Indian Railways" },
      {
        property: "og:description",
        content:
          "Your train journey, at a glance. Search Indian Railways trains and view station timelines with RailTrack.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { user, ready } = useTrainAuth();
  const [signInOpen, setSignInOpen] = useState(false);
  const changeSignInOpen = useCallback((open: boolean) => setSignInOpen(open), []);
  const requestVersion = useRef(0);
  const [query, setQuery] = useState("12951");
  const [selected, setSelected] = useState<Train | undefined>(trains[0]);
  const [date, setDate] = useState("");
  const [tab, setTab] = useState<"status" | "schedule">("status");
  const [saved, setSaved] = useState<Train[]>([]);
  const [loading, setLoading] = useState(false);
  const fetchLive = useServerFn(getLiveTrain);
  const [dialog, setDialog] = useState<"saved" | "help" | null>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    requestVersion.current += 1;
    setLoading(false);
    if (!user) {
      setSelected(trains[0]);
      setSaved([]);
      setSearched(false);
    }
  }, [user?.id]);
  async function signOut() {
    requestVersion.current += 1;
    setLoading(false);
    setSelected(trains[0]);
    setSaved([]);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError("Unable to sign out. Please try again.");
  }
  useEffect(() => {
    setDate(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date()),
    );
  }, []);
  async function loadTrain(number: string) {
    if (loading) return;
    if (!ready || !user) {
      setDialog(null);
      setSignInOpen(true);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    setDialog(null);
    try {
      const result = await fetchLive({ data: { number, date } });
      if (version !== requestVersion.current) return;
      setSelected(result.train ?? undefined);
      setSearched(true);
      setTab("status");
      if (result.error) setError(`${result.error} (${result.code ?? result.status})`);
    } catch {
      if (version !== requestVersion.current) return;
      setSelected(undefined);
      setError("Unable to load train status. Please try again.");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }
  function choose(train: Train) {
    setQuery(train.number);
    void loadTrain(train.number);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const number = findTrain(query)?.number ?? query.trim();
    if (!/^\d{5}$/.test(number)) {
      setError("Enter a five-digit train number, or choose a train from the suggestions.");
      return;
    }
    void loadTrain(number);
  }
  function toggleSaved() {
    if (!selected) return;
    setSaved((previous) =>
      previous.some((train) => train.number === selected.number)
        ? previous.filter((train) => train.number !== selected.number)
        : [...previous, selected],
    );
  }
  const current = selected?.stations[selected.current];
  const destination = selected?.stations.at(-1);
  const resultDate = selected?.live?.startDate ?? date;
  const selectedDate = resultDate
    ? new Date(`${resultDate}T12:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Selected journey";
  return (
    <>
      <header className="site-header">
        <div className="page-width flex h-full items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2.5" aria-label="RailTrack home">
            <span className="brand-icon">
              <TrainFront size={23} strokeWidth={1.8} />
            </span>
            <span className="text-[23px] font-extrabold">
              Rail<span className="text-primary">Track</span>
              <span className="text-primary">.</span>
            </span>
          </a>
          <nav
            className="desktop-nav flex h-full items-center gap-9 text-xs"
            aria-label="Main navigation"
          >
            <a
              href="#train-search"
              className="flex h-full items-center gap-2 border-b-2 border-primary font-bold text-primary"
            >
              <Radio size={15} />
              Running status
            </a>
            <Button
              variant="ghost"
              className="text-xs text-muted-foreground"
              onClick={() => setDialog("saved")}
            >
              <Bookmark />
              Saved trains{saved.length > 0 && ` (${saved.length})`}
            </Button>
          </nav>
          <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" disabled={!ready || loading} onClick={() => user ? void signOut() : setSignInOpen(true)}>
            {user ? <LogOut /> : <LogIn />}
            {user ? "Sign out" : "Sign in"}
          </Button>
          <Button
            variant="ghost"
            className="text-xs text-muted-foreground"
            onClick={() => setDialog("help")}
          >
            <CircleHelp />
            <span className="hidden sm:inline">Help & info</span>
          </Button>
          </div>
        </div>
      </header>
      <main>
        <section className="hero">
          <img
            src="/images/rail-journey.jpg"
            alt="An Indian passenger train travelling through green countryside"
            className="hero-image"
          />
          <div className="page-width hero-content">
            <div className="eyebrow flex items-center gap-2 text-primary">
              <span className="status-dot" />A little clarity. Every journey.
            </div>
            <h1>
              Live train status<span className="text-primary">.</span>
            </h1>
            <p>
              Your train. Its journey. All in one place.
              <br />
              Stay a step ahead, from departure to arrival.
            </p>
            <div className="mt-5 flex items-center gap-2 text-[10px] font-semibold">
              <ShieldCheck size={14} className="text-primary" />
              Made for Indian Railways journeys
            </div>
          </div>
        </section>
        <section className="search-section" id="train-search" aria-label="Find your train">
          <div className="page-width">
            <form onSubmit={submit} className="search-form">
              <div className="train-input">
                <label htmlFor="train" className="field-label">
                  Train number or name
                </label>
                <div className="search-field">
                  <TrainFront size={18} className="shrink-0 text-muted-foreground" />
                  <input
                    id="train"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. 12951 or Mumbai Rajdhani"
                    list="train-options"
                    autoComplete="off"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "search-error" : undefined}
                  />
                  <datalist id="train-options">
                    {trains.map((train) => (
                      <option key={train.number} value={train.number}>
                        {train.name}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>
              <div>
                <label htmlFor="journey-date" className="field-label">
                  Journey start date
                </label>
                <div className="search-field">
                  <CalendarDays size={17} className="shrink-0 text-muted-foreground" />
                  <input
                    type="date"
                    id="journey-date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" className="h-12 text-xs" disabled={loading || !ready}>
                {loading ? <RefreshCw className="animate-spin" /> : <Search size={17} />}
                {loading ? "Checking…" : user ? "Check status" : "Sign in to check status"}
                <ArrowRight size={16} />
              </Button>
            </form>
            {error && (
              <p id="search-error" className="mt-2 text-xs text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground">
              <span>Popular searches:</span>
              {trains.slice(0, 3).map((train, i) => (
                <span key={train.number} className="flex items-center gap-2">
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-[10px] text-muted-foreground"
                    onClick={() => choose(train)}
                  >
                    {train.number} {train.category}
                  </Button>
                  {i < 2 && <span>·</span>}
                </span>
              ))}
            </div>
          </div>
        </section>
        <div className="page-width py-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <span>Running status</span>
              <ChevronRight size={12} />
              <span className="font-semibold text-foreground">
                {selected ? `${selected.number} · ${selected.name}` : "Search results"}
              </span>
            </div>
            <span
              className={
                selected?.live
                  ? "inline-flex items-center gap-1.5 rounded bg-accent px-2 py-1 text-[10px] text-primary"
                  : "sample-pill"
              }
            >
              <Info size={11} />
              {selected?.live
                ? selected.live.isLive
                  ? "Live updates · RailRadar"
                  : "Schedule only · RailRadar"
                : "Sample preview · Search for live status"}
            </span>
          </div>
          <div className="content-grid">
            <div>
              {selected ? (
                <section
                  className="status-panel fade-in"
                  key={selected.number}
                  aria-label="Train journey"
                >
                  <div className="p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="mb-2 flex items-center gap-2">
                          <span className="rounded bg-secondary px-2 py-1 font-mono text-[11px] font-semibold">
                            {selected.number}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {selected.category}
                          </span>
                        </div>
                        <h2 className="text-lg font-extrabold sm:text-xl">{selected.name}</h2>
                      </div>
                      <Button
                        variant="outline"
                        size="icon"
                        title={
                          saved.some((train) => train.number === selected.number)
                            ? "Remove saved train"
                            : "Save train for this session"
                        }
                        aria-label={
                          saved.some((train) => train.number === selected.number)
                            ? "Remove saved train"
                            : "Save train"
                        }
                        aria-pressed={saved.some((train) => train.number === selected.number)}
                        onClick={toggleSaved}
                      >
                        <Bookmark
                          className={
                            saved.some((train) => train.number === selected.number)
                              ? "fill-primary text-primary"
                              : "text-muted-foreground"
                          }
                        />
                      </Button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">{selected.from}</span>
                      <ArrowRight size={13} />
                      <span className="font-medium text-foreground">{selected.to}</span>
                      <span className="mx-1">·</span>
                      <CalendarDays size={12} />
                      <span>{selectedDate}</span>
                    </div>
                  </div>
                  <div className="status-strip">
                    <div className="flex items-start gap-2.5">
                      <span className="status-dot mt-1" />
                      <div>
                        <span className="font-bold">
                          {selected.live?.statusText ??
                            (current ? `Departed ${current.name}` : "Journey in progress")}
                        </span>
                        <p className="mt-1 text-[10px] font-medium text-muted-foreground">
                          {selected.live
                            ? selected.live.updatedAt
                              ? `Updated ${new Date(selected.live.updatedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST · ${selected.live.isLive ? "RailRadar tracking" : "Timetable only"}`
                              : "RailRadar · Update time unavailable"
                            : "Illustrative position · Not a live update"}
                        </p>
                      </div>
                    </div>
                    <span
                      className={
                        selected.delay
                          ? "rounded bg-warning-soft px-2 py-1 text-[10px] font-semibold text-warning"
                          : "text-[10px] font-semibold"
                      }
                    >
                      {selected.delay > 0
                        ? `${selected.delay} min late`
                        : selected.live && !selected.live.isLive
                          ? "Scheduled"
                          : "On time"}
                    </span>
                  </div>
                  {selected.live && !selected.live.isLive && (
                    <p className="bg-warning-soft px-6 py-3 text-[11px] text-warning">
                      Live tracking is unavailable for this run. Times below are timetable
                      information, not confirmed train movements.
                    </p>
                  )}
                  {selected.live?.exceptions.map((exception, index) => (
                    <p
                      role="alert"
                      key={index}
                      className="bg-warning-soft px-6 py-3 text-xs text-warning"
                    >
                      {exception}
                    </p>
                  ))}
                  <div className="panel-tabs" role="tablist" aria-label="Journey view">
                    <Button
                      role="tab"
                      aria-selected={tab === "status"}
                      variant="ghost"
                      className="tab gap-2 text-xs"
                      data-active={tab === "status"}
                      onClick={() => setTab("status")}
                    >
                      <RouteIcon size={14} />
                      Running status
                    </Button>
                    <Button
                      role="tab"
                      aria-selected={tab === "schedule"}
                      variant="ghost"
                      className="tab gap-2 text-xs"
                      data-active={tab === "schedule"}
                      onClick={() => setTab("schedule")}
                    >
                      <Clock3 size={14} />
                      Train schedule
                    </Button>
                  </div>
                  <div
                    role="tabpanel"
                    aria-label={tab === "status" ? "Running status" : "Train schedule"}
                  >
                    <div className="timeline-heading">
                      <span>Station / distance</span>
                      <span>Arrival</span>
                      <span>Departure</span>
                    </div>
                    <div>
                      {selected.stations.map((station, index) => {
                        const passed = tab === "status" && index < selected.current;
                        const isCurrent =
                          tab === "status" &&
                          index === selected.current &&
                          (!selected.live || selected.live.status === "running");
                        const delay =
                          tab === "status" && index >= selected.current ? selected.delay : 0;
                        return (
                          <div
                            key={station.code}
                            className={`station-row ${passed ? "passed" : ""} ${isCurrent ? "current" : ""}`}
                          >
                            <div className="station-marker">
                              {passed ? (
                                <Check size={10} />
                              ) : isCurrent ? (
                                <TrainFront size={13} />
                              ) : null}
                            </div>
                            <div>
                              <div className="station-name">
                                {station.name}{" "}
                                <span className="ml-1 text-[9px] font-normal text-muted-foreground">
                                  {station.code}
                                </span>
                              </div>
                              <div className="station-meta">
                                {station.distance} km <span className="mx-1.5">·</span>
                                {tab === "status"
                                  ? `Platform ${station.platform}${selected.live ? "" : " (sample)"}`
                                  : index === 0
                                    ? "Origin"
                                    : index === selected.stations.length - 1
                                      ? "Destination"
                                      : "Scheduled stop"}
                              </div>
                              {isCurrent && (
                                <span className="mt-1.5 inline-block text-[9px] font-bold text-primary">
                                  LAST REPORTED STATION
                                </span>
                              )}
                            </div>
                            <StationTime
                              station={station}
                              kind="arrival"
                              scheduleOnly={tab === "schedule"}
                              live={Boolean(selected.live)}
                              delay={delay}
                            />
                            <StationTime
                              station={station}
                              kind="departure"
                              scheduleOnly={tab === "schedule"}
                              live={Boolean(selected.live)}
                              delay={delay}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-start gap-2 border-t bg-muted px-6 py-3.5 text-[10px] leading-relaxed text-muted-foreground">
                    <Info size={13} className="mt-0.5 shrink-0" />
                    <p>
                      {selected.live
                        ? "Times are in IST (24-hour format). Estimated times are predictions, not confirmed arrivals. Check station announcements for platform changes."
                        : "This is a sample preview, not a live journey. Search above for RailRadar status."}
                    </p>
                  </div>
                </section>
              ) : (
                <section className="status-panel p-10 text-center" role="status">
                  <Search className="mx-auto mb-4 text-muted-foreground" size={28} />
                  <h2 className="text-lg font-bold">
                    {loading ? "Checking train status…" : "Journey unavailable"}
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {loading
                      ? "Retrieving the latest journey from RailRadar."
                      : "Check the train number and journey start date, then try again."}
                  </p>
                  <Button
                    variant="outline"
                    disabled={loading}
                    className="mt-5"
                    onClick={() => {
                      const train = trains[0];
                      if (train) choose(train);
                    }}
                  >
                    Check Mumbai Rajdhani
                  </Button>
                </section>
              )}
              <div className="mt-4 flex items-center justify-between gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={13} />
                  {selected?.live
                    ? "Powered by RailRadar"
                    : searched
                      ? "RailRadar train enquiry"
                      : "Sample journey preview"}
                </span>
                <span className="flex items-center gap-2">
                  All times in IST
                  {selected?.live && (
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Refresh train status"
                      aria-label="Refresh train status"
                      disabled={loading}
                      onClick={() => void loadTrain(selected.number)}
                    >
                      <RefreshCw className={loading ? "animate-spin" : ""} />
                    </Button>
                  )}
                </span>
              </div>
            </div>
            <aside className="pt-1" aria-label="Journey details and popular trains">
              {selected && (
                <section className="side-section">
                  <h3 className="mb-5 flex items-center gap-2 text-xs font-bold">
                    <RouteIcon size={15} className="text-primary" />
                    Journey at a glance
                  </h3>
                  <div className="flex justify-between gap-3">
                    <div>
                      <span className="text-[10px] text-muted-foreground">From</span>
                      <p className="mt-1 font-bold">{selected.stations[0]?.code}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">{selected.from}</p>
                    </div>
                    <ArrowRight size={18} className="mt-6 text-muted-foreground" />
                    <div className="text-right">
                      <span className="text-[10px] text-muted-foreground">To</span>
                      <p className="mt-1 font-bold">{destination?.code}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">{selected.to}</p>
                    </div>
                  </div>
                  <div className="progress-track">
                    {selected.stations.map((station, index) => (
                      <span key={station.code} className="contents">
                        {index > 0 && (
                          <span
                            className={`progress-segment ${index <= selected.current ? "complete" : ""}`}
                          />
                        )}
                        <span
                          className={`progress-stop ${index <= selected.current ? "complete" : ""}`}
                        />
                      </span>
                    ))}
                  </div>
                  <div className="flex justify-between text-[9px] text-muted-foreground">
                    <span>
                      {selected.live?.distanceCovered ?? current?.distance ?? 0} km covered
                      {!selected.live && " (sample)"}
                    </span>
                    <span>{selected.distance} km total</span>
                  </div>
                  <div className="mt-6 grid grid-cols-2 gap-y-5">
                    <SummaryItem
                      icon={<Clock3 size={14} />}
                      label="Journey time"
                      value={selected.duration}
                    />
                    <SummaryItem
                      icon={<MapPin size={14} />}
                      label="Total stops"
                      value={`${selected.stations.length} stations`}
                    />
                    <SummaryItem
                      icon={<Flag size={14} />}
                      label="Scheduled arrival"
                      value={destination?.arrival ?? "—"}
                    />
                    <SummaryItem
                      icon={<CalendarDays size={14} />}
                      label="Journey date"
                      value={selectedDate}
                    />
                  </div>
                </section>
              )}
              <section className="side-section">
                <div className="mb-1 flex items-center justify-between">
                  <h3 className="text-xs font-bold">Popular trains</h3>
                  <span className="text-[9px] text-muted-foreground">Quick searches</span>
                </div>
                {trains
                  .filter((train) => train.number !== selected?.number)
                  .map((train) => (
                    <Button
                      variant="ghost"
                      key={train.number}
                      className="train-choice h-auto rounded-none px-0 hover:bg-transparent"
                      onClick={() => choose(train)}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="grid size-8 shrink-0 place-items-center rounded bg-secondary text-muted-foreground">
                          <TrainFront size={16} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold">
                            {train.number}{" "}
                            <span className="ml-1 font-normal text-muted-foreground">
                              {train.category}
                            </span>
                          </span>
                          <span className="mt-1 block whitespace-normal text-[11px] font-semibold">
                            {train.name}
                          </span>
                        </span>
                      </span>
                      <ArrowUpRight size={13} className="shrink-0 text-muted-foreground" />
                    </Button>
                  ))}
              </section>
              <section>
                <span className="mb-3 grid size-9 place-items-center rounded bg-accent text-primary">
                  <Info size={18} />
                </span>
                <h3 className="text-xs font-bold">A note before you travel</h3>
                <p className="mt-2 text-[11px] leading-[1.8] text-muted-foreground">
                  Running times and platforms can change. Always check station announcements for the
                  latest information.
                </p>
                <Button
                  variant="link"
                  className="mt-2 h-auto p-0 text-[10px]"
                  onClick={() => setDialog("help")}
                >
                  About these updates
                  <ArrowRight size={12} />
                </Button>
              </section>
            </aside>
          </div>
        </div>
      </main>
      <footer className="mt-7 border-t bg-card">
        <div className="page-width flex flex-wrap items-center justify-between gap-4 py-6 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-2">
            <TrainFront size={15} className="text-primary" />
            <span className="font-bold text-foreground">RailTrack.</span>
            <span className="ml-2">A clearer journey.</span>
          </span>
          <span>Independent service · Not affiliated with Indian Railways</span>
          <Button
            variant="ghost"
            className="h-auto p-0 text-[10px]"
            onClick={() => setDialog("help")}
          >
            Help & information
            <ArrowUpRight size={12} />
          </Button>
        </div>
      </footer>
      <TrainSignIn open={signInOpen} onOpenChange={changeSignInOpen} />
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === "saved" ? "Saved trains" : "About RailTrack"}</DialogTitle>
            <DialogDescription>
              {dialog === "saved"
                ? "Your saved trains for this browsing session."
                : "Indian Railways journey information, in one place."}
            </DialogDescription>
          </DialogHeader>
          {dialog === "saved" ? (
            <div className="dialog-list">
              {saved.length ? (
                saved.map((train) => (
                  <Button
                    key={train.number}
                    variant="outline"
                    className="h-auto justify-between whitespace-normal py-4 text-left"
                    onClick={() => choose(train)}
                  >
                    <span>
                      {train.number} · {train.name}
                    </span>
                    <ArrowRight />
                  </Button>
                ))
              ) : (
                <p className="py-5 text-sm text-muted-foreground">No saved trains yet.</p>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">Train updates are powered by RailRadar.</strong>{" "}
                Search a train number and its departure date for the latest available status.
                RailRadar may return timetable-only information when live tracking is unavailable;
                estimated arrivals are clearly marked. The initial journey is a labelled sample
                preview.
              </p>
              <p>
                All times are shown in Indian Standard Time. Consult official railway information
                and station announcements before travelling.
              </p>
              <a
                href="https://enquiry.indianrail.gov.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-semibold text-primary"
              >
                Official Indian Railways enquiry
                <ArrowUpRight size={14} />
              </a>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function SummaryItem({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
        {icon}
        {label}
      </div>
      <p className="mt-1.5 text-[11px] font-bold">{value}</p>
    </div>
  );
}

function StationTime({
  station,
  kind,
  scheduleOnly,
  live,
  delay,
}: {
  station: Station;
  kind: "arrival" | "departure";
  scheduleOnly: boolean;
  live: boolean;
  delay: number;
}) {
  const scheduled = kind === "arrival" ? station.arrival : station.departure;
  const actual = kind === "arrival" ? station.actualArrival : station.actualDeparture;
  const day = kind === "arrival" ? station.arrivalDay : station.departureDay;
  const hasActual = !scheduleOnly && live && actual && actual !== "—";
  const shown = hasActual
    ? actual
    : !live && !scheduleOnly
      ? delayedTime(scheduled, delay)
      : scheduled;
  const label =
    scheduled === "—"
      ? kind === "arrival"
        ? "Origin"
        : "Destination"
      : hasActual
        ? station.provenance === "observed"
          ? "Actual"
          : "Estimated"
        : "Scheduled";
  return (
    <div className="station-time">
      {shown}
      {day && day > 1 && <sup className="ml-0.5 text-[8px] text-muted-foreground">+{day - 1}d</sup>}
      <small>{label}</small>
      {hasActual && actual !== scheduled && <small className="line-through">{scheduled}</small>}
    </div>
  );
}
