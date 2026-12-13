import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Respostas das RPCs de verificação controladas por teste: o tipo TS das
// respostas é só uma declaração sobre o JSON do fio — o payload real pode
// carregar NaN, fração, negativo ou texto nas contagens de tentativas.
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

import {
  OperationalVerificationService,
  normalizeVerificationAttemptsRemaining,
  normalizeVerificationAttemptsUsed,
} from "../OperationalVerificationService";

const here = dirname(fileURLToPath(import.meta.url));
const serviceSource = readFileSync(
  join(here, "..", "OperationalVerificationService.ts"),
  "utf8",
);

function statusRow(overrides: Record<string, unknown>) {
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

describe("onda25 — contagens de tentativas do PIN são julgadas (fail-closed)", () => {
  it("puros: restantes só valem inteiros em [0, MAX]; usados sujos viram o teto", () => {
    expect(normalizeVerificationAttemptsRemaining(0)).toBe(0);
    expect(normalizeVerificationAttemptsRemaining(3)).toBe(3);
    expect(normalizeVerificationAttemptsRemaining(5)).toBe(5);
    expect(normalizeVerificationAttemptsRemaining(Number.NaN)).toBeUndefined();
    expect(normalizeVerificationAttemptsRemaining(2.5)).toBeUndefined();
    expect(normalizeVerificationAttemptsRemaining(-1)).toBeUndefined();
    expect(normalizeVerificationAttemptsRemaining(6)).toBeUndefined();
    expect(normalizeVerificationAttemptsRemaining("2")).toBeUndefined();

    expect(normalizeVerificationAttemptsUsed(0)).toBe(0);
    expect(normalizeVerificationAttemptsUsed(2)).toBe(2);
    expect(normalizeVerificationAttemptsUsed(9)).toBe(9);
    // Sem prova de quantas tentativas já foram usadas, o resumo de
    // segurança não pode anunciar tentativas restantes: assume o teto.
    expect(normalizeVerificationAttemptsUsed(Number.NaN)).toBe(5);
    expect(normalizeVerificationAttemptsUsed(2.5)).toBe(5);
    expect(normalizeVerificationAttemptsUsed(-1)).toBe(5);
    expect(normalizeVerificationAttemptsUsed("2")).toBe(5);
    expect(normalizeVerificationAttemptsUsed(undefined)).toBe(5);
  });

  it("verifyPIN: attempts_remaining válido é repassado e entra na mensagem", async () => {
    fakeState.rpcResult = {
      data: { verified: false, code: "invalid_pin", attempts_remaining: 3 },
      error: null,
    };
    const result = await OperationalVerificationService.verifyPIN({
      rideId: "ride-1",
      pin: "1234",
    });
    expect(result.success).toBe(false);
    expect(result.data?.attemptsRemaining).toBe(3);
    expect(result.data?.message).toContain("3 attempts remaining");
  });

  it("verifyPIN: attempts_remaining NaN não vira 'NaN attempts remaining'", async () => {
    fakeState.rpcResult = {
      data: {
        verified: false,
        code: "invalid_pin",
        attempts_remaining: Number.NaN,
      },
      error: null,
    };
    const result = await OperationalVerificationService.verifyPIN({
      rideId: "ride-1",
      pin: "1234",
    });
    expect(result.success).toBe(false);
    expect(result.data?.attemptsRemaining).toBeUndefined();
    expect(result.data?.message).not.toContain("NaN");
  });

  it("verifyPIN: fração, negativo e acima do teto não são tentativas restantes", async () => {
    for (const dirty of [2.5, -1, 6, Number.POSITIVE_INFINITY]) {
      fakeState.rpcResult = {
        data: { verified: false, code: "invalid_pin", attempts_remaining: dirty },
        error: null,
      };
      const result = await OperationalVerificationService.verifyPIN({
        rideId: "ride-1",
        pin: "1234",
      });
      expect(result.data?.attemptsRemaining).toBeUndefined();
    }
  });

  it("status: verification_attempts válido alimenta o resumo; acima do teto zera o restante", async () => {
    fakeState.rpcResult = {
      data: statusRow({ verification_attempts: 2 }),
      error: null,
    };
    const status = await OperationalVerificationService.getVerificationStatusResult("ride-1");
    expect(status.data?.verification_attempts).toBe(2);
    const summary = await OperationalVerificationService.getVerificationStatusSummaryResult("ride-1");
    expect(summary.data?.attemptsRemaining).toBe(3);

    fakeState.rpcResult = {
      data: statusRow({ verification_attempts: 9 }),
      error: null,
    };
    const summaryOver = await OperationalVerificationService.getVerificationStatusSummaryResult("ride-1");
    expect(summaryOver.data?.attemptsRemaining).toBe(0);
  });

  it("status: verification_attempts sujo fecha o resumo em 0 restantes (nunca NaN nem teto fabricado)", async () => {
    for (const dirty of [Number.NaN, 2.5, -1, "2"]) {
      fakeState.rpcResult = {
        data: statusRow({ verification_attempts: dirty }),
        error: null,
      };
      const status = await OperationalVerificationService.getVerificationStatusResult("ride-1");
      expect(status.data?.verification_attempts).toBe(5);
      const summary = await OperationalVerificationService.getVerificationStatusSummaryResult("ride-1");
      expect(summary.data?.attemptsRemaining).toBe(0);
    }
  });

  it("fiação: as duas contagens passam pelos juízes da onda, sem typeof cru", () => {
    expect(serviceSource).toContain(
      "normalizeVerificationAttemptsRemaining(data.attempts_remaining)",
    );
    expect(serviceSource).toContain(
      "normalizeVerificationAttemptsUsed(data.verification_attempts)",
    );
    expect(serviceSource).not.toContain(
      "typeof data.attempts_remaining === 'number'",
    );
  });
});
