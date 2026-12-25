import { afterEach, describe, expect, it, vi } from "vitest";

// Onda 304B (push): getCurrentBrowserSubscriptionEndpoint engolia a falha
// do service worker e devolvia null — indistinguível de "este navegador
// não está registrado". A tela então afirmava "falta ativar" diante de
// erro de leitura. Ausência legítima (sem registro/sem subscription)
// segue null; falha sobe para o chamador preservar o estado conhecido.

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(), functions: { invoke: vi.fn() } },
  readSupabaseFunctionHttpErrorBody: vi.fn(),
  resolveSupabaseFunctionErrorMessage: vi.fn(),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { PushService } from "../PushService";

function stubServiceWorker(getRegistration: () => Promise<unknown>) {
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration },
  });
  vi.spyOn(PushService, "isSupported").mockReturnValue(true);
}

describe("PushService endpoint do navegador (onda 304B)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falha do service worker sobe, não vira null", async () => {
    const boom = new Error("service worker indisponível");
    stubServiceWorker(async () => {
      throw boom;
    });
    await expect(
      PushService.getCurrentBrowserSubscriptionEndpoint(),
    ).rejects.toBe(boom);
  });

  it("ausência legítima segue null; endpoint presente é devolvido", async () => {
    stubServiceWorker(async () => undefined);
    await expect(
      PushService.getCurrentBrowserSubscriptionEndpoint(),
    ).resolves.toBeNull();

    stubServiceWorker(async () => ({
      pushManager: {
        getSubscription: async () => ({ endpoint: "endpoint-1" }),
      },
    }));
    await expect(
      PushService.getCurrentBrowserSubscriptionEndpoint(),
    ).resolves.toBe("endpoint-1");
  });
});
