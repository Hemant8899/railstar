type DurableStorageLike = {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
};
type DurableObjectStateLike = { storage: DurableStorageLike };

type CacheEntry = {
  result: unknown;
  freshUntil: number;
  retainUntil: number;
};

type GuardRequest = {
  action: "get" | "claim" | "store" | "release";
  key?: string;
  result?: unknown;
  freshTtlMs?: number;
  retainTtlMs?: number;
  rateLimited?: boolean;
};

const COOLDOWN_KEY = "provider:cooldown-until";
const LOCK_TTL_MS = 25_000;
const COOLDOWN_TTL_MS = 90_000;

export class RailstarRateGuard {
  private state: DurableObjectStateLike;

  constructor(state: DurableObjectStateLike) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    let input: GuardRequest;
    try {
      input = await request.json() as GuardRequest;
    } catch {
      return Response.json({ error: "Invalid request" }, { status: 400 });
    }

    const key = typeof input.key === "string" ? input.key : "";
    if (!key || key.length > 512) {
      return Response.json({ error: "Invalid cache key" }, { status: 400 });
    }

    const now = Date.now();
    const cacheKey = `cache:${key}`;
    const lockKey = `lock:${key}`;

    if (input.action === "get") {
      const entry = await this.state.storage.get<CacheEntry>(cacheKey);
      if (entry && entry.retainUntil > now) {
        return Response.json({ entry, fresh: entry.freshUntil > now });
      }
      if (entry) await this.state.storage.delete(cacheKey);
      return Response.json({ entry: null, fresh: false });
    }

    if (input.action === "claim") {
      const [entry, cooldownUntil, lockUntil] = await Promise.all([
        this.state.storage.get<CacheEntry>(cacheKey),
        this.state.storage.get<number>(COOLDOWN_KEY),
        this.state.storage.get<number>(lockKey),
      ]);
      const usableEntry = entry && entry.retainUntil > now ? entry : null;
      if (cooldownUntil && cooldownUntil > now) {
        return Response.json({ allowed: false, reason: "cooldown", retryAfterMs: cooldownUntil - now, entry: usableEntry });
      }
      if (lockUntil && lockUntil > now) {
        return Response.json({ allowed: false, reason: "inflight", retryAfterMs: lockUntil - now, entry: usableEntry });
      }
      await this.state.storage.put(lockKey, now + LOCK_TTL_MS);
      return Response.json({ allowed: true, entry: usableEntry });
    }

    if (input.action === "store") {
      const freshTtlMs = Math.max(0, Math.min(Number(input.freshTtlMs) || 0, 7 * 24 * 60 * 60 * 1000));
      const retainTtlMs = Math.max(freshTtlMs, Math.min(Number(input.retainTtlMs) || freshTtlMs, 7 * 24 * 60 * 60 * 1000));
      if (input.result !== undefined && retainTtlMs > 0) {
        await this.state.storage.put<CacheEntry>(cacheKey, {
          result: input.result,
          freshUntil: now + freshTtlMs,
          retainUntil: now + retainTtlMs,
        });
      }
      if (input.rateLimited) {
        await this.state.storage.put(COOLDOWN_KEY, now + COOLDOWN_TTL_MS);
      }
      await this.state.storage.delete(lockKey);
      return Response.json({ stored: true });
    }

    if (input.action === "release") {
      await this.state.storage.delete(lockKey);
      if (input.rateLimited) await this.state.storage.put(COOLDOWN_KEY, now + COOLDOWN_TTL_MS);
      return Response.json({ released: true });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  }
}
