import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");

describe("public info shell accessibility", () => {
  it("keeps internal page titles readable and touch targets at least 44px", () => {
    const shell = read("src/app/components/public/PublicInfoPageShell.tsx");
    const about = read("src/app/pages/AboutPage.tsx");
    const contact = read("src/app/pages/ContactPage.tsx");
    const terms = read("src/app/pages/TermosPage.tsx");
    const privacy = read("src/app/pages/PrivacidadePage.tsx");
    const dpo = read("src/app/pages/DPOContactPage.tsx");

    expect(shell).not.toContain("truncate text-xl");
    expect(shell).toContain("text-balance break-words");
    expect(shell).toContain("h-11 w-11");
    expect(shell).toContain("env(safe-area-inset-top)");
    expect(shell).toContain("env(safe-area-inset-bottom)");
    expect(about.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(3);
    expect(contact.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(4);
    expect(contact).not.toContain("inline-flex break-all inline-flex");
    expect(terms.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(3);
    expect(privacy.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(3);
    expect(dpo.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(4);
    expect(terms.match(/focus-visible:ring-territory-brand/g)?.length).toBeGreaterThanOrEqual(3);
    expect(privacy.match(/focus-visible:ring-territory-brand/g)?.length).toBeGreaterThanOrEqual(3);
    expect(dpo.match(/focus-visible:ring-territory-brand/g)?.length).toBeGreaterThanOrEqual(5);
    expect(dpo).toContain("bg-territory-sun text-territory-sun-ink");
    expect(read("src/index.css")).toContain("--territory-sun-ink: var(--brand-text)");
    const sunCtaPages = [
      read("src/app/pages/LoginPage.tsx"),
      read("src/app/features/onboarding/pages/AceiteTermosPage.tsx"),
      read("src/app/features/onboarding/pages/CadastroPage.tsx"),
      read("src/app/features/onboarding/pages/CadastroConfirmacaoPage.tsx"),
      read("src/app/features/onboarding/pages/CadastroPrimeiroAcessoPage.tsx"),
    ];
    for (const page of sunCtaPages) {
      expect(page).toContain("bg-territory-sun");
      expect(page).toContain("text-territory-sun-ink");
      expect(page).not.toMatch(/bg-territory-sun[^"]*text-territory-ink(?!-)/);
    }
    expect(dpo).not.toContain('className="text-territory-brand underline-offset-4 hover:underline"');
  });
});
