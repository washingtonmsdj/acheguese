import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));

import { shareGroupLink } from "../groupShareLink";

const shareUrl = "https://achegue.se/ba/salvador/nordeste/comunidade/grupos/g1";
const input = { shareUrl, groupName: "Vizinhos", canShareLink: true };

function stubNavigator(value: Record<string, unknown>) {
  vi.stubGlobal("navigator", value);
}

describe("shareGroupLink (onda 326B)", () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("cancelar o share nativo não é erro nem copia o link", async () => {
    const abort = new Error("cancelled");
    abort.name = "AbortError";
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({
      share: vi.fn().mockRejectedValue(abort),
      clipboard: { writeText },
    });

    await expect(shareGroupLink(input)).resolves.toBe("cancelled");
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("falha do share nativo cai para o clipboard em vez de só avisar erro", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({
      share: vi.fn().mockRejectedValue(new Error("share indisponível")),
      clipboard: { writeText },
    });

    await expect(shareGroupLink(input)).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledWith(shareUrl);
    expect(toast.success).toHaveBeenCalledWith("Link do grupo copiado");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sem share nem clipboard mostra o link para cópia manual", async () => {
    stubNavigator({});

    await expect(shareGroupLink(input)).resolves.toBe("manual");
    expect(toast.info).toHaveBeenCalledWith(
      "Copie o link do grupo",
      expect.objectContaining({ description: shareUrl }),
    );
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("falha do clipboard avisa erro e nunca sucesso", async () => {
    stubNavigator({
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error("permissão negada")),
      },
    });

    await expect(
      shareGroupLink({ ...input, canShareLink: false }),
    ).resolves.toBe("failed");
    expect(toast.error).toHaveBeenCalledWith(
      "Não foi possível compartilhar o link do grupo",
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("share nativo com sucesso não mostra toast de cópia", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share, clipboard: { writeText: vi.fn() } });

    await expect(shareGroupLink(input)).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ url: shareUrl }),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
