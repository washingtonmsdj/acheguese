import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 304B (mensagens/push): o estado do navegador (permissão/endpoint)
// era publicado por qualquer refreshBrowserState que resolvesse por último,
// sem sequência — refresh disparado por foco/visibilidade antes de
// ativar/remover o dispositivo sobrescrevia o estado vigente (endpoint
// obsoleto = "ativado" falso, ou null = "falta ativar" falso). E falha de
// leitura do endpoint virava null (erro = não registrado).

const mocks = vi.hoisted(() => ({
  isSupported: vi.fn(() => true),
  hasPermission: vi.fn(async () => true),
  getEndpoint: vi.fn<() => Promise<string | null>>(),
  getSubscriptions: vi.fn(async () => []),
}));

vi.mock("../services/PushService", () => ({
  PushService: {
    isSupported: mocks.isSupported,
    hasPermission: mocks.hasPermission,
    getCurrentBrowserSubscriptionEndpoint: mocks.getEndpoint,
    getSubscriptions: mocks.getSubscriptions,
    // usePush da arvore reconcilia o dono na troca de conta (296B).
    reconcileBrowserSubscriptionOwner: vi.fn(async () => false),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    sendTestNotification: vi.fn(),
    requestPermission: vi.fn(),
  },
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { usePush } from "./usePush";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("usePush estado do navegador (onda 304B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSupported.mockReturnValue(true);
    mocks.hasPermission.mockResolvedValue(true);
    mocks.getSubscriptions.mockResolvedValue([]);
  });

  it("refresh obsoleto resolvendo por último não sobrescreve o endpoint vigente", async () => {
    const stale = deferred<string | null>();
    const current = deferred<string | null>();
    mocks.getEndpoint
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(current.promise);

    const { result } = renderHook(() => usePush("user-1"), { wrapper });

    // Segundo refresh (ex.: após remover/ativar o dispositivo) resolve antes.
    let second!: Promise<void>;
    act(() => {
      second = result.current.refreshBrowserState();
    });
    await act(async () => {
      current.resolve("endpoint-vigente");
      await second;
    });
    expect(result.current.currentBrowserEndpoint).toBe("endpoint-vigente");

    // O refresh antigo resolve por último com o endpoint anterior.
    await act(async () => {
      stale.resolve("endpoint-obsoleto");
      await Promise.resolve();
    });
    expect(result.current.currentBrowserEndpoint).toBe("endpoint-vigente");
    expect(result.current.browserStateError).toBeNull();
  });

  it("falha de leitura preserva o endpoint conhecido e expõe o erro", async () => {
    mocks.getEndpoint.mockResolvedValueOnce("endpoint-vigente");
    const { result } = renderHook(() => usePush("user-1"), { wrapper });
    await waitFor(() =>
      expect(result.current.currentBrowserEndpoint).toBe("endpoint-vigente"),
    );

    mocks.getEndpoint.mockRejectedValueOnce(new Error("sw indisponível"));
    await act(async () => {
      await result.current.refreshBrowserState();
    });

    // Erro ≠ não registrado: estado anterior preservado, erro visível.
    expect(result.current.currentBrowserEndpoint).toBe("endpoint-vigente");
    expect(result.current.browserStateError).toBeTruthy();

    // Leitura seguinte bem-sucedida limpa o erro e publica o estado real.
    mocks.getEndpoint.mockResolvedValueOnce(null);
    await act(async () => {
      await result.current.refreshBrowserState();
    });
    expect(result.current.currentBrowserEndpoint).toBeNull();
    expect(result.current.browserStateError).toBeNull();
  });
});
