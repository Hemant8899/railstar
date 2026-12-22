import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const inputSchema = z.object({
  stationCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, "Enter a valid station code."),
});

export type StationLiveTrain = {
  number: string;
  name: string;
  from: string;
  to: string;
  timeAt: string;
  detail: string;
};

function cleanHtml(value: string): string {
  return value
    .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&gt;/gi, ">")
    .replace(/&lt;/gi, "<")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\s+/g, " ")
    .trim();
}

function parseStationBoard(html: string): StationLiveTrain[] {
  const trains: StationLiveTrain[] = [];
  const namePattern = /<(div|span)\\b[^>]*class=["'][^"']*\\bname\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>/gi;
  for (const match of html.matchAll(namePattern)) {
    const fullName = cleanHtml(match[2] ?? "");
    const number = fullName.match(/^\\d{5}/)?.[0] ?? "";
    const name = fullName.replace(/^\\d{5}/, "").trim();
    if (!number || !name || match.index === undefined) continue;

    const afterName = match.index + match[0].length;
    const currentCellEnd = html.indexOf("</td>", afterName);
    if (currentCellEnd < 0) continue;
    const routeHtml = html.slice(afterName, currentCellEnd);
    const routeText = cleanHtml(routeHtml);
    const routeParts = routeText.split(/→|&rarr;|\\bto\\b/i).map((part) => part.trim()).filter(Boolean);

    const nextCellStart = html.indexOf("<td", currentCellEnd + 5);
    if (nextCellStart < 0) continue;
    const nextCellEnd = html.indexOf("</td>", nextCellStart);
    if (nextCellEnd < 0) continue;
    const timingText = cleanHtml(html.slice(nextCellStart, nextCellEnd));
    const timeAt = timingText.match(/\\b\\d{1,2}:\\d{2}\\b/)?.[0] ?? "—";
    const detail = timingText.replace(timeAt, "").trim() || "Status detail unavailable";

    trains.push({
      number,
      name,
      from: routeParts[0] ?? "—",
      to: routeParts[1] ?? "—",
      timeAt,
      detail,
    });
  }
  return trains;
}

export const getErailStationLiveBoard = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<{
    stationCode: string;
    trains: StationLiveTrain[];
    updatedAt: string;
    source: string;
    error: string | null;
  }> => {
    const stationCode = data.stationCode;
    try {
      const response = await fetch(
        `https://erail.in/station-live/${encodeURIComponent(stationCode)}?DataSource=0&Language=0&Cache=true`,
        {
          headers: {
            Accept: "text/html,application/xhtml+xml",
            "User-Agent": "Mozilla/5.0 (compatible; Railstar/1.0; +https://railstar.vercel.app)",
          },
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!response.ok) {
        return { stationCode, trains: [], updatedAt: new Date().toISOString(), source: "eRail station board", error: `Station data provider returned HTTP ${response.status}.` };
      }
      const html = await response.text();
      const trains = parseStationBoard(html);
      return {
        stationCode,
        trains,
        updatedAt: new Date().toISOString(),
        source: "eRail station board",
        error: trains.length ? null : "No station-board rows were returned. The source may be unavailable or its page format may have changed.",
      };
    } catch (error) {
      console.error("Railstar station live board request failed:", error);
      return {
        stationCode,
        trains: [],
        updatedAt: new Date().toISOString(),
        source: "eRail station board",
        error: "Station live board is temporarily unavailable. Please try again.",
      };
    }
  });
