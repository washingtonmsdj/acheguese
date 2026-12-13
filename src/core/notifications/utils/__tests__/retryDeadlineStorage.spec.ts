import { beforeEach, describe, expect, it } from "vitest";
import {
  clearRetryDeadline,
  readRetryDeadline,
  retryDeadlineStorageKey,
  writeRetryDeadline,
} from "../retryDeadlineStorage";

const NOW = Date.parse("2026-12-12T23:30:00-03:00");

describe("retryDeadlineStorage", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("persiste o prazo absoluto e restaura após reload (mesma aba)", () => {
    const deadline = NOW + 9 * 60 * 60 * 1000;
    writeRetryDeadline("email", "user-1", deadline, NOW);
    expect(readRetryDeadline("email", "user-1", NOW + 60_000)).toBe(deadline);
  });

  it("chave é por canal e usuário: outra conta não herda a espera", () => {
    writeRetryDeadline("email", "user-1", NOW + 60_000, NOW);
    expect(readRetryDeadline("email", "user-2", NOW)).toBeNull();
    expect(readRetryDeadline("push", "user-1", NOW)).toBeNull();
    expect(readRetryDeadline("email", undefined, NOW)).toBeNull();
  });

  it("prazo expirado é descartado e removido, nunca ressuscita", () => {
    writeRetryDeadline("email", "user-1", NOW + 60_000, NOW);
    expect(readRetryDeadline("email", "user-1", NOW + 61_000)).toBeNull();
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("email", "user-1")),
    ).toBeNull();
  });

  it("valor inválido ou longe demais (>12h) é descartado", () => {
    const key = retryDeadlineStorageKey("email", "user-1");
    window.sessionStorage.setItem(key, "amanha");
    expect(readRetryDeadline("email", "user-1", NOW)).toBeNull();
    window.sessionStorage.setItem(key, String(NOW + 24 * 60 * 60 * 1000));
    expect(readRetryDeadline("email", "user-1", NOW)).toBeNull();
  });

  it("gravar prazo expirado/nulo limpa em vez de persistir", () => {
    writeRetryDeadline("email", "user-1", NOW + 60_000, NOW);
    writeRetryDeadline("email", "user-1", NOW - 1, NOW);
    expect(readRetryDeadline("email", "user-1", NOW)).toBeNull();
    writeRetryDeadline("email", "user-1", NOW + 60_000, NOW);
    writeRetryDeadline("email", "user-1", null, NOW);
    expect(readRetryDeadline("email", "user-1", NOW)).toBeNull();
  });

  it("clearRetryDeadline remove só a chave do canal/usuário", () => {
    writeRetryDeadline("email", "user-1", NOW + 60_000, NOW);
    writeRetryDeadline("email", "user-2", NOW + 60_000, NOW);
    clearRetryDeadline("email", "user-1");
    expect(readRetryDeadline("email", "user-1", NOW)).toBeNull();
    expect(readRetryDeadline("email", "user-2", NOW)).toBe(NOW + 60_000);
  });
});
