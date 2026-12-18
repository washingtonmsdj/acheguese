import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getRequirement, verifyChallenge, signOut, session } = vi.hoisted(
  () => ({
    getRequirement: vi.fn(),
    verifyChallenge: vi.fn(),
    signOut: vi.fn(),
    session: { user: null as { id: string } | null },
  }),
);

vi.mock("@/core/auth/services/MFAService", () => ({
  mfaService: {
    getMFAChallengeRequirement: getRequirement,
    verifyMFAChallenge: verifyChallenge,
  },
}));

vi.mock("@/core/auth/services/AuthService", () => ({
  AuthService: { signOut },
}));

vi.mock("@/core/session/hooks/useSessionContext", () => ({
  useSessionContext: () => ({
    user: session.user,
    activeProfile: null,
    profiles: [],
    isLoading: false,
    error: null,
    switchProfile: vi.fn(),
    refreshSession: vi.fn(),
  }),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));

import { MfaChallengeGate } from "./MfaChallengeGate";

function renderGate() {
  return render(
    <MfaChallengeGate>
      <div>conteúdo do app</div>
    </MfaChallengeGate>,
  );
}

describe("MfaChallengeGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = { id: "user-1" };
    signOut.mockResolvedValue(undefined);
  });

  it("blocks the app and demands the TOTP code for an AAL1 session", async () => {
    getRequirement.mockResolvedValue({ required: true, factorId: "factor-1" });

    renderGate();

    expect(
      await screen.findByRole("heading", { name: /confirme sua identidade/i }),
    ).toBeTruthy();
    expect(screen.queryByText("conteúdo do app")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /continuar sem|pular/i }),
    ).toBeNull();
  });

  it("lets an AAL2 / no-MFA session through", async () => {
    getRequirement.mockResolvedValue({ required: false, factorId: null });

    renderGate();

    expect(await screen.findByText("conteúdo do app")).toBeTruthy();
  });

  it("lets anonymous visitors through without consulting MFA", async () => {
    session.user = null;

    renderGate();

    expect(await screen.findByText("conteúdo do app")).toBeTruthy();
    expect(getRequirement).not.toHaveBeenCalled();
  });

  it("verifies the code and only then releases the app", async () => {
    getRequirement
      .mockResolvedValueOnce({ required: true, factorId: "factor-1" })
      .mockResolvedValueOnce({ required: false, factorId: null });
    verifyChallenge.mockResolvedValue(undefined);

    renderGate();

    const input = await screen.findByLabelText(/código de verificação/i);
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(
      screen.getByRole("button", { name: /verificar e continuar/i }),
    );

    expect(await screen.findByText("conteúdo do app")).toBeTruthy();
    expect(verifyChallenge).toHaveBeenCalledWith("factor-1", "123456");
  });

  it("keeps the gate closed with an honest error on an invalid code", async () => {
    getRequirement.mockResolvedValue({ required: true, factorId: "factor-1" });
    verifyChallenge.mockRejectedValue(new Error("Invalid TOTP code entered"));

    renderGate();

    const input = await screen.findByLabelText(/código de verificação/i);
    fireEvent.change(input, { target: { value: "000000" } });
    fireEvent.click(
      screen.getByRole("button", { name: /verificar e continuar/i }),
    );

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/inválido/i);
    expect(screen.queryByText("conteúdo do app")).toBeNull();
  });

  it("fails closed when the authority cannot be consulted, with retry", async () => {
    getRequirement
      .mockRejectedValueOnce(new Error("auth unavailable"))
      .mockResolvedValueOnce({ required: false, factorId: null });

    renderGate();

    expect(
      await screen.findByText(/acesso fica pausado/i),
    ).toBeTruthy();
    expect(screen.queryByText("conteúdo do app")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));

    expect(await screen.findByText("conteúdo do app")).toBeTruthy();
  });

  it("offers sign-out as the only exit besides verification", async () => {
    getRequirement.mockResolvedValue({ required: true, factorId: "factor-1" });

    renderGate();

    await screen.findByRole("heading", { name: /confirme sua identidade/i });
    fireEvent.click(screen.getByRole("button", { name: /sair da conta/i }));

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });
});
