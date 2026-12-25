import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getAssurance = vi.fn();
const verifyStepUp = vi.fn();
const signOut = vi.fn();

vi.mock("@/core/auth/services/MFAService", () => ({
  mfaService: {
    getAssurance: (...args: unknown[]) => getAssurance(...args),
    verifyStepUp: (...args: unknown[]) => verifyStepUp(...args),
  },
}));

vi.mock("@/core/auth/services/AuthService", () => ({
  AuthService: { signOut: (...args: unknown[]) => signOut(...args) },
}));

import { MfaStepUpGate } from "../MfaStepUpGate";

function renderGate() {
  return render(
    <MemoryRouter initialEntries={["/conta/seguranca"]}>
      <MfaStepUpGate>
        <div>conteúdo protegido</div>
      </MfaStepUpGate>
    </MemoryRouter>,
  );
}

describe("MfaStepUpGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signOut.mockResolvedValue(undefined);
  });

  it("sem step-up necessário, libera o conteúdo", async () => {
    getAssurance.mockResolvedValue({
      currentLevel: "aal1",
      nextLevel: "aal1",
      needsStepUp: false,
    });
    renderGate();
    expect(await screen.findByText("conteúdo protegido")).toBeTruthy();
  });

  it("AAL1 com fator verificado bloqueia até o código correto", async () => {
    getAssurance.mockResolvedValue({
      currentLevel: "aal1",
      nextLevel: "aal2",
      needsStepUp: true,
    });
    verifyStepUp.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderGate();

    const input = await screen.findByLabelText("Código de segurança");
    expect(screen.queryByText("conteúdo protegido")).toBeNull();

    fireEvent.change(input, { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("conteúdo protegido")).toBeNull();

    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar código" }));
    expect(await screen.findByText("conteúdo protegido")).toBeTruthy();
    expect(verifyStepUp).toHaveBeenCalledTimes(2);
  });

  it("falha ao consultar assurance bloqueia com retry e saída (fail-closed)", async () => {
    getAssurance.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue({
      currentLevel: "aal2",
      nextLevel: "aal2",
      needsStepUp: false,
    });
    renderGate();

    expect(
      await screen.findByText(/Não foi possível confirmar a autenticação/),
    ).toBeTruthy();
    expect(screen.queryByText("conteúdo protegido")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("conteúdo protegido")).toBeTruthy();
  });

  it("sair da conta está disponível na tela de código", async () => {
    getAssurance.mockResolvedValue({
      currentLevel: "aal1",
      nextLevel: "aal2",
      needsStepUp: true,
    });
    renderGate();
    fireEvent.click(await screen.findByRole("button", { name: "Sair da conta" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });
});
