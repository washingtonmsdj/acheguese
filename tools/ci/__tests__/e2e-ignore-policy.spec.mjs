import { describe, expect, it } from "vitest";
import { activeE2eIgnorePatterns, e2eIgnorePolicy } from "../e2e-ignore-policy.mjs";

// Sem env: lifecycle autenticado fora (2) + mutantes fora (8) = 10 ativos.
// É o estado "verde pode ser não-rodou" que o summary passa a declarar.
describe("e2e ignore policy", () => {
  it("sem flags/alvo: 10 padrões ativos, todos com motivo sem valor de env", () => {
    const policy = e2eIgnorePolicy({});
    expect(policy).toHaveLength(10);
    expect(policy.every((entry) => entry.active)).toBe(true);
    expect(policy.every((entry) => entry.reason.length > 0)).toBe(true);
    expect(activeE2eIgnorePatterns({})).toHaveLength(10);
  });

  it("flags lifecycle ligadas desativam só os 2 padrões lifecycle", () => {
    const env = {
      E2E_BUSINESS_LIFECYCLE_AUTHENTICATED: "true",
      E2E_EDUCATION_LIFECYCLE_AUTHENTICATED: "true",
    };
    const policy = e2eIgnorePolicy(env);
    expect(policy.filter((e) => e.active)).toHaveLength(8);
    expect(policy.filter((e) => !e.active).map((e) => e.id)).toEqual([
      "business-lifecycle-authenticated",
      "education-lifecycle-authenticated",
    ]);
  });

  it("alvo loopback seguro desativa os 8 mutantes e declara só o kind", () => {
    const policy = e2eIgnorePolicy({ VITE_SUPABASE_URL: "http://127.0.0.1:54321" });
    const mutating = policy.filter((e) => e.id.startsWith("mutating:"));
    expect(mutating).toHaveLength(8);
    expect(mutating.every((e) => !e.active)).toBe(true);
    expect(mutating[0].reason).toContain("kind=local");
    expect(mutating[0].reason).not.toContain("127.0.0.1");
  });

  it("padrões casam os mesmos caminhos do config anterior", () => {
    const patterns = activeE2eIgnorePatterns({});
    const matches = (path) => patterns.some((pattern) => pattern.test(path));
    expect(matches("tests/e2e/gastronomy-operational.spec.ts")).toBe(true);
    expect(matches("tests/e2e/education/education-public.spec.ts")).toBe(true);
    expect(matches("tests/e2e/business-lifecycle-authenticated.spec.ts")).toBe(true);
    expect(matches("tests/e2e/territory-home-operational.spec.ts")).toBe(false);
    expect(matches("tests/e2e/launch-scope-public.spec.ts")).toBe(false);
  });
});
