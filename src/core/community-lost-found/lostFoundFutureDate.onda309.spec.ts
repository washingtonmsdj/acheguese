import { describe, expect, it } from "vitest";
import { NovoAchadoPerdidoSchema } from "@/shared/validation/schemas/lostfound.schema";
import { sanitizeLostFoundDate } from "./lostFoundWriteGate";

const base = {
  tipo: "perdido" as const,
  category: "chaves" as const,
  titulo: "Chaves do portao",
};

describe("Achados & Perdidos: data do ocorrido nao pode ser futura", () => {
  it("schema do formulario recusa data futura", () => {
    const result = NovoAchadoPerdidoSchema.safeParse({
      ...base,
      dateOcorrido: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    expect(result.success).toBe(false);
  });

  it("schema do formulario aceita hoje", () => {
    const result = NovoAchadoPerdidoSchema.safeParse({
      ...base,
      dateOcorrido: new Date(),
    });
    expect(result.success).toBe(true);
  });

  it("portao de escrita recusa data futura", () => {
    expect(() => sanitizeLostFoundDate("2999-01-01")).toThrow(
      "Data do achado/perdido inválida.",
    );
  });

  it("portao de escrita aceita data passada valida", () => {
    expect(sanitizeLostFoundDate("2026-01-02")).toBe("2026-01-02");
  });
});
