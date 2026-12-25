import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("public root font source boundary", () => {
  it("keeps Google Fonts out of source CSS and PostCSS cleanup", () => {
    const globalCss = read("src/index.css");
    const postcss = read("postcss.config.cjs");

    expect(globalCss).not.toContain("fonts.googleapis.com");
    expect(globalCss).not.toMatch(/@import\s+(?:url\()?['\"]?https?:\/\//i);
    expect(postcss).not.toContain("stripDuplicateGoogleFontImport");
    expect(postcss).not.toContain("strip-duplicate-google-font-import");
    expect(postcss).not.toContain("fonts.googleapis.com");
  });

  it("keeps every font on our own origin", () => {
    const html = read("index.html");
    const main = read("src/main.tsx");

    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(main).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(
      fs.statSync(path.join(ROOT, "src/styles/fonts/figtree-latin.woff2")).size,
    ).toBeLessThan(60_000);
    expect(main).not.toContain("DEFAULT_TILE_STYLE");
    expect(main).not.toContain("OPENFREEMAP_TILEJSON_URL");
  });
});
