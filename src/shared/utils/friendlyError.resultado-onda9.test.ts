import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getFriendlyErrorMessage } from "./friendlyError";

/**
 * Trava da onda erros-9: serviço que retorna { data, error: string } entrega
 * a mensagem crua do provedor (error.message) — quem exibe esse retorno em
 * toast/description passa por getFriendlyErrorMessage, preservando o
 * fallback PT-BR do contexto. `throw new Error(result.error)` continua
 * permitido: é propagação interna e a exibição final já passa pela
 * barreira (ondas 1-8). Validação de domínio (validation.error, já PT-BR
 * do próprio código) fica fora da classe.
 */
const RAW_RESULT_DISPLAY =
  /toast\.(?:error|warning|info)\(\s*result\.error\b|description:\s*result\.error\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(entry)) return [];
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry)) return [];
    return [path];
  });
}

describe("resultado onda9 — result.error cru nunca em toast/description", () => {
  it("nenhum arquivo exibe result.error sem a barreira", () => {
    const offenders = sourceFiles("src").filter((path) =>
      RAW_RESULT_DISPLAY.test(readFileSync(path, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("mensagem técnica do retorno vira fallback do contexto", () => {
    expect(
      getFriendlyErrorMessage(
        'duplicate key value violates unique constraint "x"',
        "Erro ao criar corrida",
      ),
    ).toBe("Isso já existe. Confira os dados e tente novamente.");
    expect(
      getFriendlyErrorMessage("Unknown analytics error", "Erro ao carregar métricas."),
    ).toBe("Erro ao carregar métricas.");
  });

  it("regra de negócio PT-BR do retorno é preservada", () => {
    expect(
      getFriendlyErrorMessage(
        "Perfil salvo, mas o cardapio inicial nao foi preparado. Salve novamente para concluir.",
      ),
    ).toContain("Salve novamente");
    expect(getFriendlyErrorMessage("Seu plano não permite categorias no cardápio.")).toBe(
      "Seu plano não permite categorias no cardápio.",
    );
  });
});
