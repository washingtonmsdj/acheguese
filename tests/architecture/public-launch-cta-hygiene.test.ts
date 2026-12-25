import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PUBLIC_SEARCH_PAGES = [
  "src/modules/professionals/services/pages/ServicosLandingPage.tsx",
] as const;

describe("public launch CTA hygiene", () => {
  it("does not ship no-op click handlers on public search surfaces", () => {
    for (const path of PUBLIC_SEARCH_PAGES) {
      const source = readFileSync(path, "utf8");
      expect(source, path).not.toContain("onClick: () => {}");
      expect(source, path).toContain("onSubmit: handleHeroSearch");
      expect(source, path).toContain("onClick: handleHeroSearch");
      expect(source, path).toContain("resultsSectionRef");
    }
  });




});
