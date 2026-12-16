import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (data: unknown) => unknown = (data) => data;
    const builder = {
      inputValidator: (validator: typeof validate) => {
        validate = validator;
        return builder;
      },
      handler: (handler: (args: { data: unknown }) => unknown) =>
        async ({ data }: { data: unknown }) => handler({ data: validate(data) }),
    };
    return builder;
  },
}));
import { getLiveTrain } from "@/lib/railstar.functions";
import { searchRailTrains } from "@/lib/railstar-catalog.functions";

describe("RailEngine server functions", () => {
  beforeEach(() => {
    vi.stubEnv("RAILENGINE_API_KEY", "");
    vi.stubEnv("RAIL_ENGINE_API_KEY", "");
    vi.stubGlobal("fetch", vi.fn());
  });

  it("returns a clear configuration error when the API key is missing", async () => {
    const result = await getLiveTrain({ data: { number: "12951", date: "2026-12-15" } });
    expect(result.code).toBe("API_KEY_MISSING");
    expect(result.train).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns a clear search configuration error when the API key is missing", async () => {
    const result = await searchRailTrains({ data: { mode: "name", query: "Rajdhani" } });
    expect(result.error).toContain("RAILENGINE_API_KEY");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects invalid train numbers before calling the provider", async () => {
    await expect(
      getLiveTrain({ data: { number: "../../secret", date: "2026-12-15" } }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("explains when a search mode is not provided by RailEngine", async () => {
    vi.stubEnv("RAILENGINE_API_KEY", "test-key");
    const result = await searchRailTrains({
      data: { mode: "between", from: "NDLS", to: "BCT", date: "2026-12-15", type: "all" },
    });
    expect(result.error).toContain("not available");
    expect(fetch).not.toHaveBeenCalled();
  });
});
