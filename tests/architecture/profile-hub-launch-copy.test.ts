import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

describe("profile hub launch copy", () => {
  const source = read("src/core/profiles/hooks/useProfileHub.ts");

  it("does not advertise Billing in business onboarding while billing is paused", () => {
    // A copy de billing/verticalização foi removida (não apenas gated):
    // o onboarding só promete empresa e dashboard.
    expect(source).toContain(
      "Este perfil já pode entrar no fluxo de empresa e dashboard.",
    );
    expect(source.toLowerCase()).not.toContain("billing");
    expect(source).not.toContain("verticalização");
  });

  it("keeps business onboarding behind its canonical gate", () => {
    expect(source).toContain("const showBusinessOnboarding =");
    expect(source).toContain("showBusinessOnboarding,");
  });
});
