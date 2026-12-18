import { describe, expect, it } from "vitest";
import { createAlertSchema, updateAlertSchema } from "./alertSchema";

const VALID_ALERT = {
  category: "risco_na_via",
  location_id: "11111111-1111-4111-8111-111111111111",
  seen_personally: true,
  started_at_approx: "just_now",
  is_happening_now: true,
  still_risky: true,
  confirm_real: true,
  confirm_no_ops: true,
  confirm_consequences: true,
} as const;

function parseDescription(description: string) {
  return createAlertSchema.safeParse({ ...VALID_ALERT, description });
}

describe("alertSchema — termos bloqueados sem acento (onda 312B)", () => {
  it("bloqueia 'policia' sem acento, como já bloqueia 'polícia'", () => {
    expect(
      parseDescription("policia na rua abordando moradores agora mesmo").success,
    ).toBe(false);
    expect(
      parseDescription("polícia na rua abordando moradores agora mesmo").success,
    ).toBe(false);
  });

  it("bloqueia 'fiscalizacao' e 'operacao' sem acento", () => {
    expect(
      parseDescription("fiscalizacao montada na esquina da praca agora").success,
    ).toBe(false);
    expect(
      parseDescription("operacao acontecendo na rua principal do bairro").success,
    ).toBe(false);
  });

  it("bloqueia termo sem acento também na edição do alerta", () => {
    expect(
      updateAlertSchema.safeParse({
        description: "guarnicao posicionada perto da entrada do bairro",
      }).success,
    ).toBe(false);
  });

  it("descrição limpa continua passando", () => {
    expect(
      parseDescription("arvore caida bloqueando a rua principal do bairro").success,
    ).toBe(true);
  });
});
