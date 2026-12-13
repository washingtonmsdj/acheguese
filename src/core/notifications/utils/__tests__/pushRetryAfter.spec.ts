import { describe, expect, it } from "vitest";
import {
  formatRetryDuration,
  parseRetryAfterSeconds,
  quietHoursRetryMessage,
  retryAfterMessage,
  retryCountdownRemaining,
} from "../pushRetryAfter";

describe("parseRetryAfterSeconds", () => {
  it("lê retryAfter do rate limit das Edge Functions de push", () => {
    expect(
      parseRetryAfterSeconds({ error: "Rate limit exceeded", retryAfter: 42 }),
    ).toBe(42);
  });

  it("aceita retry_after e string numérica, arredondando pra cima", () => {
    expect(parseRetryAfterSeconds({ retry_after: "7.2" })).toBe(8);
  });

  it("cobre a noite inteira do horário silencioso, com teto de 12h", () => {
    // 22h-7h = 9h: teto de 1h liberava a UI antes da janela abrir.
    expect(
      parseRetryAfterSeconds({ code: "quiet_hours", retry_after: 32400 }),
    ).toBe(32400);
    expect(parseRetryAfterSeconds({ retryAfter: 999999 })).toBe(43200);
  });

  it("sem retry_after, deriva de retry_at ISO", () => {
    const now = Date.parse("2026-12-12T23:30:00-03:00");
    expect(
      parseRetryAfterSeconds(
        { code: "quiet_hours", retry_at: "2026-12-13T07:01:00-03:00" },
        now,
      ),
    ).toBe(27060);
    expect(
      parseRetryAfterSeconds({ retry_at: "2026-12-12T23:00:00-03:00" }, now),
    ).toBeNull();
  });

  it("ausente/inválido vira null, nunca zero silencioso", () => {
    expect(parseRetryAfterSeconds({ error: "boom" })).toBeNull();
    expect(parseRetryAfterSeconds({ retryAfter: 0 })).toBeNull();
    expect(parseRetryAfterSeconds({ retryAfter: -5 })).toBeNull();
    expect(parseRetryAfterSeconds({ retryAfter: "abc" })).toBeNull();
    expect(parseRetryAfterSeconds(null)).toBeNull();
    expect(parseRetryAfterSeconds("retryAfter")).toBeNull();
  });
});

describe("retryAfterMessage", () => {
  it("diz quanto esperar em PT-BR, singular e plural", () => {
    expect(retryAfterMessage(1)).toContain("1 segundo");
    expect(retryAfterMessage(30)).toContain("30 segundos");
  });

  it("não fala '3600 segundos': formata minutos e horas", () => {
    expect(formatRetryDuration(90)).toBe("1 minuto e 30 segundos");
    expect(formatRetryDuration(3600)).toBe("1 hora");
    expect(formatRetryDuration(27060)).toBe("7 horas e 31 minutos");
    expect(retryAfterMessage(3600)).not.toContain("3600");
    expect(quietHoursRetryMessage(27060)).toContain("Horário silencioso");
    expect(quietHoursRetryMessage(27060)).toContain("7 horas e 31 minutos");
  });
});

describe("retryCountdownRemaining", () => {
  it("conta pelo prazo absoluto e zera no fim", () => {
    const deadline = 1_000_000;
    expect(retryCountdownRemaining(deadline, deadline - 30_400)).toBe(31);
    expect(retryCountdownRemaining(deadline, deadline)).toBe(0);
    expect(retryCountdownRemaining(deadline, deadline + 5_000)).toBe(0);
    expect(retryCountdownRemaining(null, deadline)).toBe(0);
  });
});
