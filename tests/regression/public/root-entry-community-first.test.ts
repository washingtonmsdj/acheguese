import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

describe("root business discovery MVP entry", () => {
  it("keeps the launch entry authoritative", () => {
    const source = read("src/app/routes/RootRouteEntry.tsx");
    expect(source).toContain('import("@/app/pages/NordesteHomePage")');
    expect(source).toContain("LazyNordesteHomePage");
    expect(source).not.toContain("<Navigate");
    expect(source).not.toContain("lastTerritoryStore");
    expect(source).not.toContain("useUserTerritory");
  });

  it("keeps lockdown lazy and delegated to launch scope", () => {
    const source = read("src/app/routes/RootRouteEntry.tsx");
    expect(source).toContain(
      'import { PRELAUNCH_LOCKDOWN_ENABLED } from "@/app/config/releaseMode";',
    );
    expect(source).toContain("PRELAUNCH_LOCKDOWN_ENABLED\n    ? LazyPreLaunchLandingPage");
    expect(source).not.toContain("VITE_PRELAUNCH_LOCKDOWN");
    expect(source).toContain('import("@/app/pages/PreLaunchLandingPage")');
  });

  it("keeps every route inside the unified routed runtime", () => {
    // Merge PC x VM (13/12/2026): a raiz enxuta fora do Router foi removida
    // porque o portal do Nordeste usa Link/useNavigate; AppRuntime so monta
    // o runtime roteado, e os providers vivem no FullAppRuntimeShell.
    const runtime = read("src/app/components/AppRuntime.tsx");
    expect(runtime).toContain('import("@/app/components/RoutedAppRuntime")');
    expect(runtime).toContain("<RoutedAppRuntime />");
    expect(runtime).not.toContain("RootRouteEntry");
    expect(runtime).not.toContain("LeanPublicRoot");
    expect(runtime).not.toContain('from "react-router-dom"');
    expect(runtime).not.toContain("BrowserRouter");
    expect(runtime).not.toContain("SessionProvider");
    expect(runtime).not.toContain("QueryClientProvider");
  });

  it("does not warm MapLibre globally from main", () => {
    const main = read("src/main.tsx");
    expect(main).not.toContain('from "maplibre-gl"');
    expect(main).not.toContain("maplibreWorkerRuntime");
  });

});
