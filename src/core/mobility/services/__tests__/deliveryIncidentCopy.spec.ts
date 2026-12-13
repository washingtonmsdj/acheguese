import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const hook = readProjectFile(
  "src/modules/mobility/delivery/hooks/useOrderDelivery.ts",
);

function countOccurrences(source: string, needle: string): number {
  return source.split(needle).length - 1;
}

// As 5 copias visiveis de ocorrencia do hook, na forma acentuada consagrada
// como fonte da verdade pelo rotulo do BoardingPointsPanel (onda 19).
const ACCENTED_MESSAGES = [
  '"Erro ao buscar ocorrências."',
  '"Ocorrência registrada."',
  '"Falha ao registrar ocorrência."',
  '"Ocorrência resolvida."',
  '"Falha ao resolver ocorrência."',
];

describe("entregas: ortografia de ocorrencias no useOrderDelivery (mobilidade-entregas-20)", () => {
  it("as 5 mensagens visiveis usam a forma acentuada, exatamente uma vez cada", () => {
    for (const message of ACCENTED_MESSAGES) {
      expect(countOccurrences(hook, message)).toBe(1);
    }
  });

  it("nenhuma forma sem acento de ocorrencia resta no hook (qualquer caixa)", () => {
    // Remove primeiro as formas acentuadas legitimas; o que sobrar nao pode
    // conter "ocorrencia" sem acento em nenhuma caixa.
    const withoutAccented = hook
      .replaceAll("ocorrências", "")
      .replaceAll("Ocorrência", "")
      .replaceAll("ocorrência", "");
    expect(/ocorrencia/i.test(withoutAccented)).toBe(false);
  });

  it("as mensagens seguem ligadas aos mesmos pontos do hook (erro da consulta e toasts das mutacoes)", () => {
    expect(hook).toContain(
      'throw new Error(result.error || "Erro ao buscar ocorrências.")',
    );
    expect(countOccurrences(hook, 'successMessage: "Ocorrência registrada."')).toBe(1);
    expect(countOccurrences(hook, 'errorMessage: "Falha ao registrar ocorrência."')).toBe(1);
    expect(countOccurrences(hook, 'successMessage: "Ocorrência resolvida."')).toBe(1);
    expect(countOccurrences(hook, 'errorMessage: "Falha ao resolver ocorrência."')).toBe(1);
  });
});
