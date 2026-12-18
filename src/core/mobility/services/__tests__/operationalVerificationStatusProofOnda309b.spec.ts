import { beforeEach, describe, expect, it, vi } from "vitest";

// O payload da RPC de status do PIN é só uma declaração de tipo sobre o
// JSON do fio. Sem julgamento, linha malformada/de outra corrida virava
// "PIN não exigido" ou "já verificado" e os chamadores (embarque do
// passageiro e confirmação de entrega) pulavam a verificação.
const fakeState = vi.hoisted(() => ({
  rpcResult: { data: null, error: null } as {
    data: unknown;
    error: { message?: string } | null;
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: async () => fakeState.rpcResult,
  },
}));

import { OperationalVerificationService } from "../OperationalVerificationService";

function statusRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "verification-1",
    ride_id: "ride-1",
    verification_type: "pin",
    is_required: true,
    required_by: "passenger",
    required_at: "2026-12-10T10:00:00.000Z",
    status: "pending",
    pin_generated_at: "2026-12-10T10:00:00.000Z",
    pin_expires_at: "2026-12-10T10:15:00.000Z",
    verified_at: null,
    verified_by: null,
    verification_attempts: 0,
    last_attempt_at: null,
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  fakeState.rpcResult = { data: null, error: null };
});

describe("onda309b — status do PIN só é fato com prova (fail-closed)", () => {
  it("caminho feliz: linha válida pendente e ausência comprovada (null)", async () => {
    fakeState.rpcResult = { data: statusRow(), error: null };
    const pending =
      await OperationalVerificationService.getVerificationStatusResult("ride-1");
    expect(pending.success).toBe(true);
    expect(pending.data?.is_required).toBe(true);
    expect(pending.data?.status).toBe("pending");

    fakeState.rpcResult = { data: null, error: null };
    const absent =
      await OperationalVerificationService.getVerificationStatusResult("ride-1");
    expect(absent.success).toBe(true);
    expect(absent.data).toBeNull();
  });

  it("payload vazio/malformado não vira 'PIN não exigido'", async () => {
    for (const dirty of [
      {},
      [],
      "pending",
      statusRow({ is_required: "false" }),
      statusRow({ is_required: 0 }),
      statusRow({ status: "whatever" }),
      statusRow({ verification_type: "qrcode" }),
      statusRow({ id: "  " }),
      statusRow({ created_at: "ontem" }),
    ]) {
      fakeState.rpcResult = { data: dirty, error: null };
      const result =
        await OperationalVerificationService.getVerificationStatusResult("ride-1");
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
    }
  });

  it("linha de outra corrida não verifica esta corrida", async () => {
    fakeState.rpcResult = {
      data: statusRow({
        ride_id: "ride-2",
        status: "verified",
        verified_at: "2026-12-10T10:05:00.000Z",
        verified_by: "profile-1",
      }),
      error: null,
    };
    const result =
      await OperationalVerificationService.getVerificationStatusResult("ride-1");
    expect(result.success).toBe(false);
  });

  it("contradições que pulariam o PIN são recusadas", async () => {
    for (const dirty of [
      // is_required=false fora do estado not_required: servidor grava os
      // dois juntos; combinação assim não prova dispensa.
      statusRow({ is_required: false, required_by: null, status: "pending" }),
      statusRow({ is_required: true, status: "not_required" }),
      // "verified" sem quem/quando verificou não é prova de verificação.
      statusRow({ status: "verified" }),
      statusRow({
        status: "verified",
        verified_at: "não é data",
        verified_by: "profile-1",
      }),
      // Exigido sem dono da exigência fora do enum do servidor.
      statusRow({ required_by: null }),
      statusRow({ required_by: "vizinho" }),
    ]) {
      fakeState.rpcResult = { data: dirty, error: null };
      const result =
        await OperationalVerificationService.getVerificationStatusResult("ride-1");
      expect(result.success).toBe(false);
    }
  });

  it("dispensa e verificação comprovadas continuam aceitas", async () => {
    fakeState.rpcResult = {
      data: statusRow({
        is_required: false,
        required_by: null,
        required_at: null,
        status: "not_required",
        pin_generated_at: null,
        pin_expires_at: null,
      }),
      error: null,
    };
    const waived =
      await OperationalVerificationService.getVerificationStatusResult("ride-1");
    expect(waived.success).toBe(true);
    expect(waived.data?.is_required).toBe(false);

    fakeState.rpcResult = {
      data: statusRow({
        status: "verified",
        verified_at: "2026-12-10T10:05:00.000Z",
        verified_by: "profile-1",
      }),
      error: null,
    };
    const verified =
      await OperationalVerificationService.getVerificationStatusSummaryResult("ride-1");
    expect(verified.success).toBe(true);
    expect(verified.data?.verified).toBe(true);
  });

  it("refresh do PIN: sucesso só com código de 4 dígitos e validade provada", async () => {
    fakeState.rpcResult = {
      data: {
        verification_id: "verification-1",
        pin: "0123",
        expires_at: "2026-12-11T10:00:00.000Z",
      },
      error: null,
    };
    const ok = await OperationalVerificationService.refreshRequesterPIN("ride-1");
    expect(ok.success).toBe(true);
    expect(ok.data?.pin).toBe("0123");

    for (const dirty of [
      { verification_id: "", pin: "0123", expires_at: "2026-12-11T10:00:00.000Z" },
      { verification_id: "verification-1", pin: "", expires_at: "2026-12-11T10:00:00.000Z" },
      { verification_id: "verification-1", pin: "123", expires_at: "2026-12-11T10:00:00.000Z" },
      { verification_id: "verification-1", pin: "abcd", expires_at: "2026-12-11T10:00:00.000Z" },
      { verification_id: "verification-1", pin: "0123", expires_at: "amanhã" },
    ]) {
      fakeState.rpcResult = { data: dirty, error: null };
      const result =
        await OperationalVerificationService.refreshRequesterPIN("ride-1");
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
    }
  });
});
