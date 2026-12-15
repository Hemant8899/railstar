import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { catalogInputSchema, type SearchTrain } from "./train-search";

const API_BASE = "https://railway-engine.apkscope.workers.dev";
const envelopeSchema = z
  .object({
    status: z.string(),
    data: z.unknown().optional(),
    error: z
      .object({ code: z.string().optional(), message: z.string().optional() })
      .nullable()
      .optional(),
  })
  .passthrough();
type JsonRecord = Record<string, unknown>;
function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}
function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}
async function request(path: string, apiKey: string) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers: { "x-api-key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
    redirect: "manual",
  });
  const raw: unknown = await response.json().catch(() => null);
  const parsed = envelopeSchema.safeParse(raw);
  if (!parsed.success) throw new Error("RailEngine returned an unsupported response format.");
  return { response, body: parsed.data };
}
export const searchRailTrains = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => catalogInputSchema.parse(data))
  .handler(
    async ({
      data,
    }): Promise<{
      trains: SearchTrain[];
      stations: { code: string; name: string }[];
      error: string | null;
    }> => {
      const empty = { trains: [], stations: [] };
      const apiKey = process.env["RAILENGINE_API_KEY"] ?? process.env["RAIL_ENGINE_API_KEY"];
      if (!apiKey)
        return {
          ...empty,
          error:
            "RailEngine API key is missing. Add RAILENGINE_API_KEY in Vercel Environment Variables.",
        };
      try {
        if (data.mode === "local" || data.mode === "between") {
          return {
            ...empty,
            error:
              "This search type is not available in the current RailEngine API. Search by train name or number instead.",
          };
        }
        const path =
          data.mode === "name"
            ? `/v1/trains/search?q=${encodeURIComponent(data.query)}&limit=50`
            : `/v1/stations/search?q=${encodeURIComponent(data.query)}&limit=20`;
        const { response, body } = await request(path, apiKey);
        if (!response.ok || body.status !== "SUCCESS") {
          const code =
            body.error?.code ??
            (response.status === 401
              ? "UNAUTHORIZED"
              : response.status === 429
                ? "RATE_LIMITED"
                : "PROVIDER_UNAVAILABLE");
          const messages: Record<string, string> = {
            UNAUTHORIZED: "RailEngine API key is invalid. Check RAILENGINE_API_KEY in Vercel.",
            RATE_LIMITED: "RailEngine request limit reached. Try again later.",
            NOT_FOUND: "No matching trains or stations found.",
          };
          return {
            ...empty,
            error:
              messages[code] ??
              body.error?.message ??
              "RailEngine search is temporarily unavailable.",
          };
        }
        const result = record(body.data);
        const rows = Array.isArray(result.results) ? result.results : [];
        if (data.mode === "stations") {
          return {
            trains: [],
            stations: rows
              .map((item) => {
                const station = record(item);
                return { code: text(station.code), name: text(station.name) };
              })
              .filter((station) => station.code && station.name),
            error: null,
          };
        }
        return {
          stations: [],
          trains: rows
            .map((item) => {
              const train = record(item);
              return {
                number: text(train.number),
                name: text(train.name, "Unknown Train"),
                type: text(train.type, "Train"),
                from: text(train.originCode),
                to: text(train.destinationCode),
                departure: "—",
                arrival: "—",
                startDate: "",
                status: "Open for latest tracking",
              };
            })
            .filter((train) => train.number),
          error: null,
        };
      } catch (error) {
        console.error("RailEngine catalog request failed:", error);
        return {
          ...empty,
          error: "Unable to load railway information from RailEngine. Please try again.",
        };
      }
    },
  );
