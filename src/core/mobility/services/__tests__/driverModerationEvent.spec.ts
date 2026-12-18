import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DRIVER_MODERATION_DECISION_ACTIONS,
  resolveDriverModerationEvent,
  resolveDriverModerationEvents,
  resolveModerationAdminNames,
} from "../driverModerationEvent";

/**
 * Onda45: os dois casts integrais de DriverModerationEventsService
 * (decisoes vigentes + historico) e o cast da hidratacao de nomes
 * nao provavam campo algum. O consumidor le qualquer decisao com
 * action !== "approved" como "rejected", entao acao vazada/suja,
 * linha de outro motorista ou data nao analisavel nao podem nascer
 * como evento; campo projetado sujo vira ausencia, nunca coagido.
 */
describe("evento de moderacao do motorista fail-closed (onda45)", () => {
  const row = {
    id: "evt-1",
    driver_profile_id: "driver-1",
    admin_profile_id: "admin-1",
    action: "approved",
    reason: null,
    metadata: { source: "painel" },
    created_at: "2026-12-01T12:00:00.000Z",
  };

  it("resolve o evento pedido exatamente no contrato projetado", () => {
    expect(resolveDriverModerationEvent(row, ["driver-1"])).toEqual(row);
    const withExtra = resolveDriverModerationEvent(
      { ...row, admin_name: "Injetado", internal_note: "x" },
      ["driver-1"],
    );
    expect(withExtra).toEqual(row);
    expect(withExtra).not.toHaveProperty("admin_name");
    expect(withExtra).not.toHaveProperty("internal_note");
  });

  it("sem identidade provada do motorista pedido nao ha evento", () => {
    expect(resolveDriverModerationEvent(row, ["driver-2"])).toBeNull();
    expect(
      resolveDriverModerationEvent({ ...row, id: 42 }, ["driver-1"]),
    ).toBeNull();
    expect(
      resolveDriverModerationEvent({ ...row, id: "" }, ["driver-1"]),
    ).toBeNull();
    expect(
      resolveDriverModerationEvent(
        { ...row, driver_profile_id: 42 },
        ["42"],
      ),
    ).toBeNull();
    expect(resolveDriverModerationEvent(null, ["driver-1"])).toBeNull();
    expect(resolveDriverModerationEvent("evt-1", ["driver-1"])).toBeNull();
    expect(resolveDriverModerationEvent([row], ["driver-1"])).toBeNull();
  });

  it("acao fora do vocabulario nao nasce; decisao so aceita approved/rejected", () => {
    for (const action of ["banned", "APPROVED", "", 1, null]) {
      expect(
        resolveDriverModerationEvent({ ...row, action }, ["driver-1"]),
      ).toBeNull();
    }
    // Historico aceita o vocabulario inteiro da migration...
    expect(
      resolveDriverModerationEvent(
        { ...row, action: "suspended" },
        ["driver-1"],
      )?.action,
    ).toBe("suspended");
    // ...mas a leitura de decisao vigente nao: suspensao vazada nao
    // pode virar "rejected" no consumidor.
    expect(
      resolveDriverModerationEvent(
        { ...row, action: "suspended" },
        ["driver-1"],
        DRIVER_MODERATION_DECISION_ACTIONS,
      ),
    ).toBeNull();
    expect(
      resolveDriverModerationEvent(
        { ...row, action: "rejected", reason: "documento invalido" },
        ["driver-1"],
        DRIVER_MODERATION_DECISION_ACTIONS,
      )?.action,
    ).toBe("rejected");
  });

  it("created_at nao analisavel nao nasce; campo sujo vira ausencia", () => {
    for (const created_at of ["ontem", "", 1760000000, null]) {
      expect(
        resolveDriverModerationEvent({ ...row, created_at }, ["driver-1"]),
      ).toBeNull();
    }
    expect(
      resolveDriverModerationEvent(
        {
          ...row,
          admin_profile_id: 42,
          reason: { motivo: "x" },
          metadata: ["painel"],
        },
        ["driver-1"],
      ),
    ).toEqual({
      ...row,
      admin_profile_id: null,
      reason: null,
      metadata: {},
    });
    expect(
      resolveDriverModerationEvent(
        { ...row, admin_profile_id: "", metadata: "painel" },
        ["driver-1"],
      ),
    ).toEqual({ ...row, admin_profile_id: null, metadata: {} });
  });

  it("lista filtra linha suja/de outro motorista e nao-array vira vazio", () => {
    const events = resolveDriverModerationEvents(
      [
        row,
        { ...row, id: "evt-2", driver_profile_id: "driver-2" },
        { ...row, id: "evt-3", action: "banned" },
        null,
        "lixo",
      ],
      ["driver-1"],
    );
    expect(events).toEqual([row]);
    expect(resolveDriverModerationEvents(null, ["driver-1"])).toEqual([]);
    expect(resolveDriverModerationEvents(row, ["driver-1"])).toEqual([]);
  });

  it("nomes de admin: so pedido, so string nao-vazia provada", () => {
    const names = resolveModerationAdminNames(
      [
        { id: "admin-1", name: "Maria" },
        { id: "admin-2", name: "Outro" },
        { id: "admin-3", name: { nome: "Sujo" } },
        { id: "admin-4", name: "" },
        { id: 42, name: "Numerico" },
        null,
      ],
      ["admin-1", "admin-3", "admin-4"],
    );
    expect([...names.entries()]).toEqual([["admin-1", "Maria"]]);
    expect(resolveModerationAdminNames(null, ["admin-1"]).size).toBe(0);
  });

  it("fiacao: servico sem cast integral, paginacao pela pagina crua", () => {
    const service = readFileSync(
      "src/core/mobility/services/DriverModerationEventsService.ts",
      "utf8",
    );
    expect(service).not.toContain("as DriverModerationEvent[]");
    expect(service).not.toContain("as Array<{ id: string");
    expect(service).toContain("resolveDriverModerationEvents(");
    expect(service).toContain("DRIVER_MODERATION_DECISION_ACTIONS");
    expect(service).toContain("resolveModerationAdminNames(");
    expect(service).toContain("rawPage.length < MODERATION_EVENTS_PAGE_SIZE");
    // Contrato tem fonte unica no modulo-barreira; servico re-exporta.
    expect(service).toContain(
      "export type { DriverModerationAction, DriverModerationEvent };",
    );
    expect(service).not.toContain("export interface DriverModerationEvent");
  });
});
