import { createFileRoute } from "@tanstack/react-router";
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
import { trainNumberSchema } from "@/lib/train-search";
import { fetchNtesTrain } from "@/lib/ntes-client";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    links: [
      { rel: "icon", href: "/railstar-icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/railstar-icon.svg" },
    ],
    meta: [
      { title: "Railstar — Indian Railway Network & Train Information" },
      {
        name: "description",
        content:
          "Explore the Indian railway network, search trains, and view station-by-station journey information with Railstar. Live updates are shown only when verified provider data is available.",
      },
      { property: "og:title", content: "Railstar — Indian Railway Network & Train Information" },
      {
        property: "og:description",
        content:
          "Your train journey, at a glance. Search Indian Railways trains and view station timelines with Railstar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});


function formatIndianDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

function parseIndianDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return `${year}-${match[2]}-${match[1]}`;
}

function markLiveObservationUnavailable(train: Train): Train {
  if (!train.live) return train;
  return {
    ...train,
    current: -1,
    live: {
      ...train.live,
      isLive: false,
      freshness: "STALE",
      statusText: "Live status unavailable",
      currentStation: "",
      nextStation: "",
      nextStationCode: "",
      latitude: Number.NaN,
      longitude: Number.NaN,
    },
  };
}

function Index() {
  const requestVersion = useRef(0);
  const isLoadingRef = useRef(false);
  const [query, setQuery] = useState("12951");
  const [selected, setSelected] = useState<Train | undefined>();
  const [date, setDate] = useState("");
  const [dateInput, setDateInput] = useState("");
  const [tab, setTab] = useState<"status" | "schedule" | "details" | "stations">("status");
  const { saved, recent, remember, toggle, remove, clearRecent, storageError } =
    useJourneyLibrary("browser");
  const [loading, setLoading] = useState(false);
  const [dialog, setDialog] = useState<"saved" | "help" | null>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [pnr, setPnr] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installHint, setInstallHint] = useState("");

  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    setDate(today);
    setDateInput(formatIndianDate(today));
  }, []);

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setInstallHint("Railstar has been installed on this device.");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  async function handleInstall() {
    if (!installPrompt) {
      setInstallHint("To install, open your browser menu and choose Install app or Add to Home screen.");
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      setInstallHint(choice.outcome === "accepted" ? "Railstar installation was accepted." : "Installation was cancelled.");
    } catch {
      setInstallHint("Open your browser menu and choose Install app or Add to Home screen.");
    }
  }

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
      const result = await fetchNtesTrain(number, journeyDate);
      if (version !== requestVersion.current) return;
      const providerTrain = result.train?.live ? result.train : undefined;
      const nextTrain = providerTrain && refresh && selected
        ? { ...selected, ...providerTrain, stations: providerTrain.stations.length ? providerTrain.stations : selected.stations, from: providerTrain.from || selected.from, to: providerTrain.to || selected.to, duration: providerTrain.duration || selected.duration, scheduledDeparture: providerTrain.scheduledDeparture || selected.scheduledDeparture, scheduledArrival: providerTrain.scheduledArrival || selected.scheduledArrival, travelClasses: providerTrain.travelClasses.length ? providerTrain.travelClasses : selected.travelClasses, runningDays: providerTrain.runningDays.length ? providerTrain.runningDays : selected.runningDays, distance: providerTrain.distance || selected.distance }
        : providerTrain;
      if (refresh && result.error && selected?.live) {
        // Any provider/API error invalidates the previous live claim, even if
        // the response also contains a cached train object.
        setSelected(markLiveObservationUnavailable(selected));
      } else if (nextTrain || !refresh) {
        setSelected(nextTrain);
      } else if (refresh && selected?.live) {
        // A response without a train observation cannot keep an old LIVE label.
        setSelected(markLiveObservationUnavailable(selected));
      }
      if (nextTrain) {
        const reference = journeyReference(nextTrain);
        if (reference) remember(reference);
      }
      if (!refresh) setTab("status");
      if (result.error) setError(`${result.error} (${result.code ?? result.status})`);
    } catch (cause) {
      if (version !== requestVersion.current) return;
      if (!refresh) {
        setSelected(undefined);
      } else if (selected?.live) {
        // A failed refresh must not leave the previous live position visible.
        setSelected(markLiveObservationUnavailable(selected));
      }
      const detail = cause instanceof Error ? cause.message : String(cause);
      console.error("Railstar live-status request failed:", cause);
      setError(detail ? `Request failed: ${detail.slice(0, 180)}` : "Unable to load train status. Check Runtime Logs.");
    } finally {
      if (version === requestVersion.current) {
        isLoadingRef.current = false;
        setLoading(false);
      }
    }
  }


  function choose(train: JourneyReference, exactJourney = false) {
    setQuery(train.number);
    const journeyDate = exactJourney ? train.date : date;
    setDate(journeyDate);
    setDateInput(formatIndianDate(journeyDate));
    void loadTrain(train.number, journeyDate);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const number = query.trim();
    if (!trainNumberSchema.safeParse(number).success) {
      setError("Enter a five-digit train number.");
      return;
    }
    const journeyDate = parseIndianDate(dateInput);
    if (!journeyDate) {
      setError("Enter a valid date in DD/MM/YYYY format.");
      return;
    }
    setDate(journeyDate);
    void loadTrain(number, journeyDate);
  }

  function toggleSaved() {
    if (!selected) return;
    const reference = journeyReference(selected);
    if (reference) toggle(reference);
  }

  const resultDate = selected?.live?.startDate ?? date;
  const selectedDate = resultDate
    ? Number.isFinite(new Date(`${resultDate}T12:00:00+05:30`).getTime())
      ? new Date(`${resultDate}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })
      : "Selected journey"
    : "Selected journey";

  return (
    <>
      <header className="site-header">
        <div className="page-width flex h-full items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2.5" aria-label="Railstar home">
            <img src="/railstar-icon.svg" alt="" className="h-11 w-11 rounded-xl object-cover" />
            <span className="text-[23px] font-extrabold tracking-tight">
              Rail<span className="text-primary">star</span>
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
              Train status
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
            <Button
              variant="ghost"
              className="text-xs text-muted-foreground"
              onClick={() => void handleInstall()}
            >
              <Download />
              Get app
            </Button>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-[11px] font-bold text-primary-foreground hover:opacity-90"
              aria-label="Install Railstar on this device"
            >
              <Download size={14} />
              <span className="header-action-label">Install App</span>
            </button>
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
      {installHint && (
        <p role="status" className="page-width px-4 py-2 text-[11px] text-muted-foreground">
          {installHint}
        </p>
      )}

      <main>
        <section className="hero railstar-hero" aria-label="Railstar Indian railway network">
          <div className="page-width railstar-hero-grid">
            <div className="railstar-hero-copy">
              <div className="eyebrow flex items-center gap-2">
                <span className="status-dot" />INDEPENDENT RAILWAY INFORMATION
              </div>
              <h1>Every railway journey, <span>connected.</span></h1>
              <p>Explore India’s railway network, find trains and follow the station-by-station journey — all in one place.</p>
              <div className="railstar-hero-trust">
                <ShieldCheck size={16} />
                <span>Free passenger information · No ticket booking or payments</span>
              </div>
              <a href="#train-search" className="railstar-hero-cta">Find your train <ArrowRight size={16} /></a>
            </div>
            <div className="railstar-map-card" aria-label="Illustrative Indian railway network map">
              <div className="railstar-map-heading">
                <div><span className="railstar-map-kicker">RAILSTAR NETWORK</span><strong>Indian Railways</strong></div>
                <span className="railstar-map-tag"><MapPin size={12} /> Network overview</span>
              </div>
              <svg className="railstar-india-map" viewBox="0 0 520 410" role="img" aria-label="Illustrative map of India with connected railway corridors">
                <defs>
                  <linearGradient id="india-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#dff3ff"/><stop offset="1" stopColor="#a8d7ef"/></linearGradient>
                  <pattern id="map-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#7fb6d4" opacity=".32"/></pattern>
                </defs>
                <path d="M125 48 L166 36 194 51 229 42 260 58 292 50 317 72 345 74 362 99 390 110 405 135 430 143 420 164 441 181 424 198 402 207 391 230 374 247 359 273 345 299 327 326 311 354 291 381 278 360 264 334 247 312 229 287 211 267 194 247 180 225 165 202 146 182 133 161 116 144 97 126 85 104 99 82 109 63 Z" fill="url(#india-fill)" stroke="#75afd0" strokeWidth="2.5" strokeLinejoin="round"/>
                <path d="M125 48 L166 36 194 51 229 42 260 58 292 50 317 72 345 74 362 99 390 110 405 135 430 143 420 164 441 181 424 198 402 207 391 230 374 247 359 273 345 299 327 326 311 354 291 381 278 360 264 334 247 312 229 287 211 267 194 247 180 225 165 202 146 182 133 161 116 144 97 126 85 104 99 82 109 63 Z" fill="url(#map-dots)" opacity=".9"/>
                <g fill="none" stroke="#1676a8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".9">
                  <path d="M132 112 Q180 132 226 158 T330 191 T389 152"/>
                  <path d="M226 158 Q235 211 251 253 T291 345"/>
                  <path d="M132 112 Q154 176 193 224 T251 253"/>
                  <path d="M226 158 Q284 133 330 191 T359 273"/>
                  <path d="M193 224 Q240 203 288 220 T359 273"/>
                  <path d="M251 253 Q300 248 345 299"/>
                </g>
                <g fill="#fff" stroke="#0876ad" strokeWidth="3">
                  <circle cx="132" cy="112" r="7"/><circle cx="226" cy="158" r="8"/><circle cx="330" cy="191" r="7"/><circle cx="389" cy="152" r="7"/><circle cx="193" cy="224" r="7"/><circle cx="251" cy="253" r="8"/><circle cx="359" cy="273" r="7"/><circle cx="291" cy="345" r="7"/>
                </g>
                <g fill="#164a6a" fontSize="12" fontWeight="700">
                  <text x="93" y="99">Delhi</text><text x="235" y="147">Lucknow</text><text x="337" y="183">Patna</text><text x="395" y="143">Kolkata</text><text x="145" y="240">Mumbai</text><text x="258" y="270">Nagpur</text><text x="365" y="292">Visakhapatnam</text><text x="300" y="366">Chennai</text>
                </g>
                <g fill="#1676a8" opacity=".45"><circle cx="72" cy="52" r="2"/><circle cx="450" cy="80" r="2"/><circle cx="455" cy="255" r="2"/><circle cx="90" cy="300" r="2"/><circle cx="170" cy="360" r="2"/></g>
              </svg>
              <div className="railstar-map-footer"><span><span className="railstar-map-dot" /> Illustrative railway corridors</span><span>Not a live train-position map</span></div>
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
                    type="text"
                    id="journey-date"
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={10}
                    pattern="\d{2}/\d{2}/\d{4}"
                    placeholder="DD/MM/YYYY"
                    aria-label="Journey start date in DD/MM/YYYY format"
                    value={dateInput}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^\d/]/g, "").slice(0, 10);
                      setDateInput(value);
                      const parsed = parseIndianDate(value);
                      if (parsed) setDate(parsed);
                    }}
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
                setDateInput(formatIndianDate(journeyDate));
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

        <section className="page-width railstar-quick-tools" aria-label="Railstar passenger tools">
          <div className="railstar-section-heading">
            <div><span className="eyebrow">PASSENGER TOOLS</span><h2>Everything for your journey</h2></div>
            <span>Simple · Free · Independent</span>
          </div>
          <div className="railstar-tool-grid">
            <a href="#train-search" className="railstar-tool-card">
              <span className="railstar-tool-icon"><Radio size={21}/></span>
              <strong>Train running status</strong>
              <span>Search a train and view verified journey updates when available.</span>
              <span className="railstar-tool-link">Check train <ArrowRight size={14}/></span>
            </a>
            <a href="#pnr-tools" className="railstar-tool-card">
              <span className="railstar-tool-icon"><Ticket size={21}/></span>
              <strong>PNR & seat availability</strong>
              <span>In-app results will be enabled after an authorized railway data connection.</span>
              <span className="railstar-tool-link">PNR information <ArrowRight size={14}/></span>
            </a>
            <button type="button" onClick={() => setDialog("saved")} className="railstar-tool-card text-left">
              <span className="railstar-tool-icon"><Bookmark size={21}/></span>
              <strong>Saved trains</strong>
              <span>Keep your frequently checked journeys together on this device.</span>
              <span className="railstar-tool-link">View saved trains <ArrowRight size={14}/></span>
            </button>
            <button type="button" onClick={() => void handleInstall()} className="railstar-tool-card text-left">
              <span className="railstar-tool-icon"><Download size={21}/></span>
              <strong>Get Railstar app</strong>
              <span>Add Railstar to your phone for convenient access to passenger tools.</span>
              <span className="railstar-tool-link">Install app <ArrowRight size={14}/></span>
            </button>
          </div>
        </section>

        <section className="page-width railstar-vande-banner" aria-label="Vande Bharat train feature">
          <div className="railstar-vande-copy">
            <span className="eyebrow">MADE FOR INDIA'S RAIL JOURNEYS</span>
            <h2>Discover the journey ahead.</h2>
            <p>From everyday express trains to modern Vande Bharat services, find train information and station details with Railstar.</p>
            <a href="#train-search">Explore trains <ArrowRight size={15}/></a>
          </div>
          <svg className="railstar-vande-train" viewBox="0 0 560 180" role="img" aria-label="Illustration of a white and blue modern Indian passenger train">
            <defs><linearGradient id="train-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff"/><stop offset="1" stopColor="#dceaf3"/></linearGradient></defs>
            <path d="M20 127 Q37 74 105 62 L440 62 Q493 65 530 116 L548 137 L548 151 L20 151 Z" fill="url(#train-body)" stroke="#a9c8d9" strokeWidth="2"/>
            <path d="M23 128 Q40 86 104 77 L454 77 Q497 81 527 123 L23 128Z" fill="#0e4b78"/>
            <path d="M34 126 Q56 91 105 86 L135 86 L135 126Z M148 86 H211 V126 H148Z M224 86 H287 V126 H224Z M300 86 H363 V126 H300Z M376 86 H439 V126 H376Z" fill="#bde8f7" stroke="#4c86a8" strokeWidth="2"/>
            <path d="M451 87 Q496 92 523 126 L451 126Z" fill="#bde8f7" stroke="#4c86a8" strokeWidth="2"/>
            <path d="M20 137 H548 V149 H20Z" fill="#1b76a8"/>
            <path d="M34 151 H535" stroke="#123b5a" strokeWidth="4" strokeLinecap="round"/>
            <g fill="#173e59"><circle cx="111" cy="151" r="12"/><circle cx="218" cy="151" r="12"/><circle cx="328" cy="151" r="12"/><circle cx="438" cy="151" r="12"/></g>
            <g fill="#d9f3ff"><circle cx="111" cy="151" r="5"/><circle cx="218" cy="151" r="5"/><circle cx="328" cy="151" r="5"/><circle cx="438" cy="151" r="5"/></g>
            <path d="M490 132 L542 132" stroke="#f5fbff" strokeWidth="4" strokeLinecap="round"/>
          </svg>
          <span className="railstar-vande-label">VANDE BHARAT · ILLUSTRATION</span>
        </section>

        <section id="pnr-tools" className="page-width py-7" aria-label="PNR status">
          <div className="mb-5">
            <p className="eyebrow text-primary">Passenger tool</p>
            <h2 className="text-2xl font-extrabold">PNR status<span className="text-primary">.</span></h2>
            <p className="mt-2 max-w-2xl text-xs text-muted-foreground">Check your reservation status using your 10-digit PNR number.</p>
          </div>
          <div className="grid gap-5">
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
                  PNR status inside Railstar <Ticket size={15} />
                </Button>
                <p className="text-[10px] text-muted-foreground">IRCTC redirect has been removed. In-app PNR results will be enabled when an authorized PNR data API is connected.</p>
              </form>
            </section>
          </div>
          <p className="mt-4 rounded-md border border-dashed p-3 text-[11px] text-muted-foreground"><Info size={13} className="mr-1 inline" /> Ticket booking and payment are handled by the official railway booking service.</p>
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
                  ? "Stale last-known data · NTES"
                  : selected.live.isLive
                    ? "Live status · NTES"
                    : "Schedule only · NTES"
                : "NTES · No journey loaded"}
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
                          {selected.live ? selected.live.isLive ? selected.live.statusText : selected.live.statusText === "Timetable only" ? "Live running status unavailable" : `Last reported status: ${selected.live.statusText}` : "Status unavailable"}
                        </span>
                        <p className="mt-1 text-[10px] font-medium text-muted-foreground">
                          {selected.live
                            ? selected.live.updatedAt && Number.isFinite(Date.parse(selected.live.updatedAt))
                              ? `${selected.live.statusText === "Timetable only" ? "NTES timestamp" : selected.live.freshness?.startsWith("STALE") ? "Last provider update" : "Updated"} ${new Date(selected.live.updatedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST · ${selected.live.statusText === "Timetable only" ? "Timetable data · not live" : selected.live.freshness?.startsWith("STALE") ? "stale observation" : selected.live.isLive ? "NTES tracking" : "Live status unavailable"}`
                              : "NTES · Update time unavailable"
                            : "Update unavailable"}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={selected.delay > 0 ? "rounded bg-warning-soft px-2.5 py-1.5 text-[10px] font-bold text-warning" : "rounded bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700"}>
                        {selected.live?.isLive ? selected.live.delayAvailable ? selected.delay > 0 ? "DELAYED" : "ON TIME" : "DELAY UNKNOWN" : "SCHEDULE ONLY"}
                      </span>
                      {selected.live?.isLive && selected.live.delayAvailable && (
                        <span className="rounded border px-2.5 py-1.5 text-[10px] font-semibold">
                          {selected.delay > 0 ? `+${selected.delay} min delay` : "0 min delay"}
                        </span>
                      )}
                    </div>
                  </div>

                  {selected.live && selected.stations.length === 0 && (
                    <p className="bg-warning-soft px-6 py-3 text-[11px] text-warning" role="status">
                      Live train status and route timetable are separate data sources. The live status above may be current, but station-by-station route and timetable data are unavailable right now.
                    </p>
                  )}

                  {selected.live && (!selected.live.isLive || selected.live.freshness?.startsWith("STALE")) && (
                    <p className="bg-warning-soft px-6 py-3 text-[11px] text-warning">
                      {selected.live.freshness?.startsWith("STALE")
                        ? "The latest NTES observation is stale. Treat the last reported position and times as old data until a fresh update arrives."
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
                          <div>
                            <h3 className="text-sm font-bold">Train timetable</h3>
                            <p className="mt-1 text-[10px] text-muted-foreground">Scheduled arrival and departure · NTES</p>
                          </div>
                          <span className="text-[11px] text-muted-foreground">{selected.stations.length} stations</span>
                        </div>
                        {selected.stations.length === 0 ? (
                          <p className="rounded border border-dashed p-5 text-xs text-muted-foreground">Timetable is not available for this train yet. Try again when schedule data is available.</p>
                        ) : (
                          <ol className="divide-y">
                            {selected.stations.map((station, stationIndex) => (
                              <li key={`${station.code || "stn"}-${stationIndex}`} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-3 text-xs">
                                <div className="min-w-0">
                                  <div className="font-semibold">{station.name}</div>
                                  <div className="text-[10px] text-muted-foreground">{station.code || "Station code unavailable"} · {station.isHalt === false ? "Pass-through · No halt" : "Scheduled stop"}{station.arrivalDay && station.arrivalDay > 1 ? ` · Day ${station.arrivalDay}` : ""}</div>
                                </div>
                                <div className="text-right">
                                  <div className="font-semibold tabular-nums">{station.arrival || "—"}</div>
                                  <div className="text-[9px] text-muted-foreground">Arrival</div>
                                </div>
                                <div className="text-right">
                                  <div className="font-semibold tabular-nums">{station.departure || "—"}</div>
                                  <div className="text-[9px] text-muted-foreground">Departure</div>
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}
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
              Live updates and timetable data for Indian Railways trains via NTES.
            </DialogDescription>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Enter a five-digit train number and journey start date to check live status,
            station timings, and schedule details. Search again to check for updates.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
 }

