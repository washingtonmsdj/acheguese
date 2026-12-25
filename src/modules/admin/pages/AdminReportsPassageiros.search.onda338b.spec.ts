import { describe, expect, it } from "vitest";
import { matchesRideReportSearch } from "./AdminReportsPassageiros.search";

const report = {
  title: "Motorista avançou o sinal",
  description: "Passageira relatou direção perigosa na Avenida São Cristóvão",
  id: "a1b2c3d4-0000-4000-8000-000000000001",
};
const label = "Seguranca";

describe("matchesRideReportSearch (onda338b)", () => {
  it("acha sem acento e com multi-termo entre campos, em qualquer ordem", () => {
    expect(matchesRideReportSearch(report, label, "sinal sao cristovao")).toBe(true);
    expect(matchesRideReportSearch(report, label, "perigosa motorista")).toBe(true);
    expect(matchesRideReportSearch(report, label, "DIREÇÃO")).toBe(true);
  });

  it("rótulo do tipo exibido no card é pesquisável", () => {
    expect(matchesRideReportSearch(report, label, "segurança")).toBe(true);
    expect(matchesRideReportSearch(report, label, "seguranca sinal")).toBe(true);
  });

  it("ID continua pesquisável, inclusive combinado com texto", () => {
    expect(matchesRideReportSearch(report, label, "a1b2c3d4")).toBe(true);
    expect(matchesRideReportSearch(report, label, "a1b2c3d4 sinal")).toBe(true);
  });

  it("termo ausente não casa (AND, não OR)", () => {
    expect(matchesRideReportSearch(report, label, "sinal inexistente")).toBe(false);
    expect(matchesRideReportSearch(report, label, "cobrança")).toBe(false);
  });

  it("sem termo não filtra; impesquisável não lista tudo; campos nulos tolerados", () => {
    expect(matchesRideReportSearch(report, label, "")).toBe(true);
    expect(matchesRideReportSearch(report, label, "   ")).toBe(true);
    expect(matchesRideReportSearch(report, label, "%%%")).toBe(false);
    expect(matchesRideReportSearch(report, label, "___")).toBe(false);
    expect(
      matchesRideReportSearch({ title: null, description: null, id: null }, null, "sinal"),
    ).toBe(false);
    expect(
      matchesRideReportSearch({ title: null, description: null, id: null }, null, ""),
    ).toBe(true);
  });
});
