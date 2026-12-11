import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { catalogInputSchema, journeyStartDate, type SearchTrain } from "./train-search";

const stationSchema = z.object({
  code: z.string(),
  name: z.string(),
  departure: z.string().optional(),
  arrival: z.string().optional(),
  day: z.number().default(1),
});
const betweenSchema = z.object({
  trains: z.array(
    z.object({
      train: z.object({ number: z.string(), name: z.string(), type: z.string().nullish() }),
      from: stationSchema,
      to: stationSchema,
      live: z
        .object({
          isLive: z.boolean().optional(),
          status: z.string().optional(),
          startDate: z.string().optional(),
        })
        .nullish(),
    }),
  ),
});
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
      const gatewayKey = process.env["LOVABLE_API_KEY"];
      const connectionKey = process.env["UDC_RAILRADAR_API_KEY"];
      const empty = { trains: [], stations: [] };
      if (!gatewayKey || !connectionKey)
        return { ...empty, error: "RailRadar is unavailable. Please try again later." };
      let path: string;
      if (data.mode === "name")
        path = `/v1/lookup/search/trains?q=${encodeURIComponent(data.query)}&limit=50`;
      else if (data.mode === "local") path = `/v1/lookup/trains/local?city=${data.city}`;
      else if (data.mode === "stations") path = "/v1/lookup/stations";
      else
        path = `/v1/trains/between/${data.from}/${data.to}?date=${data.date}&live=true${data.type === "all" ? "" : `&type=${data.type}`}`;
      try {
        const response = await fetch(`https://connector-gateway.lovable.dev/udc_railradar${path}`, {
          headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connectionKey },
          signal: AbortSignal.timeout(20000),
          redirect: "manual",
        });
        const text = await response.text();
        const body = z
          .object({
            success: z.boolean(),
            data: z.unknown().optional(),
            error: z.object({ message: z.string().optional() }).optional(),
          })
          .safeParse(JSON.parse(text));
        if (!response.ok || !body.success || !body.data.success) {
          console.error("RailRadar catalog failure", response.status, text);
          return {
            ...empty,
            error:
              response.status === 429
                ? "RailRadar’s request limit has been reached. Try again later."
                : body.success
                  ? (body.data.error?.message ??
                    `RailRadar could not return these trains (${response.status}).`)
                  : `RailRadar is unavailable (${response.status}).`,
          };
        }
        const raw = body.data.data;
        if (data.mode === "stations") {
          const dictionary = z.record(z.string(), z.string()).parse(raw);
          return {
            trains: [],
            stations: Object.entries(dictionary).map(([code, name]) => ({ code, name })),
            error: null,
          };
        }
        if (data.mode === "between") {
          return {
            stations: [],
            error: null,
            trains: betweenSchema
              .parse(raw)
              .trains.map((item) => ({
                number: item.train.number,
                name: item.train.name,
                type: item.train.type ?? "Train",
                from: item.from.name,
                to: item.to.name,
                departure: item.from.departure ?? "—",
                arrival: item.to.arrival ?? "—",
                startDate: item.live?.startDate ?? journeyStartDate(data.date, item.from.day),
                status:
                  item.live?.isLive === true
                    ? (item.live.status ?? "Reported live")
                    : "Timetable · open for latest tracking",
              })),
          };
        }
        if (data.mode === "local") {
          const dictionary = z.record(z.string(), z.string()).parse(raw);
          return {
            stations: [],
            error: null,
            trains: Object.entries(dictionary).map(([number, name]) => ({
              number,
              name,
              type: "Local",
              from: data.city,
              to: "",
              departure: "—",
              arrival: "—",
              startDate: "",
              status: "Timetable · open for latest tracking",
            })),
          };
        }
        const list = z
          .array(
            z.object({
              number: z.string(),
              name: z.string(),
              type: z.string().nullish(),
              sourceName: z.string().nullish(),
              destName: z.string().nullish(),
            }),
          )
          .parse(raw);
        return {
          stations: [],
          error: null,
          trains: list.map((item) => ({
            number: item.number,
            name: item.name,
            type: item.type ?? "Train",
            from: item.sourceName ?? "",
            to: item.destName ?? "",
            departure: "—",
            arrival: "—",
            startDate: "",
            status: "Open for latest tracking",
          })),
        };
      } catch {
        return { ...empty, error: "Unable to load railway information. Please try again." };
      }
    },
  );
