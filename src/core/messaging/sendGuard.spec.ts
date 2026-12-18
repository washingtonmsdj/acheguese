import { describe, expect, it, vi } from "vitest";

import { createDmSendGuard } from "./sendGuard";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createDmSendGuard (DM duplo clique)", () => {
  it("executa uma única vez em submits concorrentes com a mesma chave", async () => {
    const guard = createDmSendGuard();
    const gate = deferred<string>();
    const task = vi.fn(() => gate.promise);

    const first = guard.runExclusive("perfil:thread", task);
    const second = guard.runExclusive("perfil:thread", task);

    await expect(second).resolves.toEqual({ status: "duplicate" });
    expect(task).toHaveBeenCalledTimes(1);
    expect(guard.isInFlight("perfil:thread")).toBe(true);

    gate.resolve("msg-1");
    await expect(first).resolves.toEqual({
      status: "completed",
      value: "msg-1",
    });
    expect(guard.isInFlight("perfil:thread")).toBe(false);
  });

  it("propaga erro (não vira sucesso) e libera a chave para retry", async () => {
    const guard = createDmSendGuard();
    const failure = new Error("rede caiu");

    await expect(
      guard.runExclusive("perfil:thread", () => Promise.reject(failure)),
    ).rejects.toBe(failure);
    expect(guard.isInFlight("perfil:thread")).toBe(false);

    await expect(
      guard.runExclusive("perfil:thread", () => Promise.resolve("ok")),
    ).resolves.toEqual({ status: "completed", value: "ok" });
  });

  it("chaves distintas (outra conversa) enviam em paralelo", async () => {
    const guard = createDmSendGuard();
    const gateA = deferred<string>();
    const gateB = deferred<string>();

    const a = guard.runExclusive("perfil:thread-a", () => gateA.promise);
    const b = guard.runExclusive("perfil:thread-b", () => gateB.promise);

    gateB.resolve("b");
    await expect(b).resolves.toEqual({ status: "completed", value: "b" });
    gateA.resolve("a");
    await expect(a).resolves.toEqual({ status: "completed", value: "a" });
  });

  it("release é idempotente e não libera envio posterior da mesma chave", () => {
    const guard = createDmSendGuard();
    const first = guard.tryAcquire("perfil:thread");
    expect(first).not.toBeNull();
    expect(guard.tryAcquire("perfil:thread")).toBeNull();

    first?.();
    const second = guard.tryAcquire("perfil:thread");
    expect(second).not.toBeNull();

    first?.();
    expect(guard.isInFlight("perfil:thread")).toBe(true);
    second?.();
    expect(guard.isInFlight("perfil:thread")).toBe(false);
  });
});
