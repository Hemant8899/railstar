import { createFileRoute } from "@tanstack/react-router";

const BACKEND = "https://railstar-ntes-server.vercel.app";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const Route = createFileRoute("/api/ntes/trains/$trainNumber/live")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const number = params.trainNumber;
        if (!/^\\d{5}$/.test(number)) {
          return Response.json({ error: "Train number must contain exactly five digits." }, { status: 422 });
        }
        const token = process.env.RAILSTAR_NTES_DEV_TOKEN;
        if (!token || token.length < 24) {
          console.error("[Railstar NTES] Missing server environment token.");
          return Response.json({ error: "NTES service is not configured." }, { status: 503 });
        }
        const requestedDate = new URL(request.url).searchParams.get("date") ?? "";
        if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(requestedDate)) {
          return Response.json({ error: "A valid ISO journey date is required." }, { status: 422 });
        }
        const [year, month, day] = requestedDate.split("-").map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (date.toISOString().slice(0, 10) !== requestedDate) {
          return Response.json({ error: "A valid ISO journey date is required." }, { status: 422 });
        }
        const startDate = `${String(day).padStart(2, "0")}-${MONTHS[month - 1]}-${year}`;
        try {
          const upstream = await fetch(`${BACKEND}/v1/trains/${number}/live?start_date=${encodeURIComponent(startDate)}`, {
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(25000),
            cache: "no-store",
          });
          const body = await upstream.text();
          return new Response(body, {
            status: upstream.status,
            headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
          });
        } catch (error) {
          console.error("[Railstar NTES] Upstream request failed:", error);
          return Response.json({ error: "NTES live data is temporarily unavailable." }, { status: 502 });
        }
      },
    },
  },
});
