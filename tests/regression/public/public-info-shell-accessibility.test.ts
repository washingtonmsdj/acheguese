import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");

describe("public info shell accessibility", () => {
  it("keeps the shared shell readable, with 44px targets and safe area", () => {
    const styles = read("src/app/components/public/PublicInfoPageShell.css");
    const heights = [...styles.matchAll(/min-height:\s*([\d.]+)rem/g)].map(
      (match) => Number(match[1]) * 16,
    );

    expect(heights.length).toBeGreaterThanOrEqual(4);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
    expect(styles).toContain("env(safe-area-inset-bottom)");
    expect(styles).not.toContain("text-overflow: ellipsis");
  });

  it("pairs the action colour with its own text colour on the entry pages", () => {
    for (const page of [
      "src/app/pages/LoginPage.tsx",
      "src/app/features/onboarding/pages/AceiteTermosPage.tsx",
      "src/app/features/onboarding/pages/CadastroPage.tsx",
      "src/app/features/onboarding/pages/CadastroConfirmacaoPage.tsx",
      "src/app/features/onboarding/pages/CadastroPrimeiroAcessoPage.tsx",
    ]) {
      const source = read(page);
      expect(source, page).toContain("bg-territory-brand");
      expect(source, page).toContain("text-territory-on-brand");
      expect(source, page).not.toMatch(/bg-territory-brand[^"]*text-territory-ink/);
    }
  });
});
