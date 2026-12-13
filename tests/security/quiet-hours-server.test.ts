import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  isInQuietHours,
  quietHoursEndsAt,
  quietHoursRetry,
  shouldDeferForQuietHours,
} from "../../supabase/functions/_shared/quietHours.ts";

// America/Sao_Paulo = UTC-3. Datas locais: sex 2026-12-11, sáb 12,
// dom 13, seg 14, ter 15. Horário local + 3h = UTC nos instantes abaixo.
const overnight = {
  quiet_hours_start: "22:00:00",
  quiet_hours_end: "07:00:00",
  quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
};

describe("isInQuietHours (servidor push/e-mail)", () => {
  it("bloqueia janela noturna 22h–7h dos dois lados da meia-noite", () => {
    // sex 23:30 local / sáb 01:00 local
    expect(isInQuietHours(overnight, new Date("2026-12-12T02:30:00Z"))).toBe(true);
    expect(isInQuietHours(overnight, new Date("2026-12-12T04:00:00Z"))).toBe(true);
    // sáb 12:00 local e sáb 21:59 local: fora
    expect(isInQuietHours(overnight, new Date("2026-12-12T15:00:00Z"))).toBe(false);
    expect(isInQuietHours(overnight, new Date("2026-12-13T00:59:00Z"))).toBe(false);
    // fim inclusivo: sáb 07:00 local bloqueia, 07:01 libera
    expect(isInQuietHours(overnight, new Date("2026-12-12T10:00:00Z"))).toBe(true);
    expect(isInQuietHours(overnight, new Date("2026-12-12T10:01:00Z"))).toBe(false);
  });

  it("usa o relógio do usuário, não o UTC do servidor", () => {
    const lunch = {
      quiet_hours_start: "13:00",
      quiet_hours_end: "14:00",
      quiet_hours_days: [1],
    };
    // seg 13:30 local = 16:30 UTC (relógio UTC diria fora da janela)
    expect(isInQuietHours(lunch, new Date("2026-12-14T16:30:00Z"))).toBe(true);
    // ter 13:30 local: dia fora da lista
    expect(isInQuietHours(lunch, new Date("2026-12-15T16:30:00Z"))).toBe(false);
  });

  it("madrugada pertence ao dia em que a janela começou", () => {
    const fridayOnly = { ...overnight, quiet_hours_days: [5] };
    // sex 23:00 local e sáb 01:00 local (janela da sexta)
    expect(isInQuietHours(fridayOnly, new Date("2026-12-12T02:00:00Z"))).toBe(true);
    expect(isInQuietHours(fridayOnly, new Date("2026-12-12T04:00:00Z"))).toBe(true);
    // sáb 23:00 local e dom 01:00 local: sem janela
    expect(isInQuietHours(fridayOnly, new Date("2026-12-13T02:00:00Z"))).toBe(false);
    expect(isInQuietHours(fridayOnly, new Date("2026-12-13T04:00:00Z"))).toBe(false);
    // virada de semana: só domingo cobre seg 01:00 local
    const sundayOnly = { ...overnight, quiet_hours_days: [7] };
    expect(isInQuietHours(sundayOnly, new Date("2026-12-14T04:00:00Z"))).toBe(true);
  });

  it("dias nulos = todos os dias; preferência ausente/inválida não bloqueia", () => {
    expect(
      isInQuietHours(
        { ...overnight, quiet_hours_days: null },
        new Date("2026-12-12T04:00:00Z"),
      ),
    ).toBe(true);
    expect(
      isInQuietHours(
        { ...overnight, quiet_hours_days: [] },
        new Date("2026-12-12T04:00:00Z"),
      ),
    ).toBe(false);
    expect(isInQuietHours(null, new Date("2026-12-12T04:00:00Z"))).toBe(false);
    expect(
      isInQuietHours(
        { quiet_hours_start: "22:00", quiet_hours_end: null },
        new Date("2026-12-12T04:00:00Z"),
      ),
    ).toBe(false);
    expect(
      isInQuietHours(
        { quiet_hours_start: "25:00", quiet_hours_end: "07:00" },
        new Date("2026-12-12T04:00:00Z"),
      ),
    ).toBe(false);
  });
});

describe("adiamento quiet hours (fila + edge, mesma regra)", () => {
  it("fim da janela é o minuto seguinte ao fim inclusivo", () => {
    // sex 23:30 local -> libera sáb 07:01 local = 10:01 UTC
    expect(
      quietHoursEndsAt(overnight, new Date("2026-12-12T02:30:00Z"))?.toISOString(),
    ).toBe("2026-12-12T10:01:00.000Z");
    // sáb 01:00 local -> mesmo sáb 07:01 local
    expect(
      quietHoursEndsAt(overnight, new Date("2026-12-12T04:00:00Z"))?.toISOString(),
    ).toBe("2026-12-12T10:01:00.000Z");
    // fora da janela: sem adiamento
    expect(quietHoursEndsAt(overnight, new Date("2026-12-12T15:00:00Z"))).toBeNull();
    // janela no mesmo dia: seg 13:30 local, fim 14:00 -> 14:01 local
    const lunch = { quiet_hours_start: "13:00", quiet_hours_end: "14:00", quiet_hours_days: [1] };
    expect(
      quietHoursEndsAt(lunch, new Date("2026-12-14T16:30:00Z"))?.toISOString(),
    ).toBe("2026-12-14T17:01:00.000Z");
  });

  it("retry_after: segundos até liberar + retry_at; fora da janela, null", () => {
    // sex 23:30 local -> libera sáb 07:01 local: 7h31 = 27060s
    expect(quietHoursRetry(overnight, new Date("2026-12-12T02:30:00Z"))).toEqual({
      retryAfterSeconds: 27060,
      retryAt: "2026-12-12T10:01:00.000Z",
    });
    // sáb 07:00 local (fim inclusivo): falta 1 minuto
    expect(
      quietHoursRetry(overnight, new Date("2026-12-12T10:00:00Z"))?.retryAfterSeconds,
    ).toBe(60);
    // com segundos no relógio, nunca abaixo de 1 nem fracionado
    const nearEnd = quietHoursRetry(overnight, new Date("2026-12-12T10:00:45Z"));
    expect(nearEnd?.retryAfterSeconds).toBe(15);
    expect(Number.isInteger(nearEnd?.retryAfterSeconds)).toBe(true);
    // fora da janela e sem preferência: sem retry
    expect(quietHoursRetry(overnight, new Date("2026-12-12T15:00:00Z"))).toBeNull();
    expect(quietHoursRetry(null, new Date("2026-12-12T04:00:00Z"))).toBeNull();
  });

  it("push e e-mail respondem quiet hours com Retry-After, não 403 seco", () => {
    for (const fn of ["send-push", "send-email"]) {
      const source = readFileSync(`supabase/functions/${fn}/index.ts`, "utf8");
      expect(source).toContain("quietHoursRetry(preferences)");
      expect(source).toContain("'Retry-After': String(quietRetry.retryAfterSeconds)");
      expect(source).toContain("retry_after: quietRetry.retryAfterSeconds");
      expect(source).toContain("retry_at: quietRetry.retryAt");
      expect(source).not.toContain("errorResponse('User is in quiet hours'");
    }
  });

  it("transacional e urgente nunca esperam; resto adia", () => {
    expect(shouldDeferForQuietHours("transactional", "low")).toBe(false);
    expect(shouldDeferForQuietHours("social", "urgent")).toBe(false);
    expect(shouldDeferForQuietHours("social", "medium")).toBe(true);
    expect(shouldDeferForQuietHours("marketing", null)).toBe(true);
    expect(shouldDeferForQuietHours(null, null)).toBe(true);
  });

  it("SQL alinhado: fuso do usuário, dia de início e adiamento sem queimar tentativa", () => {
    const sql = readFileSync(
      "supabase/migrations/20261212124500_align_quiet_hours_queue_defer.sql",
      "utf8",
    );
    expect(sql).toContain("AT TIME ZONE 'America/Sao_Paulo'");
    expect(sql).toContain("v_yesterday = ANY(p_days)");
    expect(sql).not.toContain("CURRENT_TIME");
    // fila adia para o fim da janela, isenta transacional/urgente
    expect(sql).toContain("SET available_at = v_quiet_ends_at");
    expect(sql).toContain("v_item.category <> 'transactional'");
    expect(sql).toContain("v_item.priority <> 'urgent'");
    expect(sql).toContain("'deferred', v_deferred");
    // adiamento acontece antes de incrementar a tentativa
    expect(sql.indexOf("v_deferred := v_deferred + 1")).toBeLessThan(
      sql.indexOf("v_attempt_count := v_item.attempt_count + 1"),
    );
  });
});
