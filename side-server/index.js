/**
 * Railstar Side Server
 * Independent Cloudflare Worker. Does not replace the existing railtrack-side-server.
 */

function json(data, status = 200, requestId) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-request-id": requestId,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const requestId = crypto.randomUUID();
    const url = new URL(request.url);
    const startedAt = Date.now();

    // Structured logs are visible in Cloudflare Workers Logs / Tail.
    console.log(JSON.stringify({
      level: "info",
      service: "railstar-side-server",
      event: "request",
      method: request.method,
      path: url.pathname,
      requestId,
    }));

    try {
      if (request.method === "GET" && (url.pathname === "/health" || url.pathname === "/")) {
        return json({
          service: "railstar-side-server",
          message: "Railstar API server is running",
          health: "/health",
        }, 200, requestId);
      }

      return json({
        service: "railstar-side-server",
        error: "Not found",
        requestId,
      }, 404, requestId);
    } catch (error) {
      console.error(JSON.stringify({
        level: "error",
        service: "railstar-side-server",
        event: "request_failed",
        requestId,
        message: error instanceof Error ? error.message : "Unknown error",
      }));
      return json({ service: "railstar-side-server", error: "Internal server error", requestId }, 500, requestId);
    } finally {
      console.log(JSON.stringify({
        level: "info",
        service: "railstar-side-server",
        event: "request_complete",
        requestId,
        durationMs: Date.now() - startedAt,
      }));
    }
  },
};
