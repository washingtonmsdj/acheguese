import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 297B (Mensagens/Notificações): o prazo de retry do e-mail não tinha
// dono. O registerRetry gravava no userId do closure do hook e sempre
// ligava a contagem na tela: envio da conta A com 429 chegando depois da
// troca para a conta B travava a tela da B com a espera da A (e, ao expirar,
// o efeito de limpeza apagava o prazo salvo da B). Chamar o envio com uid
// diferente do dono do hook gravava o prazo na conta errada.

const mocks = vi.hoisted(() => ({
  getEmailLogs: vi.fn(),
  sendWelcomeEmail: vi.fn(),
}));

vi.mock("../services/EmailService", () => {
  class EmailDeliveryError extends Error {
    readonly retryAfterSeconds: number | null;
    readonly code: string | null;
    constructor(
      message: string,
      options: { retryAfterSeconds?: number | null; code?: string | null } = {},
    ) {
      super(message);
      this.name = "EmailDeliveryError";
      this.retryAfterSeconds = options.retryAfterSeconds ?? null;
      this.code = options.code ?? null;
    }
  }
  return {
    EmailDeliveryError,
    EmailService: {
      getEmailLogs: mocks.getEmailLogs,
      sendWelcomeEmail: mocks.sendWelcomeEmail,
      sendMFASetupConfirmationEmail: vi.fn(),
      sendNewDeviceLoginEmail: vi.fn(),
      sendSecurityAlertEmail: vi.fn(),
    },
  };
});

import { useEmail } from "./useEmail";
import { EmailDeliveryError } from "../services/EmailService";
import { retryDeadlineStorageKey } from "../utils/retryDeadlineStorage";

function deferred<T>() {
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((_resolve, rej) => {
    reject = rej;
  });
  return { promise, reject };
}

function setup(initialUserId = "user-a") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(({ userId }: { userId: string }) => useEmail(userId), {
    wrapper,
    initialProps: { userId: initialUserId },
  });
}

const rateLimited = () =>
  new EmailDeliveryError("limite", { retryAfterSeconds: 120 });

describe("useEmail retry só do dono que enviou (onda 297B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mocks.getEmailLogs.mockResolvedValue([]);
  });

  it("429 da conta anterior grava o prazo para ela e não trava a conta nova", async () => {
    const pending = deferred<void>();
    mocks.sendWelcomeEmail.mockReturnValue(pending.promise);
    const view = setup("user-a");

    let sendPromise!: Promise<void>;
    act(() => {
      sendPromise = view.result.current.sendWelcomeEmail(
        "user-a",
        "a@exemplo.com",
        "A",
      );
    });
    view.rerender({ userId: "user-b" });

    await act(async () => {
      pending.reject(rateLimited());
      await expect(sendPromise).rejects.toBeInstanceOf(EmailDeliveryError);
    });

    expect(view.result.current.isRetryCoolingDown).toBe(false);
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("email", "user-b")),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("email", "user-a")),
    ).not.toBeNull();
  });

  it("envio com uid diferente do dono do hook não grava nem trava a conta da tela", async () => {
    mocks.sendWelcomeEmail.mockRejectedValue(rateLimited());
    const view = setup("user-b");

    await act(async () => {
      await expect(
        view.result.current.sendWelcomeEmail("user-a", "a@exemplo.com", "A"),
      ).rejects.toBeInstanceOf(EmailDeliveryError);
    });

    expect(view.result.current.isRetryCoolingDown).toBe(false);
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("email", "user-b")),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("email", "user-a")),
    ).not.toBeNull();
  });

  it("429 da conta ativa continua ligando a contagem e persistindo o prazo dela", async () => {
    mocks.sendWelcomeEmail.mockRejectedValue(rateLimited());
    const view = setup("user-a");

    await act(async () => {
      await expect(
        view.result.current.sendWelcomeEmail("user-a", "a@exemplo.com", "A"),
      ).rejects.toBeInstanceOf(EmailDeliveryError);
    });

    expect(view.result.current.isRetryCoolingDown).toBe(true);
    expect(view.result.current.retryCountdownSeconds).toBeGreaterThan(0);
    expect(
      window.sessionStorage.getItem(retryDeadlineStorageKey("email", "user-a")),
    ).not.toBeNull();
  });
});
