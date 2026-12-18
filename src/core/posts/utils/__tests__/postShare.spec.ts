import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: toastMock }));

import { shareLink } from "../postShare";

const URL_COMUNIDADE = "https://achegue.se/ba/salvador/pituba/comunidade";

function stubNavigator(value: Record<string, unknown>) {
  Object.defineProperty(window, "navigator", {
    value,
    configurable: true,
  });
}

describe("shareLink (onda297b — convite da comunidade sem clique morto)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("clipboard recusado avisa erro e não finge sucesso", async () => {
    stubNavigator({
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error("denied")),
      },
    });

    await expect(
      shareLink({
        url: URL_COMUNIDADE,
        copiedMessage: "Link copiado",
        errorMessage: "Não foi possível compartilhar a comunidade",
      }),
    ).resolves.toBe(false);

    expect(toastMock.error).toHaveBeenCalledWith(
      "Não foi possível compartilhar a comunidade",
    );
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("falha do share nativo (não cancelamento) avisa erro", async () => {
    stubNavigator({
      share: vi.fn().mockRejectedValue(new Error("share failed")),
    });

    await expect(
      shareLink({
        url: URL_COMUNIDADE,
        errorMessage: "Não foi possível compartilhar a comunidade",
      }),
    ).resolves.toBe(false);

    expect(toastMock.error).toHaveBeenCalledWith(
      "Não foi possível compartilhar a comunidade",
    );
  });

  it("cancelamento do share nativo (AbortError) é silencioso", async () => {
    const abort = new Error("cancelled");
    abort.name = "AbortError";
    stubNavigator({ share: vi.fn().mockRejectedValue(abort) });

    await expect(shareLink({ url: URL_COMUNIDADE })).resolves.toBe(false);

    expect(toastMock.error).not.toHaveBeenCalled();
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("sem share nem clipboard mostra o link para cópia manual", async () => {
    stubNavigator({});

    await expect(
      shareLink({
        url: URL_COMUNIDADE,
        manualCopyMessage: "Copie o link da comunidade",
      }),
    ).resolves.toBe(false);

    expect(toastMock.info).toHaveBeenCalledWith(
      "Copie o link da comunidade",
      expect.objectContaining({ description: URL_COMUNIDADE }),
    );
  });

  it("cópia no clipboard confirma sucesso só depois de copiar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ clipboard: { writeText } });

    await expect(
      shareLink({ url: URL_COMUNIDADE, copiedMessage: "Link copiado" }),
    ).resolves.toBe(true);

    expect(writeText).toHaveBeenCalledWith(URL_COMUNIDADE);
    expect(toastMock.success).toHaveBeenCalledWith("Link copiado", {
      description: URL_COMUNIDADE,
    });
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("url vazia avisa erro em vez de não fazer nada", async () => {
    stubNavigator({ clipboard: { writeText: vi.fn() } });

    await expect(
      shareLink({
        url: "",
        errorMessage: "Não foi possível compartilhar a comunidade",
      }),
    ).resolves.toBe(false);

    expect(toastMock.error).toHaveBeenCalledWith(
      "Não foi possível compartilhar a comunidade",
    );
  });
});
