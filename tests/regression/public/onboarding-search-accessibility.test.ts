import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/pages/OnboardingPage.tsx", "utf8");

describe("onboarding search accessibility", () => {
  it("keeps the neighborhood search at a 44px target with a label", () => {
    expect(page).toContain('aria-label="Buscar bairro"');
    expect(page).toContain("h-11 min-h-11 w-full rounded-full");
    expect(page).not.toContain("h-10 w-full rounded-full");
  });
});
