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
});