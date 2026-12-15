import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { sitemapStaticPaths, sitemapXML } from "@/lib/sitemap";

describe("RailTrack sitemap", () => {
  it("includes the public home page but not the sitemap endpoint or excluded descendants", () => {
    const root = createRootRoute({ staticData: { sitemap: false } });
    const home = createRoute({
      getParentRoute: () => root,
      path: "/",
      staticData: { sitemap: true },
    });
    const xml = createRoute({
      getParentRoute: () => root,
      path: "/sitemap.xml",
      staticData: { sitemap: false },
    });
    const privatePage = createRoute({
      getParentRoute: () => root,
      path: "/private",
      staticData: { sitemap: "exclude-subtree" },
    });
    const child = createRoute({
      getParentRoute: () => privatePage,
      path: "/child",
      staticData: { sitemap: true },
    });
    const router = createRouter({
      routeTree: root.addChildren([home, xml, privatePage.addChildren([child])]),
    });
    expect(sitemapStaticPaths(router)).toEqual(["/"]);
  });

  it("uses the published domain, deduplicates entries, and omits unauthoritative lastmod", () => {
    const xml = sitemapXML("https://railtracktrain.lovable.app", [{ path: "/" }, { path: "/" }]);
    expect(xml.match(/<loc>/g)).toHaveLength(1);
    expect(xml).toContain("<loc>https://railtracktrain.lovable.app/</loc>");
    expect(xml).not.toContain("<lastmod>");
  });

  it("rejects paths outside the public origin", () => {
    expect(() =>
      sitemapXML("https://railtracktrain.lovable.app", [{ path: "//other.example/" }]),
    ).toThrow("Invalid sitemap path");
  });
});
