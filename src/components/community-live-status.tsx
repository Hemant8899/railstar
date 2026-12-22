import { useEffect, useState } from "react";

type CommunityStatus = {
  trainNumber: string;
  isLive: boolean;
  status?: string;
  latitude?: number;
  longitude?: number;
  speedKmh?: number | null;
  confidence?: "low" | "medium" | "high";
  participantCount?: number;
  lastObservedAt?: string;
  updatedAt?: string;
};

const endpoint = "https://aiboorbupwfuwesabotc.supabase.co/functions/v1/railstar-live";
const publishableKey = "sb_publishable_HhDjOP5AwEDc41EGFA-lKg_TCpaDU_M";

export function CommunityLiveStatus({ trainNumber }: { trainNumber: string }) {
  const [status, setStatus] = useState<CommunityStatus | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let busy = false;
    const load = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch(
          `${endpoint}?trainNumber=${encodeURIComponent(trainNumber)}`,
          { headers: { apikey: publishableKey, Accept: "application/json" }, cache: "no-store" },
        );
        const body = await response.json() as CommunityStatus;
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (active) {
          setStatus(body);
          setError("");
          setChecked(true);
        }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Community status unavailable");
          setChecked(true);
        }
      } finally {
        busy = false;
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    const onVisibility = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [trainNumber]);

  const updated = status?.lastObservedAt ?? status?.updatedAt;
  return (
    <section className="border-b bg-muted/20 px-6 py-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold">Community live location</p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Independent passenger GPS reports • refreshed every 30 seconds
          </p>
        </div>
        {status?.isLive ? (
          <span className="rounded bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700">
            COMMUNITY REPORTED
          </span>
        ) : (
          <span className="rounded bg-secondary px-2.5 py-1.5 text-[10px] font-semibold text-muted-foreground">
            {error ? "UNAVAILABLE" : checked ? "NOT LIVE" : "CHECKING"}
          </span>
        )}
      </div>
      {status?.isLive ? (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[11px]">
          <span><strong>{status.speedKmh == null ? "—" : `${Math.round(status.speedKmh)} km/h`}</strong> speed</span>
          <span><strong>{status.participantCount ?? 0}</strong> participants</span>
          <span><strong>{status.confidence ?? "unknown"}</strong> confidence</span>
          {Number.isFinite(status.latitude) && Number.isFinite(status.longitude) && (
            <a
              className="font-semibold text-primary underline underline-offset-2"
              href={`https://www.google.com/maps?q=${status.latitude},${status.longitude}`}
              target="_blank"
              rel="noreferrer"
            >
              View reported location on map
            </a>
          )}
          {updated && <span className="text-muted-foreground">Updated {new Date(updated).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST</span>}
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {error
            ? "Community reports could not be checked right now."
            : checked
              ? "No fresh community location reports. This does not affect the timetable shown above."
              : "Checking for fresh community reports…"}
        </p>
      )}
    </section>
  );
}
