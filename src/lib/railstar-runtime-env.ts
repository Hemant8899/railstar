/**
 * Read the RailEngine secret from whichever runtime hosts the server function.
 *
 * Cloudflare/Lovable exposes bindings through the `cloudflare:workers` module,
 * while Node-based hosts (including Vercel) expose configured secrets through
 * process.env. Keep the Cloudflare-only module as a runtime-optional import so
 * Vite can also build this project for Node-based hosts.
 */
type RateGuardStub = { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
type RateGuardNamespace = {
  idFromName(name: string): unknown;
  get(id: unknown): RateGuardStub;
};

export async function getRailstarRateGuard(): Promise<RateGuardStub | undefined> {
  try {
    const moduleName = "cloudflare:workers";
    const workerModule = await import(/* @vite-ignore */ moduleName) as {
      env?: Record<string, unknown>;
    };
    const binding = workerModule.env?.["RAILSTAR_RATE_GUARD"] as RateGuardNamespace | undefined;
    if (!binding) return undefined;
    return binding.get(binding.idFromName("railstar-global"));
  } catch {
    return undefined;
  }
}

export async function getRailstarApiKey(): Promise<string | undefined> {
  let workerEnv: Record<string, string | undefined> = {};

  try {
    const moduleName = "cloudflare:workers";
    const workerModule = await import(/* @vite-ignore */ moduleName) as {
      env?: Record<string, string | undefined>;
    };
    workerEnv = workerModule.env ?? {};
  } catch {
    // This host does not provide Cloudflare worker bindings; use process.env.
  }

  return workerEnv["RAILENGINE_API_KEY"]
    ?? workerEnv["RAIL_ENGINE_API_KEY"]
    ?? process.env["RAILENGINE_API_KEY"]
    ?? process.env["RAIL_ENGINE_API_KEY"];
}
