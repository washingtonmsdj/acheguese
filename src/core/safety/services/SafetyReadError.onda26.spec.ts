import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 26 (Comunidade B): leitura safety erro != vazio/nao-encontrado.
 *
 * Baseline efaa193e7: get/list de alertas, incidentes, contatos e
 * getSharedRideData engoliam o erro do banco e devolviam null/[].
 * Os hooks ja tem canal de erro (state `error` / react-query), mas ele
 * era inalcancavel: outage virava "nenhum alerta/incidente/contato" e
 * link compartilhado invalido. Precedente no mesmo dominio:
 * SafetyEvidenceService.listIncidentEvidence ja relanca.
 */
const db = vi.hoisted(() => ({
  listResult: { data: [] as unknown[], error: null as unknown },
  singleResult: { data: null as unknown, error: null as unknown },
  rpcResult: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => {
  const builder = () => {
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = () => b;
    b.order = () => b;
    b.maybeSingle = async () => db.singleResult;
    b.then = (resolve: (v: unknown) => void) => resolve(db.listResult);
    return b;
  };
  return {
    supabase: {
      from: () => builder(),
      rpc: async () => db.rpcResult,
    },
  };
});

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

vi.mock("../providers/EmailNotificationProvider", () => ({
  emailNotificationProvider: { sendEmergencyAlert: vi.fn() },
}));

import { SafetyService } from "./SafetyService";

const outage = { message: "connection refused", code: "08006" };
const service = SafetyService.getInstance();

beforeEach(() => {
  db.listResult = { data: [], error: null };
  db.singleResult = { data: null, error: null };
  db.rpcResult = { data: [], error: null };
});

describe("safety reads: erro nao vira vazio (onda 26)", () => {
  it("listEmergencyAlerts relanca erro em vez de []", async () => {
    db.listResult = { data: [], error: outage };
    await expect(service.listEmergencyAlerts()).rejects.toEqual(outage);
  });

  it("listSafetyIncidents relanca erro em vez de []", async () => {
    db.listResult = { data: [], error: outage };
    await expect(service.listSafetyIncidents()).rejects.toEqual(outage);
  });

  it("listEmergencyContacts relanca erro em vez de []", async () => {
    db.listResult = { data: [], error: outage };
    await expect(
      service.listEmergencyContacts("profile-1"),
    ).rejects.toEqual(outage);
  });

  it("getEmergencyAlert relanca erro em vez de null", async () => {
    db.singleResult = { data: null, error: outage };
    await expect(service.getEmergencyAlert("alert-1")).rejects.toEqual(outage);
  });

  it("getSafetyIncident relanca erro em vez de null", async () => {
    db.singleResult = { data: null, error: outage };
    await expect(service.getSafetyIncident("incident-1")).rejects.toEqual(
      outage,
    );
  });

  it("getSharedRideData relanca erro em vez de null", async () => {
    db.rpcResult = { data: null, error: outage };
    await expect(service.getSharedRideData("token-1")).rejects.toEqual(outage);
  });

  it("controle: vazio genuino continua [] e nao-encontrado continua null", async () => {
    await expect(service.listEmergencyAlerts()).resolves.toEqual([]);
    await expect(service.listSafetyIncidents()).resolves.toEqual([]);
    await expect(service.listEmergencyContacts("profile-1")).resolves.toEqual(
      [],
    );
    await expect(service.getEmergencyAlert("alert-1")).resolves.toBeNull();
    await expect(service.getSafetyIncident("incident-1")).resolves.toBeNull();
    await expect(service.getSharedRideData("token-1")).resolves.toBeNull();
  });

  it("controle: notifyEmergencyContacts devolve falha classificada em outage, nunca sucesso falso", async () => {
    db.listResult = { data: [], error: outage };
    // O resumo de entrega e o contrato vigente: outage volta como
    // unknown_error com o erro nomeado e zero notificados — nao quebra,
    // mas tambem nao finge que o SOS chegou a alguem.
    await expect(
      service.notifyEmergencyContacts("profile-1", { id: "alert-1" } as never),
    ).resolves.toMatchObject({
      outcome: "unknown_error",
      error: "connection refused",
      contactsAttempted: 0,
      contactsNotified: 0,
      successful: 0,
    });
  });
});
