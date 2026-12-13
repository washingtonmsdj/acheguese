import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getFriendlyErrorMessage } from "./friendlyError";

/**
 * Trava da onda erros-3: empresas/comércio e demais módulos não exibem
 * erro cru em toast/descrição/JSX. A barreira é na exibição
 * (getFriendlyErrorMessage); throw/return interno de serviço continua
 * cru de propósito — diagnóstico e casamento de mensagem dependem dele,
 * e quem exibe é que traduz.
 */
const ROOTS = ["src/app", "src/core", "src/modules", "src/shared"];
const ALLOWLIST = new Set([
  // Validação de formulário (zod) já é PT-BR do próprio código.
  "src/modules/communication-territorial/pages/CommunicationRequestPage.tsx",
  "src/shared/hooks/useValidatedForm.ts",
]);
const RAW =
  /toast\.(?:error|warning)\([^)]*\.message|description:\s*\w*[Ee]rror\w*\.message|\{error\.message\}/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)
      ? [path]
      : [];
  });
}

describe("empresas/módulos sem erro cru na tela", () => {
  it("nenhum toast/descrição/JSX usa .message direto fora de serviço", () => {
    const offenders = ROOTS.flatMap(walk)
      .filter((path) => !ALLOWLIST.has(path))
      .filter(
        (path) =>
          !path.includes("/services/") && !path.includes("/repositories/"),
      )
      .filter((path) => RAW.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("erro de empresa/comércio vira PT-BR acionável", () => {
    expect(
      getFriendlyErrorMessage(
        { message: 'duplicate key value violates unique constraint "businesses_slug_key"', code: "23505" },
        "Erro ao criar empresa",
      ),
    ).toBe("Isso já existe. Confira os dados e tente novamente.");
    expect(
      getFriendlyErrorMessage(new Error("Failed to fetch"), "Erro ao atualizar empresa"),
    ).toContain("Sem conexão");
    expect(
      getFriendlyErrorMessage(new Error("new row violates row-level security policy"), "Erro ao criar empresa"),
    ).toContain("permissão");
    // Regra de negócio PT-BR preservada (ex.: resultado incerto do broker).
    expect(
      getFriendlyErrorMessage(new Error("Cadastro aguardando confirmação do servidor.")),
    ).toBe("Cadastro aguardando confirmação do servidor.");
  });
});
