import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 296B: as mutations do usePush não carregavam o dono. O React Query
// troca as opções da mutation pendente a cada render, então trocar de conta
// com subscribe em voo fazia o onSuccess/onError enxergar a conta nova:
// toast de sucesso/erro nela, invalidação da lista dela (a da dona ficava
// stale) e prazo de retry gravado para ela.

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  sendTestNotification: vi.fn(),
  getSubscriptions: vi.fn(),
}));

vi.mock("../services/PushService", () => ({
  PushService: {
    isSupported: () => true,
    hasPermission: () => Promise.resolve(true),
    getCurrentBrowserSubscriptionEndpoint: () => Promise.resolve(null),
    getSubscriptions: mocks.getSubscriptions,
    subscribe: mocks.subscribe,
    unsubscribe: mocks.unsubscribe,
    sendTestNotification: mocks.sendTestNotification,
    requestPermission: vi.fn(),
    reconcileBrowserSubscriptionOwner: vi.fn(async () => false),
  },
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

import { usePush } from "./usePush";
import { retryDeadlineStorageKey } from "../utils/retryDeadlineStorage";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const view = renderHook(({ userId }: { userId: string }) => usePush(userId), {
    wrapper,
    initialProps: { userId: "user-a" },
  });
  return { view, invalidate };
}

describe("usePush mutations só do dono que disparou (onda 296B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mocks.getSubscriptions.mockResolvedValue([]);
  });

  it("subscribe da conta anterior não dá toast nem invalida a lista da conta nova", async () => {
    const pending = deferred<{ success: boolean }>();
    mocks.subscribe.mockReturnValue(pending.promise);
    const { view, invalidate } = setup();
    await waitFor(() => expect(view.result.current.isSupportResolved).toBe(true));

    act(() => view.result.current.subscribe());
    await waitFor(() =>
      expect(mocks.subscribe).toHaveBeenCalledWith("user-a"),
    );

    view.rerender({ userId: "user-b" });
    await act(async () => {
      pending.resolve({ success: true });
    });

    expect(mocks.toast).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["push-subscriptions", "user-a"],
    });
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: ["push-subscriptions", "user-b"],
    });
  });

  it("retryAfter da conta anterior grava o prazo para ela, não trava a conta nova", async () => {
    const pending = deferred<{
      success: boolean;
      error: string;
      retryAfterSeconds: number;
    }>();
    mocks.subscribe.mockReturnValue(pending.promise);
    const { view } = setup();
    await waitFor(() => expect(view.result.current.isSupportResolved).toBe(true));

    act(() => view.result.current.subscribe());
    await waitFor(() =>
      expect(mocks.subscribe).toHaveBeenCalledWith("user-a"),
    );
    view.rerender({ userId: "user-b" });
    await act(async () => {
      pending.resolve({
        success: false,
        error: "limite",
        retryAfterSeconds: 120,
      });
    });

    expect(mocks.toast).not.toHaveBeenCalled();
    expect(view.result.current.isRetryCoolingDown).toBe(false);
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("push", "user-b")),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("push", "user-a")),
    ).not.toBeNull();
  });

  it("subscribe da conta ativa continua com toast e invalidação dela", async () => {
    mocks.subscribe.mockResolvedValue({ success: true });
    const { view, invalidate } = setup();
    await waitFor(() => expect(view.result.current.isSupportResolved).toBe(true));

    act(() => view.result.current.subscribe());
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1));

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Notificações ativadas" }),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["push-subscriptions", "user-a"],
    });
  });
});
