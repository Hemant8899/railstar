import { createFileRoute } from "@tanstack/react-router";

const ADS_TXT =
  "google.com, pub-2072310435797412, DIRECT, f08c47fec0942fa0\n";

export const Route = createFileRoute("/ads.txt")({
  server: {
    handlers: {
      GET: async () =>
        new Response(ADS_TXT, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
    },
  },
});
