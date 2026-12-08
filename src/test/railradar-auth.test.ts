import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  request: new Request("http://localhost"),
  getClaims: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => state.request }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getClaims: state.getClaims, getUser: state.getUser } }) }));
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ server: (handler: unknown) => handler }),
  createServerFn: () => {
    type Middleware = (args: { next: (args: { context: unknown }) => unknown }) => Promise<unknown>;
    let middleware: Middleware[] = [];
    let validate: (input: unknown) => unknown = (input) => input;
    const builder = {
      middleware: (items: Middleware[]) => { middleware = items; return builder; },
      inputValidator: (validator: typeof validate) => { validate = validator; return builder; },
      handler: (handler: (args: { data: unknown; context: unknown }) => unknown) =>
        async ({ data }: { data: unknown }) => {
          const run = async (index: number, context: unknown): Promise<unknown> => {
            const current = middleware[index];
            return current ? current({ next: ({ context: nextContext }) => run(index + 1, nextContext) }) : handler({ data: validate(data), context });
          };
          return run(0, {});
        },
    };
    return builder;
  },
}));

import { getLiveTrain } from "@/lib/railradar.functions";

describe("RailRadar sign-in requirement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.getUser.mockResolvedValue({ data: { user: { id: "verified-visitor" } }, error: null });
    vi.stubEnv("SUPABASE_URL", "https://backend.example");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_RAILRADAR_API_KEY", "test-connection-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false, error: { code: "TRAIN_NOT_FOUND" } }), { status: 404 })));
  });
  it("rejects signed-out requests before using the RailRadar allowance", async () => {
    state.request = new Request("http://localhost");
    await expect(getLiveTrain({ data: { number: "12951", date: "2026-12-08" } })).rejects.toThrow("Unauthorized");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects invalid sessions before using the RailRadar allowance", async () => {
    state.request = new Request("http://localhost", { headers: { Authorization: "Bearer invalid.token.value" } });
    state.getClaims.mockResolvedValue({ data: null, error: new Error("Invalid token") });
    await expect(getLiveTrain({ data: { number: "12951", date: "2026-12-08" } })).rejects.toThrow("Unauthorized");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("allows verified signed-in visitors to search live train status", async () => {
    state.request = new Request("http://localhost", { headers: { Authorization: "Bearer valid.test.token" } });
    state.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-visitor", session_id: "a7301287-41e2-4278-a497-f77bf7f05ba6" } }, error: null });
    const result = await getLiveTrain({ data: { number: "12951", date: "2026-12-08" } });
    expect(state.getClaims).toHaveBeenCalledWith("valid.test.token");
    expect(state.getUser).toHaveBeenCalledWith("valid.test.token");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe("https://connector-gateway.lovable.dev/udc_railradar/v1/trains/12951/live?date=2026-12-08&haltsOnly=true");
    expect(result.code).toBe("TRAIN_NOT_FOUND");
  });
  it("rejects a signed-out session even when its token claims remain valid", async () => {
    state.request = new Request("http://localhost", { headers: { Authorization: "Bearer valid.test.token" } });
    state.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-visitor", session_id: "a7301287-41e2-4278-a497-f77bf7f05ba6" } }, error: null });
    state.getUser.mockResolvedValue({ data: { user: null }, error: new Error("Session not found") });
    await expect(getLiveTrain({ data: { number: "12951", date: "2026-12-08" } })).rejects.toThrow("Unauthorized");
    expect(state.getUser).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects tokens without a revocable session", async () => {
    state.request = new Request("http://localhost", { headers: { Authorization: "Bearer valid.test.token" } });
    state.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-visitor" } }, error: null });
    await expect(getLiveTrain({ data: { number: "12951", date: "2026-12-08" } })).rejects.toThrow("Unauthorized");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects an account-service failure before using provider quota", async () => {
    state.request = new Request("http://localhost", { headers: { Authorization: "Bearer valid.test.token" } });
    state.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-visitor", session_id: "a7301287-41e2-4278-a497-f77bf7f05ba6" } }, error: null });
    state.getUser.mockRejectedValue(new Error("Account service unavailable"));
    await expect(getLiveTrain({ data: { number: "12951", date: "2026-12-08" } })).rejects.toThrow("Account service unavailable");
    expect(fetch).not.toHaveBeenCalled();
  });
});