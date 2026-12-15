import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { getLiveTrain } from "@/lib/railradar.functions";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  ChevronRight,
  Clock3,
  Info,
  MapPin,
  Radio,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  TrainFront,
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
  const { saved, remember, toggle, remove, storageError } = useJourneyLibrary("browser");
  const [loading, setLoading] = useState(false);
  const fetchLive = useServerFn(getLiveTrain);
  const [dialog, setDialog] = useState<"saved" | "help" | null>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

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
      const result = await fetchLive({ data: { number, date: journeyDate } });
      if (version !== requestVersion.current) return;
      const providerTrain = result.train?.live ? result.train : undefined;
      if (providerTrain || !refresh) setSelected(providerTrain);
      if (providerTrain) {
        const reference = journeyReference(providerTrain);
        if (reference) remember(reference);
      }
      if (!refresh) setTab("status");
      if (result.error) setError(`${result.error} (${result.code ?? result.status})`);
    } catch {
      if (version !== requestVersion.current) return;
      if (!refresh) setSelected(undefined);
      setError("Unable to load train status. Please try again.");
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
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !isLoadingRef.current) {
        void loadTrain(selected.number, startDate, true);
      }
    }, 60000);
    return () => window.clearInterval(timer);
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
            <Button
              variant="ghost"
              className="h-auto p-0 text-[10px]"
              onClick={() => setDialog("help")}
            >
              Help & information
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
                    {saved.map((train
                                
