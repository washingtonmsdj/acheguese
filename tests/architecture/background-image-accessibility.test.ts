import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Background-image accessibility contract.
 *
 * A CSS background has no text alternative: it is either decorative
 * (meaning already in real text / an <img alt>) and must sit on an
 * aria-hidden layer, or informative and must be an <img> / role="img"
 * with a name instead. Photo backgrounds in this repo are all decorative
 * hero dressing; this guard freezes that inventory so a new one cannot
 * land unclassified, and checks the forced-colors fallback for the two
 * heroes whose photo lives in a stylesheet (text over a stripped photo
 * must fall back to system colors, not on-image white).
 */

const read = (path: string) => readFileSync(path, "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

// Inline style={{ backgroundImage: `url(...)` }} photo sites, all decorative.
const DECORATIVE_INLINE_PHOTO_BACKGROUNDS = [
  "src/core/community-feed/components/CommunityOverviewSurface.tsx",
  "src/modules/business/pages/CriarEmpresaPage.tsx",
  "src/modules/classifieds/sections/ClassifiedsHeroSection.tsx",
];

// Stylesheet photo backgrounds: header/hero carries the real text, so the
// photo cannot be aria-hidden away; forced-colors must restyle instead.
const STYLESHEET_PHOTO_BACKGROUNDS = [
  "src/modules/business/company/pages/TerritoryBusinessDetail.css",
  "src/modules/business/pages/CriarEmpresaPage.css",
];

describe("background-image accessibility", () => {
  it("freezes the inline photo-background inventory", () => {
    const found = walk("src")
      .filter((path) => /backgroundImage:\s*`[^`]*url\(/.test(read(path)))
      .map((path) => path.split(sep).join("/"))
      .sort();
    expect(found).toEqual([...DECORATIVE_INLINE_PHOTO_BACKGROUNDS].sort());
  });

  it("keeps every inline photo background on an aria-hidden layer", () => {
    for (const path of DECORATIVE_INLINE_PHOTO_BACKGROUNDS) {
      expect(read(path), path).toContain('aria-hidden="true"');
    }
    // The community hero photo must not go back on the <section> itself:
    // aria-hidden there would hide the heading and stats with it.
    const community = read(DECORATIVE_INLINE_PHOTO_BACKGROUNDS[0]);
    expect(community).not.toMatch(/<section[^>]*style=\{\{[^}]*backgroundImage/);
  });

  it("gives stylesheet photo heroes a forced-colors fallback", () => {
    for (const path of STYLESHEET_PHOTO_BACKGROUNDS) {
      const css = read(path);
      expect(css, path).toMatch(/url\(['"]?\//);
      expect(css, path).toContain("@media (forced-colors: active)");
      expect(css, path).toContain("background: Canvas");
      expect(css, path).toContain("color: CanvasText");
    }
  });

  it("marks decorative pattern backgrounds aria-hidden", () => {
    for (const path of [
      "src/modules/communication-territorial/sections/HeroSection.tsx",
      "src/modules/communication-territorial/sections/FeaturedMediaSection.tsx",
    ]) {
      expect(read(path), path).toContain('aria-hidden="true"');
    }
  });
});
