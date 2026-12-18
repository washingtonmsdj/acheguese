import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  businessId: "biz-a",
  generatePNG: vi.fn(),
  downloadImage: vi.fn(),
  copyToClipboard: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({
    businessId: state.businessId,
    business: { slug: state.businessId },
    premiumUrl: `/p/${state.businessId}`,
    publicUrl: `/empresa/${state.businessId}`,
    entitlements: { canUseShortPremiumLink: true },
  }),
}));

vi.mock("@/core/qr", () => ({
  QrImageGenerator: {
    generatePNG: state.generatePNG,
    downloadImage: state.downloadImage,
    copyToClipboard: state.copyToClipboard,
  },
}));

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError },
}));

import BusinessPremiumSitePage from "./BusinessPremiumSitePage";

function renderPage() {
  const view = () => <BusinessPremiumSitePage />;
  const result = render(view());
  return { ...result, rerenderAs: () => result.rerender(view()) };
}

const qrButton = () => screen.getByRole("button", { name: /QR Code|Gerando/ });
const copyButton = () => screen.getByRole("button", { name: /Copiar link curto/ });

describe("BusinessPremiumSitePage QR/copiar (onda 325A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.businessId = "biz-a";
  });

  it("QR da empresa A nao bloqueia a B nem baixa/anuncia nela apos troca", async () => {
    let resolveQr!: (value: string) => void;
    state.generatePNG.mockImplementation(
      () => new Promise<string>((resolve) => { resolveQr = resolve; }),
    );
    const { rerenderAs } = renderPage();

    fireEvent.click(qrButton());
    expect(qrButton()).toBeDisabled();

    // A shell troca de empresa sem remontar a tela.
    state.businessId = "biz-b";
    rerenderAs();
    expect(qrButton()).not.toBeDisabled();
    expect(qrButton()).toHaveTextContent("Gerar QR Code");

    await act(async () => { resolveQr("data:image/png;base64,AAA"); });

    // Download/toast da A nao acontecem no contexto da B.
    expect(state.downloadImage).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(qrButton()).not.toBeDisabled();
  });

  it("copia da empresa A nao bloqueia a B nem anuncia sucesso nela", async () => {
    let resolveCopy!: () => void;
    state.copyToClipboard.mockImplementation(
      () => new Promise<void>((resolve) => { resolveCopy = resolve; }),
    );
    const { rerenderAs } = renderPage();

    fireEvent.click(copyButton());
    expect(state.copyToClipboard).toHaveBeenCalledWith(
      expect.stringContaining("/p/biz-a"),
    );
    expect(copyButton()).toBeDisabled();

    state.businessId = "biz-b";
    rerenderAs();
    expect(copyButton()).not.toBeDisabled();

    await act(async () => { resolveCopy(); });
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(copyButton()).not.toBeDisabled();
  });

  it("conclusao do QR da A nao limpa o pendente iniciado na B", async () => {
    const resolvers: Array<(value: string) => void> = [];
    state.generatePNG.mockImplementation(
      () => new Promise<string>((resolve) => { resolvers.push(resolve); }),
    );
    const { rerenderAs } = renderPage();

    fireEvent.click(qrButton());
    state.businessId = "biz-b";
    rerenderAs();
    fireEvent.click(qrButton());
    expect(state.generatePNG).toHaveBeenLastCalledWith(
      expect.stringContaining("/p/biz-b"),
      expect.anything(),
    );
    expect(qrButton()).toBeDisabled();

    await act(async () => { resolvers[0]("data:image/png;base64,AAA"); });
    expect(qrButton()).toBeDisabled();
    expect(state.downloadImage).not.toHaveBeenCalled();

    await act(async () => { resolvers[1]("data:image/png;base64,BBB"); });
    expect(qrButton()).not.toBeDisabled();
    expect(state.downloadImage).toHaveBeenCalledTimes(1);
    expect(state.downloadImage).toHaveBeenCalledWith(
      "data:image/png;base64,BBB",
      "qr-biz-b.png",
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("sem troca, falha da copia anuncia erro e o botao volta; duplo clique nao duplica", async () => {
    let rejectCopy!: (reason: Error) => void;
    state.copyToClipboard.mockImplementation(
      () => new Promise<void>((_resolve, reject) => { rejectCopy = reject; }),
    );
    renderPage();

    fireEvent.click(copyButton());
    fireEvent.click(copyButton());
    expect(state.copyToClipboard).toHaveBeenCalledTimes(1);

    await act(async () => { rejectCopy(new Error("clipboard negado")); });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(copyButton()).not.toBeDisabled();
  });
});
