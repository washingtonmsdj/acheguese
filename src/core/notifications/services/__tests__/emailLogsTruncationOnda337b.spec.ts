import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 337B (mensagens/notificações): o histórico de e-mails cortava em 50
// sem sinal de truncamento — a página chamava a janela de "Total" e as
// contagens por status fingiam ser do histórico inteiro. A leitura precisa
// sondar uma linha além da janela (limit+1) e expor hasMore; payload nulo
// continua erro, nunca histórico vazio.

const OWNER = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  limitArgs: [] as number[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"]) {
        b[m] = vi.fn(() => b);
      }
      b.limit = vi.fn((n: number) => {
        state.limitArgs.push(n);
        return b;
      });
      b.then = (
        resolve: (value: typeof state.result) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(state.result).then(resolve, reject);
      return b;
    }),
    functions: { invoke: vi.fn() },
  },
  readSupabaseFunctionHttpErrorBody: vi.fn(async () => null),
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));

import { EmailService } from "../EmailService";

function rows(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `22222222-2222-4222-8222-${String(i).padStart(12, "0")}`,
    user_id: OWNER,
    email: "a@b.c",
    subject: `Assunto ${i}`,
    template: "welcome",
    status: "sent",
    error_message: null,
    created_at: "2026-12-18T00:00:00.000Z",
  }));
}

describe("EmailService.getEmailLogsPage truncamento (onda 337B)", () => {
  beforeEach(() => {
    state.limitArgs = [];
    state.result = { data: [], error: null };
  });

  it("sonda limit+1: 51 linhas viram janela de 50 com hasMore", async () => {
    state.result = { data: rows(51), error: null };
    const page = await EmailService.getEmailLogsPage(OWNER);
    expect(state.limitArgs).toEqual([51]);
    expect(page.logs).toHaveLength(50);
    expect(page.hasMore).toBe(true);
  });

  it("50 linhas exatas sem linha extra: hasMore falso, nada inventado", async () => {
    state.result = { data: rows(50), error: null };
    const page = await EmailService.getEmailLogsPage(OWNER);
    expect(page.logs).toHaveLength(50);
    expect(page.hasMore).toBe(false);
  });

  it("payload nulo e erro do servidor sobem, nunca viram vazio", async () => {
    state.result = { data: null, error: null };
    await expect(EmailService.getEmailLogsPage(OWNER)).rejects.toThrow(
      /resposta inválida/i,
    );

    const boom = new Error("db down");
    state.result = { data: null, error: boom };
    await expect(EmailService.getEmailLogsPage(OWNER)).rejects.toBe(boom);
  });

  it("getEmailLogs preserva o contrato de array sobre a mesma leitura", async () => {
    state.result = { data: rows(51), error: null };
    await expect(EmailService.getEmailLogs(OWNER)).resolves.toHaveLength(50);
  });
});
