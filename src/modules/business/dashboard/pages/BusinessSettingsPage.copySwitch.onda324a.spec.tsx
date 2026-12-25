import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  businessId: "biz-a",
  writeText: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => ({
    businessId: state.businessId,
    business: { status: "active", profile_id: null },
    publicUrl: `/empresa/${state.businessId}`,
  }),
}));

vi.mock("@/core/profiles/components/ProfileMembersManager", () => ({
  ProfileMembersManager: () => null,
}));

vi.mock("../components/BusinessSettingsRiskAction", () => ({
  BusinessSettingsRiskAction: () => null,
}));

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError },
}));

import BusinessSettingsPage from "./BusinessSettingsPage";

function renderSettings() {
  const view = () => (
    <MemoryRouter>
      <BusinessSettingsPage />
    </MemoryRouter>
  );
  const result = render(view());
  return { ...result, rerenderAs: () => result.rerender(view()) };
}

function copyButton() {
  return screen.getByRole("button", { name: /Copiar link/ });
}

describe("BusinessSettingsPage copiar link (onda 324A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.businessId = "biz-a";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: state.writeText },
    });
  });

  it("copia da empresa A nao desabilita o botao da B nem anuncia sucesso nela", async () => {
    let resolveCopy!: () => void;
    state.writeText.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveCopy = resolve;
        }),
    );
    const { rerenderAs } = renderSettings();

    fireEvent.click(copyButton());
    expect(state.writeText).toHaveBeenCalledWith(
      expect.stringContaining("/empresa/biz-a"),
    );
    expect(copyButton()).toBeDisabled();

    // A shell troca de empresa sem remontar a tela.
    state.businessId = "biz-b";
    rerenderAs();

    // O pendente e da A: o botao da B nao nasce desabilitado.
    expect(copyButton()).not.toBeDisabled();

    await act(async () => {
      resolveCopy();
    });

    // O sucesso da A nao e anunciado no contexto da B.
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(copyButton()).not.toBeDisabled();
  });

  it("falha da copia da A apos troca nao anuncia erro na B", async () => {
    let rejectCopy!: (reason: Error) => void;
    state.writeText.mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectCopy = reject;
        }),
    );
    const { rerenderAs } = renderSettings();

    fireEvent.click(copyButton());

    state.businessId = "biz-b";
    rerenderAs();
    expect(copyButton()).not.toBeDisabled();

    await act(async () => {
      rejectCopy(new Error("clipboard negado"));
    });

    expect(toastError).not.toHaveBeenCalled();
    expect(copyButton()).not.toBeDisabled();
  });

  it("conclusao da A apos troca nao limpa o pendente iniciado na B", async () => {
    const resolvers: Array<() => void> = [];
    state.writeText.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { rerenderAs } = renderSettings();

    fireEvent.click(copyButton());

    state.businessId = "biz-b";
    rerenderAs();
    fireEvent.click(copyButton());
    expect(state.writeText).toHaveBeenLastCalledWith(
      expect.stringContaining("/empresa/biz-b"),
    );
    expect(copyButton()).toBeDisabled();

    // A copia da A termina: nao libera o botao da B em voo.
    await act(async () => {
      resolvers[0]();
    });
    expect(copyButton()).toBeDisabled();
    expect(toastSuccess).not.toHaveBeenCalled();

    await act(async () => {
      resolvers[1]();
    });
    expect(copyButton()).not.toBeDisabled();
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("sem troca, falha anuncia erro e o botao volta", async () => {
    state.writeText.mockRejectedValue(new Error("clipboard negado"));
    renderSettings();

    await act(async () => {
      fireEvent.click(copyButton());
    });

    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(copyButton()).not.toBeDisabled();
  });
});
