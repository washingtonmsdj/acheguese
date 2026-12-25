import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appLayout = readFileSync(
  "src/app/components/AppLayoutSidebar.tsx",
  "utf8",
);
const bootstrapLoader = readFileSync(
  "src/app/components/AppBootstrapLoader.tsx",
  "utf8",
);
const breadcrumbs = readFileSync(
  "src/app/components/Breadcrumbs.tsx",
  "utf8",
);
const bottomNav = readFileSync(
  "src/core/navigation/BottomNav.tsx",
  "utf8",
);

describe("global shell visual SSOT", () => {
  it("keeps the global app shell on territorial canvas tokens", () => {
    expect(appLayout).toContain("bg-territory-canvas");
    expect(appLayout).not.toContain("bg-background");
    expect(appLayout).not.toContain("@/app/config/lifecycleRegistry");
  });

  it("keeps bootstrap loading on territorial presentation tokens", () => {
    expect(bootstrapLoader).toContain("bg-territory-canvas");
    expect(bootstrapLoader).toContain("border-territory-brand/30");
    expect(bootstrapLoader).toContain("border-t-territory-brand");
    expect(bootstrapLoader).toContain("text-territory-muted");
    expect(bootstrapLoader).not.toContain("bg-background");
    expect(bootstrapLoader).not.toContain("border-primary");
    expect(bootstrapLoader).not.toContain("text-muted-foreground");
  });

  it("keeps breadcrumbs on territorial text tokens", () => {
    expect(breadcrumbs).toContain("text-territory-muted");
    expect(breadcrumbs).toContain("text-territory-ink");
    expect(breadcrumbs).not.toContain("text-muted-foreground");
    expect(breadcrumbs).not.toContain("text-foreground");
    expect(breadcrumbs).toContain('aria-label="Navegação estrutural"');
    expect(breadcrumbs).toContain('aria-current="page"');
  });

  it("keeps the MVP mobile navigation on territorial visual tokens", () => {
    expect(bottomNav).toContain("border-territory-border");
    expect(bottomNav).toContain("bg-territory-surface");
    expect(bottomNav).toContain("text-territory-brand");
    expect(bottomNav).toContain("text-territory-muted");
    expect(bottomNav).not.toContain("border-border");
    expect(bottomNav).not.toContain("bg-card");
    expect(bottomNav).not.toContain("text-primary");
    expect(bottomNav).not.toContain("text-muted-foreground");
    expect(bottomNav).not.toContain("rgba(");
    expect(bottomNav).toContain('aria-label="Navegação principal mobile"');
  });

});
