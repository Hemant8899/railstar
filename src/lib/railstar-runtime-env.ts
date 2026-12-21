/**
 * Read server-only Railstar credentials from Cloudflare bindings or process.env.
 * Never expose these values to browser bundles or client responses.
 */
type RateGuardStub = { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
type RateGuardNamespace = {
  idFromName(name: string): unknown;
  get(id: unknown): RateGuardStub;
};

async function getWorkerEnv(): Promise<Record<string, string | undefined>> {
  try {
    const moduleName = "cloudflare:workers";
    const workerModule = await import(/* @vite-ignore */ moduleName) as {
      env?: Record<string, string | undefined>;
    };
    return workerModule.env ?? {};
  } catch {
    return {};
  }
}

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
  const workerEnv = await getWorkerEnv();
  return workerEnv["RAILENGINE_API_KEY"]
    ?? workerEnv["RAIL_ENGINE_API_KEY"]
    ?? process.env["RAILENGINE_API_KEY"]
    ?? process.env["RAIL_ENGINE_API_KEY"];
}

export async function getNtesDevelopmentConfig(): Promise<{
  enabled: boolean;
  baseUrl?: string;
  token?: string;
}> {
  const workerEnv = await getWorkerEnv();
  const enabled = (workerEnv["RAILSTAR_NTES_DEV_ENABLED"]
    ?? process.env["RAILSTAR_NTES_DEV_ENABLED"] ?? "").toLowerCase() === "true";
  const baseUrl = workerEnv["RAILSTAR_NTES_API_BASE"]
    ?? process.env["RAILSTAR_NTES_API_BASE"];
  const token = workerEnv["RAILSTAR_NTES_DEV_TOKEN"]
    ?? process.env["RAILSTAR_NTES_DEV_TOKEN"];
  return { enabled, baseUrl, token };
}
