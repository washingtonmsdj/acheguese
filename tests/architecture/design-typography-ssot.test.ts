import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("Achegue-se typography SSOT", () => {
  it("keeps Figtree primitives in global CSS and makes Tailwind consume them", () => {
    const tailwind = read("tailwind.config.ts");
    const globalCss = read("src/index.css");

    expect(globalCss).toContain(
      '--font-sans: "Figtree", Arial, Helvetica, sans-serif;',
    );
    expect(globalCss).toContain("--font-heading: var(--font-sans);");
    expect(tailwind).toContain('sans: ["var(--font-sans)"]');
    expect(tailwind).toContain('display: ["var(--font-heading)"]');
    expect(tailwind).toContain('heading: ["var(--font-heading)"]');
    expect(tailwind).not.toContain("ACHEGUE_SE_FONT_FAMILY");
    expect(tailwind).not.toContain("achegueSeTypographyTokens");
    expect(tailwind).not.toContain("addBase");

    expect(globalCss).toContain("font-family: var(--font-heading);");
  });

  it("serves the real variable font from our own origin", () => {
    const html = read("index.html");
    const globalCss = read("src/index.css");

    expect(globalCss).toContain("font-weight: 300 900;");
    expect(globalCss).toContain('url("./styles/fonts/figtree-latin.woff2")');
    expect(fs.existsSync(path.join(ROOT, "src/styles/fonts/figtree-OFL.txt"))).toBe(true);
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it("keeps living design documentation aligned with the identity font", () => {
    for (const doc of [
      read("docs/04-design/DESIGN-TOKENS.md"),
      read("docs/04-design/ACHEGUE-SE-VISUAL-IDENTITY.md"),
    ]) {
      expect(doc).toContain("Figtree");
      expect(doc).not.toContain("Plus Jakarta Sans");
    }
  });
});
