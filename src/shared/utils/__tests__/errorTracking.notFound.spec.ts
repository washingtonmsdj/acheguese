import { afterEach, describe, expect, it, vi } from "vitest";

const captureSentryException = vi.fn();
const captureSentryMessage = vi.fn();
const addSentryBreadcrumb = vi.fn();

vi.mock("@/shared/config/sentryClient", () => ({
  captureSentryException,
  captureSentryMessage,
  addSentryBreadcrumb,
}));

const loggerInfo = vi.fn();

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    info: loggerInfo,
  },
}));

async function loadTrackNotFound() {
  vi.resetModules();
  const mod = await import("../errorTracking");
  return mod.trackNotFound;
}

afterEach(() => {
  vi.restoreAllMocks();
  captureSentryException.mockClear();
  captureSentryMessage.mockClear();
  addSentryBreadcrumb.mockClear();
  loggerInfo.mockClear();
});

describe("trackNotFound (404 sem ruído no Sentry)", () => {
  it("fora da amostra: só breadcrumb, nenhuma exceção nem mensagem", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const trackNotFound = await loadTrackNotFound();

    trackNotFound("/rota-inexistente");

    expect(addSentryBreadcrumb).toHaveBeenCalledTimes(1);
    expect(addSentryBreadcrumb).toHaveBeenCalledWith(
      "404: /rota-inexistente",
      "navigation",
      "warning",
      { pathname: "/rota-inexistente" },
    );
    expect(captureSentryMessage).not.toHaveBeenCalled();
    expect(captureSentryException).not.toHaveBeenCalled();
  });

  it("dentro da amostra: mensagem warning amostrada, nunca exceção", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.001);
    const trackNotFound = await loadTrackNotFound();

    trackNotFound("/link-quebrado");

    expect(addSentryBreadcrumb).toHaveBeenCalledTimes(1);
    expect(captureSentryMessage).toHaveBeenCalledTimes(1);
    expect(captureSentryMessage).toHaveBeenCalledWith(
      "404 page not found (sampled)",
      "warning",
      expect.objectContaining({ pathname: "/link-quebrado" }),
    );
    expect(captureSentryException).not.toHaveBeenCalled();
  });

  it("dedupe por pathname na sessão", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.001);
    const trackNotFound = await loadTrackNotFound();

    trackNotFound("/mesma-rota");
    trackNotFound("/mesma-rota");
    trackNotFound("/outra-rota");

    expect(addSentryBreadcrumb).toHaveBeenCalledTimes(2);
    expect(captureSentryMessage).toHaveBeenCalledTimes(2);
  });

  it("pathname com token/id nunca vaza para breadcrumb, mensagem ou logger", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.001);
    const trackNotFound = await loadTrackNotFound();

    trackNotFound("/auth/reset/token-secreto-123");
    trackNotFound("/pedidos/550e8400-e29b-41d4-a716-446655440000");

    const sent = JSON.stringify([
      addSentryBreadcrumb.mock.calls,
      captureSentryMessage.mock.calls,
      loggerInfo.mock.calls,
    ]);
    expect(sent).not.toContain("token-secreto-123");
    expect(sent).not.toContain("550e8400");
    expect(addSentryBreadcrumb).toHaveBeenCalledWith(
      "404: /auth/reset/:token",
      "navigation",
      "warning",
      { pathname: "/auth/reset/:token" },
    );
    expect(captureSentryMessage).toHaveBeenCalledWith(
      "404 page not found (sampled)",
      "warning",
      expect.objectContaining({ pathname: "/pedidos/:id" }),
    );
  });

  it("teto por sessão impede varredura ilimitada de rotas", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const trackNotFound = await loadTrackNotFound();

    for (let i = 0; i < 150; i += 1) {
      trackNotFound(`/varredura-${i}`);
    }

    expect(addSentryBreadcrumb).toHaveBeenCalledTimes(100);
    expect(captureSentryException).not.toHaveBeenCalled();
  });
});
