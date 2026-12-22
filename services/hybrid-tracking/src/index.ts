interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  ALLOWED_ORIGINS?: string;
}

type ObservationInput = {
  trainNumber: string; serviceDate: string; latitude: number; longitude: number;
  accuracyMeters: number; observedAt: string; speedKmh?: number;
  headingDegrees?: number; consent: boolean;
};

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers,
  } });

function corsHeaders(request: Request, env: Env): Headers {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = (env.ALLOWED_ORIGINS ?? "https://railstar.vercel.app").split(",").map(v => v.trim());
  const headers = new Headers({ Vary: "Origin" });
  if (allowed.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validateInput(value: unknown): { data?: ObservationInput; error?: string } {
  if (!value || typeof value !== "object") return { error: "A JSON observation is required." };
  const v = value as Record<string, unknown>;
  if (typeof v.trainNumber !== "string" || !/^\d{5}$/.test(v.trainNumber)) return { error: "trainNumber must be exactly five digits." };
  if (typeof v.serviceDate !== "string" || !validDate(v.serviceDate)) return { error: "serviceDate must use YYYY-MM-DD." };
  if (typeof v.latitude !== "number" || !Number.isFinite(v.latitude) || v.latitude < -90 || v.latitude > 90) return { error: "Invalid latitude." };
  if (typeof v.longitude !== "number" || !Number.isFinite(v.longitude) || v.longitude < -180 || v.longitude > 180) return { error: "Invalid longitude." };
  if (typeof v.accuracyMeters !== "number" || !Number.isFinite(v.accuracyMeters) || v.accuracyMeters < 0 || v.accuracyMeters > 100) return { error: "GPS accuracy must be between 0 and 100 metres." };
  if (typeof v.observedAt !== "string" || !Number.isFinite(Date.parse(v.observedAt))) return { error: "observedAt must be a valid ISO timestamp." };
  const observedMs = Date.parse(v.observedAt), now = Date.now();
  if (observedMs > now + 30_000 || observedMs < now - 10 * 60_000) return { error: "Observation must be no more than 10 minutes old and not in the future." };
  if (v.consent !== true) return { error: "Explicit GPS-sharing consent is required." };
  if (v.speedKmh !== undefined && (typeof v.speedKmh !== "number" || !Number.isFinite(v.speedKmh) || v.speedKmh < 0 || v.speedKmh > 220)) return { error: "Invalid speedKmh." };
  if (v.headingDegrees !== undefined && (typeof v.headingDegrees !== "number" || !Number.isFinite(v.headingDegrees) || v.headingDegrees < 0 || v.headingDegrees >= 360)) return { error: "Invalid headingDegrees." };
  return { data: v as unknown as ObservationInput };
}

async function authenticatedUser(request: Request, env: Env): Promise<{ id: string } | null> {
  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: authorization },
  });
  if (!response.ok) return null;
  const user = await response.json() as { id?: string };
  return user.id ? { id: user.id } : null;
}

async function insertObservation(input: ObservationInput, userId: string, env: Env): Promise<boolean> {
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/railstar_live_observations", {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
      "Content-Type": "application/json", Prefer: "return=minimal",
    },
    body: JSON.stringify({
      train_number: input.trainNumber, service_date: input.serviceDate, reporter_user_id: userId,
      latitude: input.latitude, longitude: input.longitude, accuracy_meters: input.accuracyMeters,
      observed_at: new Date(input.observedAt).toISOString(), received_at: new Date().toISOString(),
      source: "PASSENGER_GPS", speed_kmh: input.speedKmh ?? null,
      heading_degrees: input.headingDegrees ?? null, consented: true,
    }),
  });
  return response.ok;
}

async function latestObservations(trainNumber: string, serviceDate: string, env: Env) {
  const query = new URLSearchParams({
    select: "reporter_user_id,latitude,longitude,accuracy_meters,observed_at,received_at,source,speed_kmh,heading_degrees",
    train_number: "eq." + trainNumber, service_date: "eq." + serviceDate,
    order: "observed_at.desc", limit: "100",
  });
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/railstar_live_observations?" + query, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY },
  });
  if (!response.ok) throw new Error("Storage query failed");
  return await response.json() as Array<{
    reporter_user_id: string; latitude: number; longitude: number; accuracy_meters: number; observed_at: string;
    received_at: string; source: string; speed_kmh: number | null; heading_degrees: number | null;
  }>;
}

function summarize(rows: Awaited<ReturnType<typeof latestObservations>>) {
  if (!rows.length) return { freshness: "UNAVAILABLE", confidence: "NONE", observation: null, reports: 0 };
  const newest = rows[0];
  const ageSeconds = Math.max(0, Math.floor((Date.now() - Date.parse(newest.observed_at)) / 1000));
  const seenReporters = new Set<string>();
  const nearby = rows.filter(row => {
    const dLat = (row.latitude - newest.latitude) * 111_320;
    const dLon = (row.longitude - newest.longitude) * 111_320 * Math.cos(newest.latitude * Math.PI / 180);
    if (Math.hypot(dLat, dLon) > 1_000 || seenReporters.has(row.reporter_user_id)) return false;
    seenReporters.add(row.reporter_user_id);
    return true;
  });
  const freshness = ageSeconds <= 60 ? "LIVE" : ageSeconds <= 300 ? "RECENT" : "STALE";
  const avg = (key: "latitude" | "longitude") => nearby.reduce((sum, row) => sum + row[key], 0) / nearby.length;
  return {
    freshness, confidence: nearby.length >= 3 ? "MEDIUM" : "LOW", reports: nearby.length, ageSeconds,
    observation: {
      latitude: Number(avg("latitude").toFixed(3)), longitude: Number(avg("longitude").toFixed(3)),
      accuracyMeters: Math.max(...nearby.map(row => row.accuracy_meters)),
      observedAt: newest.observed_at, receivedAt: newest.received_at, source: "PASSENGER_GPS",
      speedKmh: newest.speed_kmh, headingDegrees: newest.heading_degrees,
    },
    warning: "Community GPS observations, not official railway telemetry. Route-corridor validation is not yet enabled.",
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env), url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      if (url.pathname === "/health" && request.method === "GET") {
        return json({ ok: true, service: "railstar-hybrid-tracking",
          storageConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
          sources: ["PASSENGER_GPS"], cellTower: "NOT_AVAILABLE" }, 200, cors);
      }
      if (url.pathname === "/v1/observations" && request.method === "POST") {
        const user = await authenticatedUser(request, env);
        if (!user) return json({ error: "A valid Supabase session is required. Anonymous sign-in is supported when enabled." }, 401, cors);
        let body: unknown;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400, cors); }
        const validated = validateInput(body);
        if (!validated.data) return json({ error: validated.error }, 422, cors);
        if (!await insertObservation(validated.data, user.id, env)) return json({ error: "Could not store observation. Check database setup." }, 502, cors);
        return json({ accepted: true, source: "PASSENGER_GPS", freshnessWindowSeconds: 60 }, 202, cors);
      }
      const match = url.pathname.match(/^\/v1\/trains\/(\d{5})\/live$/);
      if (match && request.method === "GET") {
        const serviceDate = url.searchParams.get("date") ?? "";
        if (!validDate(serviceDate)) return json({ error: "date must use YYYY-MM-DD." }, 400, cors);
        const rows = await latestObservations(match[1], serviceDate, env);
        return json({ trainNumber: match[1], serviceDate, ...summarize(rows) }, 200, cors);
      }
      return json({ error: "Not found" }, 404, cors);
    } catch (error) {
      console.error("Hybrid tracking request failed", error);
      return json({ error: "Internal tracking service error." }, 500, cors);
    }
  },
};
