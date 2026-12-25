/**
 * Onda 319B — mobilidade2 (admin/motoristas: total de corridas honesto)
 *
 * O card "Corridas" do admin afirmava a soma crua de `total_rides`, mas a
 * linha do servidor só é validada em profile_id/created_at antes de virar
 * DriverRequest: NaN, negativo, fracionário ou string ("12" concatenava na
 * soma) viravam número exibido como fato. Sem prova de cada parcela, o
 * total é desconhecido (null -> "—"), nunca um número inventado.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdminMotoristasStatsSection } from "../../sections/AdminMotoristasStatsSection";
import type { DriverRequest } from "../../sections/types";
import { calculateDriverStats } from "../statsCalculator";

function driver(totalRides: unknown, patch: Partial<DriverRequest> = {}): DriverRequest {
  return {
    id: "d1",
    profile_id: "d1",
    name: "Motorista",
    is_online: false,
    rating: 0,
    total_rides: totalRides as number,
    created_at: "2026-01-01T00:00:00.000Z",
    verification_status: "verified",
    is_suspended: false,
    ...patch,
  };
}

describe("calculateDriverStats — totalRides fail-closed", () => {
  it("soma parcelas inteiras >= 0 provadas", () => {
    expect(calculateDriverStats([driver(3), driver(0), driver(7)]).totalRides).toBe(10);
  });

  it("lista vazia prova total zero", () => {
    expect(calculateDriverStats([]).totalRides).toBe(0);
  });

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["negativo", -3],
    ["fracionário", 2.5],
    ["string numérica", "12"],
    ["null", null],
    ["undefined", undefined],
    ["boolean", true],
  ])("parcela %s torna o total desconhecido, não um número", (_label, value) => {
    expect(calculateDriverStats([driver(5), driver(value)]).totalRides).toBeNull();
  });

  it("parcela inválida não contamina as demais contagens", () => {
    const stats = calculateDriverStats([
      driver(Number.NaN, { verification_status: "pending", is_online: true }),
      driver(4),
    ]);
    expect(stats).toMatchObject({ total: 2, pending: 1, approved: 1, online: 1 });
    expect(stats.totalRides).toBeNull();
  });
});

describe("AdminMotoristasStatsSection — total desconhecido", () => {
  it("exibe — em vez de NaN/número quando totalRides é null", () => {
    render(
      <AdminMotoristasStatsSection
        stats={{ total: 2, pending: 1, approved: 1, online: 0, totalRides: null }}
      />,
    );
    expect(screen.getByText("Corridas")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByText("NaN")).toBeNull();
  });

  it("exibe o total provado", () => {
    render(
      <AdminMotoristasStatsSection
        stats={{ total: 2, pending: 0, approved: 2, online: 1, totalRides: 42 }}
      />,
    );
    expect(screen.getByText("42")).toBeTruthy();
  });
});
