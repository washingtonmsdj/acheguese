import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("persistência da espera (onda 8)", () => {
  it("usePush restaura, grava e limpa o prazo por usuário", () => {
    const src = read("src/core/notifications/hooks/usePush.ts");
    expect(src).toContain("readRetryDeadline(RETRY_CHANNEL, userId)");
    // Onda 296B: grava para o dono que disparou a mutation, não para a
    // conta que estiver ativa quando a resposta chegar.
    expect(src).toContain("writeRetryDeadline(RETRY_CHANNEL, ownerProfileId, deadlineMs, nowMs)");
    expect(src).toContain("clearRetryDeadline(RETRY_CHANNEL, userId)");
    expect(src).toContain("const RETRY_CHANNEL = 'push'");
  });

  it("UI de e-mail mostra a espera com tempo formatado", () => {
    const src = read("src/app/pages/EmailLogsPage.tsx");
    expect(src).toContain("isRetryCoolingDown");
    expect(src).toContain("formatRetryDuration(retryCountdownSeconds)");
    expect(src).toContain('role="status"');
  });
});
