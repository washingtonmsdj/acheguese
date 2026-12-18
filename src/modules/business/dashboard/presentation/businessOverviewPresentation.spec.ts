import { describe, expect, it } from "vitest";
import {
  formatOverviewDaySchedule,
  formatOverviewRating,
  resolveOverviewAddress,
} from "./businessOverviewPresentation";

describe("formatOverviewRating", () => {
  it("mostra nota e contagem quando ambas são válidas", () => {
    expect(formatOverviewRating(4.5, 12)).toBe("4,5 · 12");
  });

  it("não nega avaliações existentes quando a média é inválida", () => {
    expect(formatOverviewRating(0, 3)).toBe("3 avaliações");
    expect(formatOverviewRating(Number.NaN, 1)).toBe("1 avaliação");
    expect(formatOverviewRating(7, 2)).toBe("2 avaliações");
  });

  it("só afirma ausência com contagem zero válida", () => {
    expect(formatOverviewRating(0, 0)).toBe("Sem avaliações");
    expect(formatOverviewRating(4, Number.NaN)).toBe("Indisponível");
    expect(formatOverviewRating(4, -1)).toBe("Indisponível");
    expect(formatOverviewRating(4, 1.5)).toBe("Indisponível");
  });
});

describe("formatOverviewDaySchedule", () => {
  it("aceita fechado e intervalo válido, inclusive virando a noite", () => {
    expect(formatOverviewDaySchedule({ closed: true, open: "", close: "" })).toBe("Fechado");
    expect(formatOverviewDaySchedule({ open: "08:00", close: "18:00" })).toBe("08:00–18:00");
    expect(formatOverviewDaySchedule({ open: "18:00", close: "02:00" })).toBe("18:00–02:00");
  });

  it("não afirma horário incompleto ou impossível", () => {
    expect(formatOverviewDaySchedule(undefined)).toBeNull();
    expect(formatOverviewDaySchedule({ open: "08:00", close: "" })).toBeNull();
    expect(formatOverviewDaySchedule({ open: "25:99", close: "18:00" })).toBeNull();
    expect(formatOverviewDaySchedule({ open: "08:00", close: "08:00" })).toBeNull();
  });
});

describe("resolveOverviewAddress", () => {
  it("prefere o endereço direto sem espaços sobrando", () => {
    expect(
      resolveOverviewAddress({
        business_address: "  Rua A, 10 ",
        address: { street: "Rua B", number: "20" },
      }),
    ).toBe("Rua A, 10");
  });

  it("usa rua e número do endereço estruturado", () => {
    expect(
      resolveOverviewAddress({
        business_address: "   ",
        address: { street: "Rua B", number: "20" },
      }),
    ).toBe("Rua B, 20");
    expect(resolveOverviewAddress({ address: { street: "Rua B" } })).toBe("Rua B");
  });

  it("retorna null sem endereço aproveitável", () => {
    expect(resolveOverviewAddress({})).toBeNull();
    expect(resolveOverviewAddress({ business_address: " ", address: { street: null } })).toBeNull();
  });
});
