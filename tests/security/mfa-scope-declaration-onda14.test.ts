import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const page = readFileSync(
  join(root, "src/modules/profile/pages/ContaSegurancaPage.tsx"),
  "utf8",
);
const hook = readFileSync(join(root, "src/core/auth/hooks/useMFA.ts"), "utf8");
const policy = readFileSync(
  join(root, "supabase/functions/_shared/mfaPolicy.ts"),
  "utf8",
);

// Fase 1 (onda 14): a UI declara o escopo real do MFA. O enforcement
// server-side é só admin/super_admin (mfaPolicy); não há desafio AAL2 no
// login comum. A copy não pode prometer o que o servidor não impõe.
describe("MFA scope declaration (fase 1)", () => {
  it("server policy remains admin-only, which is what the copy declares", () => {
    expect(policy).toContain('reason: "not_enforced"');
    expect(policy).toContain("if (!adminRole)");
  });

  it("declares administrative scope and that common-login challenge is inactive", () => {
    // SSOT: a declaração vive numa constante única, reusada nas superfícies.
    expect(page).toContain("const MFA_SCOPE_NOTE =");
    expect(page).toContain(
      "Hoje o código é exigido nas ações administrativas; o desafio no login comum ainda não está ativo.",
    );
    expect(page.split("{MFA_SCOPE_NOTE}").length - 1).toBeGreaterThanOrEqual(2);
  });

  it("does not promise a login challenge the server does not enforce", () => {
    expect(page).not.toContain("para confirmar novos acessos");
    expect(page).not.toContain("para confirmar seu acesso");
    expect(page).not.toContain("Novos acessos deixarão de exigir");
  });

  it("consumes the requirement signal only when resolved (unknown is not a verdict)", () => {
    expect(page).toContain("isMFARequirementResolved && isMFARequired");
    expect(page).toContain(
      "Esta conta precisa concluir esta proteção para realizar ações administrativas.",
    );
    // Default fail-closed do hook é contrato G42; o consumo é que exige resolved.
    expect(hook).toContain("isMFARequired: requirement?.required ?? true");
  });
});
