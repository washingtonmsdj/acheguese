import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Onda 300B: o estado do prazo de retry do usePush não carregava o dono
// (resíduo sinalizado nas ondas 297B/298B/299B; a 296B deu dono às
// mutations, não ao estado). Na troca de conta, o primeiro render da conta
// nova ainda exibia a contagem da anterior — ações desabilitadas por uma
// espera que não é dela — até o efeito de troca rodar. Mesmo desenho da
// correção do useEmail na 297B: prazo com dono embutido.

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  getSubscriptions: vi.fn(),
}));

vi.mock("../services/PushService", () => ({
  PushService: {
    isSupported: () => true,
    hasPermission: () => Promise.resolve(true),
    getCurrentBrowserSubscriptionEndpoint: () => Promise.resolve(null),
    getSubscriptions: mocks.getSubscriptions,
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    sendTestNotification: vi.fn(),
    requestPermission: vi.fn(),
    reconcileBrowserSubscriptionOwner: vi.fn(async () => false),
  },
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

import { usePush } from "./usePush";
import { retryDeadlineStorageKey } from "../utils/retryDeadlineStorage";

interface RenderCapture {
  userId: string;
  isRetryCoolingDown: boolean;
  retryCountdownSeconds: number;
}

function setup(captures: RenderCapture[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    ({ userId }: { userId: string }) => {
      const result = usePush(userId);
      captures.push({
        userId,
        isRetryCoolingDown: result.isRetryCoolingDown,
        retryCountdownSeconds: result.retryCountdownSeconds,
      });
      return result;
    },
    { wrapper, initialProps: { userId: "user-a" } },
  );
}

function seedDeadline(userId: string, aheadMs: number) {
  window.sessionStorage.setItem(
    retryDeadlineStorageKey("push", userId),
    String(Date.now() + aheadMs),
  );
}

describe("usePush prazo de retry com dono (onda 300B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mocks.getSubscriptions.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("troca de conta nunca mostra a contagem da anterior na conta nova", async () => {
    seedDeadline("user-a", 120_000);
    const captures: RenderCapture[] = [];
    const view = setup(captures);
    await act(async () => {});
    expect(view.result.current.isRetryCoolingDown).toBe(true);

    captures.length = 0;
    view.rerender({ userId: "user-b" });
    await act(async () => {});

    const rendersDaContaNova = captures.filter((c) => c.userId === "user-b");
    expect(rendersDaContaNova.length).toBeGreaterThan(0);
    expect(rendersDaContaNova.every((c) => !c.isRetryCoolingDown)).toBe(true);
    expect(view.result.current.isRetryCoolingDown).toBe(false);
    // O prazo da conta anterior continua salvo para ela.
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("push", "user-a")),
    ).not.toBeNull();
  });

  it("conta nova com prazo próprio nunca exibe o prazo maior da anterior", async () => {
    seedDeadline("user-a", 120_000);
    seedDeadline("user-b", 60_000);
    const captures: RenderCapture[] = [];
    const view = setup(captures);
    await act(async () => {});

    captures.length = 0;
    view.rerender({ userId: "user-b" });
    await act(async () => {});

    const rendersDaContaNova = captures.filter((c) => c.userId === "user-b");
    expect(
      rendersDaContaNova.every((c) => c.retryCountdownSeconds <= 60),
    ).toBe(true);
    expect(view.result.current.isRetryCoolingDown).toBe(true);
    expect(view.result.current.retryCountdownSeconds).toBeLessThanOrEqual(60);
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("push", "user-b")),
    ).not.toBeNull();
  });

  it("expiração legítima limpa só o prazo do dono", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T03:00:00.000Z"));
    seedDeadline("user-a", 2_000);
    seedDeadline("user-b", 120_000);
    const captures: RenderCapture[] = [];
    const view = setup(captures);
    await act(async () => {});
    expect(view.result.current.isRetryCoolingDown).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });

    expect(view.result.current.isRetryCoolingDown).toBe(false);
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("push", "user-a")),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("push", "user-b")),
    ).not.toBeNull();
  });
});
