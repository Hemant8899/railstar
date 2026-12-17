import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { getLiveTrain } from "@/lib/railstar.functions";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  ChevronRight,
  Download,
  Clock3,
  Info,
  MapPin,
  Radio,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  TrainFront,
  Ticket,
  Armchair,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Train } from "@/lib/train-data";
import { journeyReference, type JourneyReference } from "@/lib/journey-library";
import { useJourneyLibrary } from "@/components/journey-library";
import { StationTime } from "@/components/station-time";
import { JourneyDetails, StationArrivals } from "@/components/journey-details";
import { OnboardSpeedometer } from "@/components/onboard-speedometer";
import { TrainBrowser } from "@/components/train-browser";
import { StationTracking } from "@/components/station-tracking";
import { TrainSimulation } from "@/components/train-simulation";
import { trainNumberSchema } from "@/lib/train-search";

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "RailTrack — Live train status for Indian Railways" },
      {
        name: "description",
        content:
          "Find your Indian Railways train, explore its station-by-station journey and check arrival and departure times with RailTrack. Live journey updates Powered by RailEngine.",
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
  const requestVersion = useRef(0);
  const isLoadingRef = useRef(false);
  const [query, setQuery] = useState("12951");
  const [selected, setSelected] = useState<Train | undefined>();
  const [date, setDate] = useState("");
  const [tab, setTab] = useState<"status" | "schedule" | "details" | "stations">("status");
  const { saved, recent, remember, toggle, remove, clearRecent, storageError } =
    useJourneyLibrary("browser");
  const [loading, setLoading] = useState(false);
  const fetchLive = useServerFn(getLiveTrain);
  const [dialog, setDialog] = useState<"saved" | "help" | null>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [pnr, setPnr] = useState("");
  const [availabilityTrain, setAvailabilityTrain] = useState("");
  const [availabilityFrom, setAvailabilityFrom] = useState("");
  const [availabilityTo, setAvailabilityTo] = useState("");
  const [availabilityClass, setAvailabilityClass] = useState("SL");
  const [availabilityDate, setAvailabilityDate] = useState("");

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

  async function loadTrain(number: string, journeyDate = date, refresh = false) {
    if (isLoadingRef.current && refresh) return;
    const version = ++requestVersion.current;
    isLoadingRef.current = true;
    setLoading(true);
    if (!refresh) setSelected(undefined);
    setSearched(true);
    setError("");
    setDialog(null);

    try {
      const result = await fetchLive({ data: { number, date: journeyDate, liveOnly: refresh } });
      if (version !== requestVersion.current) return;
      const providerTrain = result.train?.live ? result.train : undefined;
      const nextTrain = providerTrain && refresh && selected
        ? { ...selected, ...providerTrain, stations: selected.stations, from: providerTrain.from || selected.from, to: providerTrain.to || selected.to, duration: providerTrain.duration || selected.duration, scheduledDeparture: providerTrain.scheduledDeparture || selected.scheduledDeparture, scheduledArrival: providerTrain.scheduledArrival || selected.scheduledArrival, travelClasses: providerTrain.travelClasses.length ? providerTrain.travelClasses : selected.travelClasses, runningDays: providerTrain.runningDays.length ? providerTrain.runningDays : selected.runningDays, distance: providerTrain.distance || selected.distance }
        : providerTrain;
      if (nextTrain || !refresh) setSelected(nextTrain);
      if (nextTrain) {
        const reference = journeyReference(nextTrain);
        if (reference) remember(reference);
      }
      if (!refresh) setTab("status");
      if (result.error) setError(`${result.error} (${result.code ?? result.status})`);
    } catch (cause) {
      if (version !== requestVersion.current) return;
      if (!refresh) setSelected(undefined);
      const detail = cause instanceof Error ? cause.message : String(cause);
      console.error("RailTrack live-status request failed:", cause);
      setError(detail ? `Request failed: ${detail.slice(0, 180)}` : "Unable to load train status. Check Runtime Logs.");
    } finally {
      if (version === requestVersion.current) {
        isLoadingRef.current = false;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!selected?.live || selected.live.status !== "running") return;
    const startDate = selected.live.startDate ?? date;
    const refreshAutomatically = () => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine &&
        !isLoadingRef.current
      ) {
        void loadTrain(selected.number, startDate, true);
      }
    };
    // Keep the live position current without requiring the user to press Refresh.
    const timer = window.setInterval(refreshAutomatically, 60000);
    // Catch up immediately when the user returns to the app or connectivity is restored.
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshAutomatically();
    };
    window.addEventListener("online", refreshAutomatically);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", refreshAutomatically);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [selected?.number, selected?.live?.startDate, selected?.live?.status, date]);

  function choose(train: JourneyReference, exactJourney = false) {
    setQuery(train.number);
    const journeyDate = exactJourney ? train.date : date;
    setDate(journeyDate);
    void loadTrain(train.number, journeyDate);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const number = query.trim();
    if (!trainNumberSchema.safeParse(number).success) {
      setError("Enter a five-digit train number.");
      return;
    }
    void loadTrain(number);
  }

  function toggleSaved() {
    if (!selected) return;
    const reference = journeyReference(selected);
    if (reference) toggle(reference);
  }

  const resultDate = selected?.live?.startDate ?? date;
  const selectedDate = resultDate
    ? new Date(`${resultDate}T12:00:00+05:30`).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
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
            <a href="#pnr-tools" className="flex h-full items-center gap-2 text-xs text-muted-foreground hover:text-primary">
              <Ticket size={15} /> PNR & Seat Availability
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

          <div className="flex items-center gap-3">
            <a
              href="https://github.com/Hemant8899/railtracktrain/actions/runs/49873976707"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-[11px] font-bold text-primary-foreground hover:opacity-90"
              aria-label="Download Railstar Android APK"
            >
              <Download size={14} />
              <span className="header-action-label">Download App</span>
            </a>
            <Button
              variant="ghost"
              className="h-auto p-0 text-[10px]"
              aria-label="Help & information"
              onClick={() => setDialog("help")}
            >
              <span className="hidden min-[420px]:inline">Help & information</span>
              <span className="header-action-label">Help & information</span>
              <ArrowUpRight size={12} />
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
                  Train number
                </label>
                <div className="search-field">
                  <TrainFront size={18} className="shrink-0 text-muted-foreground" />
                  <input
                    id="train"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. 12951"
                    list="train-options"
                    autoComplete="off"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "search-error" : undefined}
                    />
                  <datalist id="train-options">
                    {saved.map((train, index) => (
                      <option
                        key={`${train.number}-${train.date ?? index}`}
                        value={train.number}
                      >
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
              <Button type="submit" className="h-12 text-xs" disabled={loading || !date}>
                {loading ? <RefreshCw className="animate-spin" /> : <Search size={17} />}
                {loading ? "Checking…" : "Check status"}
                <ArrowRight size={16} />
              </Button>
            </form>

            <TrainBrowser
              date={date}
              onChoose={(number, journeyDate) => {
                setQuery(number);
                setDate(journeyDate);
                void loadTrain(number, journeyDate);
              }}
            />

            {error && (
              <p id="search-error" className="mt-2 text-xs text-destructive" role="alert">
                {error}
              </p>
            )}
            {storageError && (
              <p role="status" className="mt-3 text-xs text-warning">
                {storageError}
              </p>
            )}
          </div>
        </section>

        <section id="pnr-tools" className="page-width py-7" aria-label="PNR status and seat availability">
          <div className="mb-5">
            <p className="eyebrow text-primary">Passenger tools</p>
            <h2 className="text-2xl font-extrabold">PNR status & seat availability<span className="text-primary">.</span></h2>
            <p className="mt-2 max-w-2xl text-xs text-muted-foreground">Check your reservation status or look for available seats. Live railway data connection is not enabled yet.</p>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="status-panel p-5" aria-labelledby="pnr-heading">
              <div className="mb-4 flex items-center gap-3">
                <span className="brand-icon"><Ticket size={20} /></span>
                <div>
                  <h3 id="pnr-heading" className="text-base font-bold">PNR Status</h3>
                  <p className="text-[11px] text-muted-foreground">Enter your 10-digit PNR number</p>
                </div>
              </div>
              <form onSubmit={(event) => event.preventDefault()} className="space-y-3">
                <label htmlFor="pnr-number" className="field-label">PNR number</label>
                <input id="pnr-number" inputMode="numeric" autoComplete="off" maxLength={10} pattern="[0-9]{10}" required value={pnr} onChange={(event) => setPnr(event.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="e.g. 1234567890" className="w-full rounded-md border bg-background px-3 py-3 text-sm" />
                <Button type="button" disabled className="w-full">
                  PNR status inside RailTrack <Ticket size={15} />
                </Button>
                <p className="text-[10px] text-muted-foreground">IRCTC redirect has been removed. In-app PNR results will be enabled when an authorized PNR data API is connected.</p>
              </form>
            </section>
            <section className="status-panel p-5" aria-labelledby="availability-heading">
              <div className="mb-4 flex items-center gap-3">
                <span className="brand-icon"><Armchair size={20} /></span>
                <div>
                  <h3 id="availability-heading" className="text-base font-bold">Seat Availability</h3>
                  <p className="text-[11px] text-muted-foreground">Search by train, route, date and class</p>
                </div>
              </div>
              <form onSubmit={(event) => event.preventDefault()} className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="availability-train" className="field-label">Train number</label>
                  <input id="availability-train" inputMode="numeric" maxLength={5} value={availabilityTrain} onChange={(event) => setAvailabilityTrain(event.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="e.g. 12951" className="w-full rounded-md border bg-background px-3 py-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="availability-from" className="field-label">From station code</label>
                  <input id="availability-from" value={availabilityFrom} onChange={(event) => setAvailabilityFrom(event.target.value.toUpperCase().slice(0, 5))} placeholder="MMCT" className="w-full rounded-md border bg-background px-3 py-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="availability-to" className="field-label">To station code</label>
                  <input id="availability-to" value={availabilityTo} onChange={(event) => setAvailabilityTo(event.target.value.toUpperCase().slice(0, 5))} placeholder="NDLS" className="w-full rounded-md border bg-background px-3 py-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="availability-date" className="field-label">Journey date</label>
                  <input id="availability-date" type="date" value={availabilityDate} onChange={(event) => setAvailabilityDate(event.target.value)} className="w-full rounded-md border bg-background px-3 py-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="availability-class" className="field-label">Class</label>
                  <select id="availability-class" value={availabilityClass} onChange={(event) => setAvailabilityClass(event.target.value)} className="w-full rounded-md border bg-background px-3 py-3 text-sm">
                    <option value="1A">1A - First AC</option>
                    <option value="2A">2A - AC 2 Tier</option>
                    <option value="3A">3A - AC 3 Tier</option>
                    <option value="3E">3E - AC 3 Economy</option>
                    <option value="SL">SL - Sleeper</option>
                    <option value="CC">CC - Chair Car</option>
                    <option value="2S">2S - Second Sitting</option>
                    <option value="EV">EV - Vistadome</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Button type="button" disabled={!availabilityTrain || availabilityTrain.length !== 5 || !availabilityFrom || !availabilityTo || !availabilityDate} className="w-full" onClick={() => window.open("https://www.irctc.co.in/nget/train-search", "_blank", "noopener,noreferrer")}>
                    Check availability on IRCTC <ArrowUpRight size={15} />
                  </Button>
                </div>
                <p className="sm:col-span-2 text-[10px] text-muted-foreground">This opens the official IRCTC search. Live seat counts inside RailTrack require an authorized availability API.</p>
              </form>
            </section>
          </div>
          <p className="mt-4 rounded-md border border-dashed p-3 text-[11px] text-muted-foreground"><Info size={13} className="mr-1 inline" /> No booking or payment is available in RailTrack. We do not display estimated or fabricated seat counts.</p>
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
                  : "inline-flex items-center gap-1.5 rounded bg-secondary px-2 py-1 text-[10px] text-muted-foreground"
              }
            >
              <Info size={11} />
              {selected?.live
                ? selected.live.freshness === "STALE"
                  ? "Stale last-known data · RailEngine"
                  : selected.live.isLive
                    ? "Live updates · RailEngine"
                    : "Schedule only · RailEngine"
                : "RailEngine · No journey loaded"}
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
                          saved.some(
                            (train) =>
                              train.number === selected.number &&
                              train.date === (selected.live?.startDate ?? date),
                          )
                            ? "Remove saved train"
                            : "Save favourite train"
                        }
                        aria-label={
                          saved.some(
                            (train) =>
                              train.number === selected.number &&
                              train.date === (selected.live?.startDate ?? date),
                          )
                            ? "Remove saved train"
                            : "Save train"
                        }
                        aria-pressed={saved.some(
                            (train) =>
                              train.number === selected.number &&
                              train.date === (selected.live?.startDate ?? date),
                          )}
                        onClick={toggleSaved}
                      >
                        <Bookmark
                          className={
                            saved.some(
                            (train) =>
                              train.number === selected.number &&
                              train.date === (selected.live?.startDate ?? date),
                          )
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
                          {selected.live?.statusText ?? "Status unavailable"}
                        </span>
                        <p className="mt-1 text-[10px] font-medium text-muted-foreground">
                          {selected.live
                            ? selected.live.updatedAt
                              ? `Updated ${new Date(selected.live.updatedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST · ${selected.live.freshness === "STALE" ? "stale observation" : selected.live.isLive ? "RailEngine tracking" : "Timetable only"}`
                              : "RailEngine · Update time unavailable"
                            : "Update unavailable"}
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

                  {selected.live && (!selected.live.isLive || selected.live.freshness === "STALE") && (
                    <p className="bg-warning-soft px-6 py-3 text-[11px] text-warning">
                      {selected.live.freshness === "STALE"
                        ? "The latest RailEngine observation is stale. Treat the last reported position and times as old data until a fresh update arrives."
                        : "Live tracking is unavailable for this run. Times below are timetable information, not confirmed train movements."}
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

                  <StationTracking key={`${selected.number}:${resultDate}`} train={selected} />
                  <div className="px-6 pt-5"><TrainSimulation key={selected.number} train={selected} /></div>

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
                    <Button
                      role="tab"
                      aria-selected={tab === "details"}
                      variant="ghost"
                      className="tab gap-2 text-xs"
                      data-active={tab === "details"}
                      onClick={() => setTab("details")}
                    >
                      <Info size={14} />
                      Journey details
                    </Button>
                    <Button
                      role="tab"
                      aria-selected={tab === "stations"}
                      variant="ghost"
                      className="tab gap-2 text-xs"
                      data-active={tab === "stations"}
                      onClick={() => setTab("stations")}
                    >
                      <MapPin size={14} />
                      Station times
                    </Button>
                  </div>

                  <div className={tab === "status" ? "" : "hidden"}>
                    <OnboardSpeedometer trainNumber={selected.number} />
                  </div>

                  <div
                    role="tabpanel"
                    aria-label={
                      tab === "details"
                        ? "Journey details"
                        : tab === "stations"
                          ? "Station times"
                          : tab === "status"
                            ? "Running status"
                            : "Train schedule"
                    }
                  >
                    {tab === "details" ? (
                      <JourneyDetails train={selected} />
                    ) : tab === "stations" ? (
                      <StationArrivals
                        key={`${selected.number}:${resultDate}`}
                        train={selected}
                      />
                    ) : tab === "schedule" ? (
                      <div className="p-6">
                        <div className="timeline-header mb-4 flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold">Station schedule</h3>
                          <span className="text-[11px] text-muted-foreground">
                            {(selected.stations?.length ?? 0)} stops
                          </span>
                        </div>
                        <ol className="divide-y">
                          {(selected.stations ?? []).map((station, index) => (
                            <li
                              key={`${station.code ?? "stn"}-${station.day ?? index}-${index}`}
                              className="flex items-center justify-between gap-3 py-2.5 text-xs"
                            >
                              <div>
                                <div className="font-semibold">{station.name}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  {station.code}
                                  {station.day != null ? ` · Day ${station.day}` : ""}
                                </div>
                              </div>
                              <StationTime station={station} />
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                  </div>
                </section>
              ) : (
                searched &&
                !loading && (
                  <p className="rounded border p-6 text-xs text-muted-foreground">
                    No active journey found for the selected train and date.
                  </p>
                )
              )}
            </div>
          </div>
        </div>
      </main>

      <Dialog open={dialog === "saved"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Saved & recent journeys</DialogTitle>
            <DialogDescription>
              Saved journeys stay in this browser. Recent journeys are kept for quick access.
            </DialogDescription>
          </DialogHeader>
          <section aria-labelledby="saved-heading">
            <h3 id="saved-heading" className="mb-2 text-sm font-semibold">Saved journeys</h3>
            {saved.length === 0 ? (
              <p className="text-xs text-muted-foreground">No saved journeys yet.</p>
            ) : (
              <ul className="divide-y">
                {saved.map((train, index) => (
                  <li
                    key={`${train.number}-${train.date ?? index}`}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <button
                      type="button"
                      className="min-w-0 text-left hover:text-primary"
                      onClick={() => choose(train, true)}
                    >
                      <span className="block font-semibold">{train.number} · {train.name}</span>
                      <span className="block text-[11px] text-muted-foreground">{train.date || "Date unavailable"}</span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${train.name} on ${train.date || "unknown date"}`}
                      onClick={() => remove(train)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="recent-heading" className="mt-5">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 id="recent-heading" className="text-sm font-semibold">Recent journeys</h3>
              {recent.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={clearRecent}>
                  Clear recent
                </Button>
              )}
            </div>
            {recent.length === 0 ? (
              <p className="text-xs text-muted-foreground">Journeys you check will appear here.</p>
            ) : (
              <ul className="divide-y">
                {recent.map((train, index) => (
                  <li key={`${train.number}-${train.date ?? index}`} className="py-2.5 text-xs">
                    <button
                      type="button"
                      className="text-left hover:text-primary"
                      onClick={() => choose(train, true)}
                    >
                      <span className="block font-semibold">{train.number} · {train.name}</span>
                      <span className="block text-[11px] text-muted-foreground">{train.date || "Date unavailable"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "help"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Help & information</DialogTitle>
            <DialogDescription>
              Live updates and timetable data for Indian Railways trains via RailEngine.
            </DialogDescription>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Enter a five-digit train number and journey start date to check live status,
            station timings, and schedule details. Running trains refresh automatically every
            minute while the tab is visible.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
 }

