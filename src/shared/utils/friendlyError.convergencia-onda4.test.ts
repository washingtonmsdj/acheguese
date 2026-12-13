import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getFriendlyErrorMessage } from "./friendlyError";

/**
 * Trava da onda erros-4: uma barreira só. Nenhum wrapper local
 * getErrorMessage/toErrorMessage/errorMessage devolvendo .message cru,
 * e nenhum setError com fallback em inglês ou result.error cru.
 * Exceção: OrderDeliverySSOTService mantém toErrorMessage só pelo
 * caso especial PGRST203, delegando o resto ao util único.
 */
const ROOTS = ["src/app", "src/core", "src/modules", "src/shared"];
const WRAPPER =
  /function\s+(?:getErrorMessage|toErrorMessage|errorMessage)\s*\(|const\s+(?:getErrorMessage|toErrorMessage|errorMessage)\s*=\s*\(/;
const SET_ERROR_RAW =
  /setError\(\s*(?:result\.error\b|['"](?:Failed|Profile not found|Driver profile))/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)
      ? [path]
      : [];
  });
}

describe("convergência onda4 — util único de erro amigável", () => {
  it("nenhum wrapper local de mensagem de erro fora do caso PGRST203", () => {
    const offenders = ROOTS.flatMap(walk)
      .filter(
        (path) =>
          path !==
          "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
      )
      .filter((path) => WRAPPER.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("nenhum setError com result.error cru ou fallback em inglês", () => {
    const offenders = ROOTS.flatMap(walk)
      .filter((path) => path !== "src/shared/hooks/useValidatedForm.ts")
      .filter((path) => SET_ERROR_RAW.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("result.error string técnica vira PT-BR, PT preservado", () => {
    expect(
      getFriendlyErrorMessage(
        "duplicate key value violates unique constraint",
        "Não foi possível salvar.",
      ),
    ).toContain("já existe");
    expect(getFriendlyErrorMessage("Perfil não encontrado.")).toBe(
      "Perfil não encontrado.",
    );
    expect(getFriendlyErrorMessage(undefined, "Falha ao carregar.")).toBe(
      "Falha ao carregar.",
    );
  });
});
