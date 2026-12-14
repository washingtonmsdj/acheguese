/**
 * Onda 11 — portão anti-obsoleto no useIdentityAvailability.
 *
 * Sem portão, a checagem de um identificador anterior (rede lenta)
 * resolvia depois da do atual e sobrescrevia `result`: o cadastro
 * mostrava "disponível" (ou "em uso") do identificador errado.
 * Reset/desmontar também não invalidavam a checagem em voo.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService";
import type { AvailabilityResult } from "@/core/public-identity/domain/types";
import { useIdentityAvailability } from "./useIdentityAvailability";

vi.mock("@/core/public-identity/services/PublicIdentityService", () => ({
  PublicIdentityService: { checkAvailability: vi.fn() },
}));

const checkAvailability = vi.mocked(PublicIdentityService.checkAvailability);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const available = (identifier: string): AvailabilityResult => ({
  status: "available",
  identifier,
});
const taken = (identifier: string): AvailabilityResult => ({
  status: "taken",
  identifier,
});

describe("useIdentityAvailability — portão anti-obsoleto (onda 11)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resposta lenta do identificador anterior não sobrescreve a do atual", async () => {
    const slow = deferred<AvailabilityResult>();
    const fast = deferred<AvailabilityResult>();
    checkAvailability
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = renderHook(() =>
      useIdentityAvailability({ entityType: "profile" }),
    );

    let pSlow!: Promise<AvailabilityResult | null>;
    let pFast!: Promise<AvailabilityResult | null>;
    act(() => {
      pSlow = result.current.check("ana");
      pFast = result.current.check("ana2");
    });
    expect(result.current.isChecking).toBe(true);

    await act(async () => {
      fast.resolve(taken("ana2"));
      await pFast;
    });
    expect(result.current.result?.identifier).toBe("ana2");
    expect(result.current.isChecking).toBe(false);

    // A lenta resolve depois: não pode trocar o resultado nem o loading.
    await act(async () => {
      slow.resolve(available("ana"));
      await pSlow;
    });
    expect(result.current.result?.identifier).toBe("ana2");
    expect(result.current.result?.status).toBe("taken");
    expect(result.current.isChecking).toBe(false);
  });

  it("erro tardio de checagem obsoleta não apaga o resultado atual", async () => {
    const slow = deferred<AvailabilityResult>();
    const fast = deferred<AvailabilityResult>();
    checkAvailability
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = renderHook(() =>
      useIdentityAvailability({ entityType: "profile" }),
    );

    let pSlow!: Promise<AvailabilityResult | null>;
    let pFast!: Promise<AvailabilityResult | null>;
    act(() => {
      pSlow = result.current.check("bia");
      pFast = result.current.check("bia2");
    });
    await act(async () => {
      fast.resolve(available("bia2"));
      await pFast;
    });
    await act(async () => {
      slow.reject(new Error("rede"));
      await pSlow;
    });
    expect(result.current.result?.identifier).toBe("bia2");
  });

  it("reset invalida a checagem em voo — resposta tardia não repovoa", async () => {
    const pending = deferred<AvailabilityResult>();
    checkAvailability.mockReturnValueOnce(pending.promise);

    const { result } = renderHook(() =>
      useIdentityAvailability({ entityType: "profile" }),
    );

    let p!: Promise<AvailabilityResult | null>;
    act(() => {
      p = result.current.check("caio");
    });
    act(() => {
      result.current.reset();
    });
    await act(async () => {
      pending.resolve(available("caio"));
      await p;
    });
    expect(result.current.result).toBeNull();
    expect(result.current.isChecking).toBe(false);
  });

  it("identificador vazio invalida a checagem em voo e zera o loading", async () => {
    const pending = deferred<AvailabilityResult>();
    checkAvailability.mockReturnValueOnce(pending.promise);

    const { result } = renderHook(() =>
      useIdentityAvailability({ entityType: "profile" }),
    );

    let p!: Promise<AvailabilityResult | null>;
    act(() => {
      p = result.current.check("duda");
    });
    expect(result.current.isChecking).toBe(true);
    await act(async () => {
      await result.current.check("   ");
    });
    expect(result.current.isChecking).toBe(false);
    await act(async () => {
      pending.resolve(taken("duda"));
      await p;
    });
    expect(result.current.result).toBeNull();
  });

  it("checagem atual aplica resultado e encerra o loading (sem regressão)", async () => {
    checkAvailability.mockResolvedValueOnce(available("elena"));

    const { result } = renderHook(() =>
      useIdentityAvailability({ entityType: "profile" }),
    );

    await act(async () => {
      await result.current.check("elena");
    });
    expect(result.current.result?.status).toBe("available");
    expect(result.current.isChecking).toBe(false);
  });
});
