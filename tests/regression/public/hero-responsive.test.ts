import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

describe("responsive community hero", () => {
  it("serves a 768w variant to mobile instead of the 1536w original", () => {
    for (const page of ["src/app/pages/NordesteHomePage.tsx", "src/app/pages/ComoFuncionaPage.tsx"]) {
      const src = read(page);
      expect(src).toContain("achegue-se-community-hero-v1-768.webp 768w");
      expect(src).toContain("achegue-se-community-hero-v1.webp 1536w");
      expect(src).toContain('sizes="100vw"');
    }
    const small = fs.statSync(path.join(ROOT, "public/images/home/achegue-se-community-hero-v1-768.webp")).size;
    const full = fs.statSync(path.join(ROOT, "public/images/home/achegue-se-community-hero-v1.webp")).size;
    expect(small).toBeLessThanOrEqual(100_000);
    expect(small).toBeLessThan(full * 0.5);
  });

  it("preloads the home hero responsively and serves territory 768w variants", () => {
    const html = read("index.html");
    expect(html).toContain('rel="preload" as="image" href="/images/home/achegue-se-community-hero-v1-768.webp" media="(max-width: 767px)"');
    expect(html).toContain('rel="preload" as="image" href="/images/home/achegue-se-community-hero-v1.webp" media="(min-width: 768px)"');
    const portal = read("src/app/pages/TerritoryPortalPage.tsx");
    expect(portal).toContain("-768.webp 768w");
    for (const slug of ["salvador", "santa-cruz", "vale-das-pedrinhas", "chapada-do-rio-vermelho", "nordeste-de-amaralina"]) {
      const small = fs.statSync(path.join(ROOT, `public/territory/heroes/${slug}-768.webp`)).size;
      const full = fs.statSync(path.join(ROOT, `public/territory/heroes/${slug}.jpg`)).size;
      expect(small).toBeLessThan(full * 0.75);
    }
  });
});

