import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("territory entry map runtime preload", () => {
  it("preloads the adapter runtime selected by the map's capabilities", () => {
    const preload = read(
      "src/core/maps/components/v3/MapLibreAdapterPreload.ts",
    );
    const adapter = read("src/core/maps/components/v3/MapLibreAdapter.tsx");
    const territoryRuntime = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );

    expect(preload).toContain(
      'return preloadAdapterRuntime(import("./MapLibreAdapterRuntime"))',
    );
    expect(preload).toContain(
      'return preloadAdapterRuntime(import("./MapLibrePassiveRuntime"))',
    );
    expect(adapter).toContain("props.interactive === false");
    expect(adapter).toContain("LazyFullMapLibreRuntime");
    expect(territoryRuntime).toContain("markers={renderedMarkers}");
    expect(territoryRuntime).toMatch(/\binteractive\b/);
  });

  it("uses the full runtime preload for the interactive territory preview", () => {
    const entryMap = read(
      "src/app/components/territory-vivo/TerritoryEntryMap.tsx",
    );

    expect(entryMap).toContain("preloadFullMapLibreAdapterRuntime");
    expect(entryMap).not.toContain("preloadPassiveMapLibreAdapterRuntime");
  });
});
