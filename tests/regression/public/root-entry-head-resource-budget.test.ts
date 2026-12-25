import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

describe("public root head resource budget", () => {
  it("uses lightweight existing app icons and no separate logo image", () => {
    const html = read("index.html");
    const favicon = path.join(ROOT, "public/favicon.ico");
    const appleIcon = path.join(ROOT, "public/icon-192x192.png");

    expect(html).toContain('rel="icon" href="/favicon.ico" sizes="any"');
    expect(html).toContain('rel="apple-touch-icon" href="/icon-192x192.png"');
    expect(html).not.toContain('href="/images/logo-icon.png"');

    expect(fs.statSync(favicon).size).toBeLessThanOrEqual(32_000);
    expect(fs.statSync(appleIcon).size).toBeLessThanOrEqual(16_000);
  });

  it("keeps the initial connection budget free of map and font origins", () => {
    const html = read("index.html");

    // A raiz nao monta mapa; o head compartilhado nao paga conexao de tile.
    expect(html).not.toContain("tiles.openfreemap.org");
    expect(html).not.toContain("services6.arcgis.com");
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it("precaches only the app icons during service-worker install", () => {
    const sw = read("public/sw.js");
    const staticAssetsBlock = sw.match(/const STATIC_ASSETS = \[([\s\S]*?)\];/)?.[1] ?? "";

    expect(sw).toContain("const SW_VERSION = '2.2.0'");
    expect(staticAssetsBlock).not.toContain("/images/logo-icon.png");
    expect(staticAssetsBlock).toContain("/icon-192x192.png");
    expect(staticAssetsBlock).toContain("/icon-512x512.png");
    expect(sw).toContain("staleWhileRevalidate(request, CACHE_NAMES.images)");
  });
});