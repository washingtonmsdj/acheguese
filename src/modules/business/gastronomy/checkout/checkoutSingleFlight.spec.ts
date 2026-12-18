import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  resetSingleFlightCheckoutForTests,
  runSingleFlightCheckout,
} from "./checkoutSingleFlight";

describe("runSingleFlightCheckout (onda 285A)", () => {
  beforeEach(() => resetSingleFlightCheckoutForTests());

  it("duplo clique identico compartilha a mesma submissao", async () => {
    let resolveOrder!: (value: string) => void;
    const submit = vi.fn(
      () => new Promise<string>((resolve) => { resolveOrder = resolve; }),
    );

    const first = runSingleFlightCheckout("order-1", submit);
    const second = runSingleFlightCheckout("order-1", submit);
    expect(submit).toHaveBeenCalledTimes(1);

    resolveOrder("pedido-1");
    await expect(first).resolves.toBe("pedido-1");
    await expect(second).resolves.toBe("pedido-1");
  });

  it("submissao diferente em voo e recusada, sem criar segundo pedido", async () => {
    let resolveOrder!: (value: string) => void;
    const submit = vi.fn(
      () => new Promise<string>((resolve) => { resolveOrder = resolve; }),
    );

    const first = runSingleFlightCheckout("order-1", submit);
    await expect(
      runSingleFlightCheckout("order-2", submit),
    ).rejects.toThrow(/Ja existe um pedido sendo enviado/);
    expect(submit).toHaveBeenCalledTimes(1);

    resolveOrder("pedido-1");
    await expect(first).resolves.toBe("pedido-1");
  });

  it("libera a trava apos falha e apos sucesso (retry possivel)", async () => {
    await expect(
      runSingleFlightCheckout("order-1", () =>
        Promise.reject(new Error("rede")),
      ),
    ).rejects.toThrow("rede");

    await expect(
      runSingleFlightCheckout("order-1", () => Promise.resolve("ok")),
    ).resolves.toBe("ok");

    await expect(
      runSingleFlightCheckout("order-1", () => Promise.resolve("novo")),
    ).resolves.toBe("novo");
  });
});
