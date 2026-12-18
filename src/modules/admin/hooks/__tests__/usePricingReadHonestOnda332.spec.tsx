import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listRules = vi.fn();
const getAuditLog = vi.fn();

vi.mock("@/core/pricing/instance", () => ({
  pricingService: {
    listRules: (...args: unknown[]) => listRules(...args),
    getAuditLog: (...args: unknown[]) => getAuditLog(...args),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { usePricingRules } from "../usePricingRules";
import { usePricingAuditLog } from "../usePricingAuditLog";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const rule = (id: string) => ({ id }) as never;

describe("hooks de leitura de pricing (onda 332)", () => {
  beforeEach(() => {
    listRules.mockReset();
    getAuditLog.mockReset();
  });

  it("resposta velha fora de ordem não sobrescreve a leitura nova", async () => {
    const first = deferred<unknown[]>();
    const second = deferred<unknown[]>();
    listRules
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => usePricingRules());
    act(() => {
      void result.current.refetch();
    });

    await act(async () => {
      second.resolve([rule("nova")]);
    });
    expect(result.current.rules).toEqual([{ id: "nova" }]);

    await act(async () => {
      first.resolve([rule("velha")]);
    });
    expect(result.current.rules).toEqual([{ id: "nova" }]);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("erro tardio de leitura velha não apaga sucesso confirmado", async () => {
    const first = deferred<unknown[]>();
    const second = deferred<unknown[]>();
    listRules
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => usePricingRules());
    act(() => {
      void result.current.refetch();
    });
    await act(async () => {
      second.resolve([rule("confirmada")]);
    });
    await act(async () => {
      first.reject(new Error("falha de conexão"));
    });

    expect(result.current.rules).toEqual([{ id: "confirmada" }]);
    expect(result.current.error).toBeNull();
  });

  it("refetch mantém dados e erro visíveis até o ack (sem spinner nem limpar erro)", async () => {
    const retry = deferred<unknown[]>();
    listRules
      .mockResolvedValueOnce([rule("a")])
      .mockRejectedValueOnce(new Error("falha de conexão"))
      .mockReturnValueOnce(retry.promise);

    const { result } = renderHook(() => usePricingRules());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rules).toEqual([{ id: "a" }]);

    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).not.toBeNull();
    expect(result.current.rules).toEqual([{ id: "a" }]);

    act(() => {
      void result.current.refetch();
    });
    // Durante o retry: dado confirmado e erro continuam na tela.
    expect(result.current.loading).toBe(false);
    expect(result.current.refreshing).toBe(true);
    expect(result.current.rules).toEqual([{ id: "a" }]);
    expect(result.current.error).not.toBeNull();

    await act(async () => {
      retry.resolve([rule("b")]);
    });
    expect(result.current.rules).toEqual([{ id: "b" }]);
    expect(result.current.error).toBeNull();
    expect(result.current.refreshing).toBe(false);
  });

  it("auditoria: sucesso velho não limpa erro novo", async () => {
    const first = deferred<unknown[]>();
    const second = deferred<unknown[]>();
    getAuditLog
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => usePricingAuditLog(20));
    act(() => {
      void result.current.refetch();
    });
    await act(async () => {
      second.reject(new Error("falha de conexão"));
    });
    expect(result.current.error).not.toBeNull();

    await act(async () => {
      first.resolve([{ id: "log-velho" }]);
    });
    expect(result.current.logs).toEqual([]);
    expect(result.current.error).not.toBeNull();
  });
});
