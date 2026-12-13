import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

function tsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

describe("fetchpriority no React 18", () => {
  it("nenhum JSX usa a prop camelCase que o React 18 nao reconhece", () => {
    // React 18.3: fetchPriority em <img> gera aviso no console
    // ("does not recognize the prop ... spell it as lowercase").
    // A forma minuscula e o atributo HTML real e passa sem aviso.
    const offenders = tsxFiles(path.join(ROOT, "src")).filter((file) =>
      /\bfetchPriority\s*=/.test(fs.readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("heroes mantem prioridade alta na forma minuscula, com tipo declarado", () => {
    for (const page of [
      "src/app/components/territorial/TerritorialModuleHero.tsx",
      "src/app/pages/PreLaunchLandingPage.tsx",
    ]) {
      expect(read(page)).toContain('fetchpriority="high"');
    }
    expect(read("src/react-fetchpriority.d.ts")).toContain("fetchpriority?:");
  });
});
