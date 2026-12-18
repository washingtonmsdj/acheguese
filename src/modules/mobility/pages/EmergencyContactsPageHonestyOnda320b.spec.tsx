import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  profileId: "profile-1" as string | null,
  hook: {} as Record<string, unknown>,
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    activeProfile: state.profileId ? { id: state.profileId } : null,
  }),
}));
vi.mock("@/core/safety", () => ({
  useEmergencyContacts: () => state.hook,
}));
vi.mock("@/modules/mobility/components/MobilityOperationalSeo", () => ({
  MobilityOperationalSeo: () => null,
}));

import EmergencyContactsPage from "./EmergencyContactsPage";

const baseHook = () => ({
  contacts: [],
  loading: false,
  error: null,
  refetch: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  deleteContact: vi.fn(),
});

describe("EmergencyContactsPage: erro != vazio (onda320b)", () => {
  beforeEach(() => {
    state.profileId = "profile-1";
    state.hook = baseHook();
  });

  it("erro de leitura nao afirma nenhum contato cadastrado e oferece retry", () => {
    const refetch = vi.fn();
    state.hook = { ...baseHook(), error: "falha", refetch };
    render(<EmergencyContactsPage />);
    expect(
      screen.getByText(/Nao foi possivel carregar seus contatos/),
    ).toBeTruthy();
    expect(screen.queryByText(/Nenhum contato de emergencia cadastrado/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("sem perfil nao afirma vazio (leitura nem rodou)", () => {
    state.profileId = null;
    render(<EmergencyContactsPage />);
    expect(
      screen.getByText(/Nao foi possivel carregar seus contatos/),
    ).toBeTruthy();
    expect(screen.queryByText(/Nenhum contato de emergencia cadastrado/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  });

  it("vazio provado (sem erro, com perfil) segue afirmando nenhum contato", () => {
    render(<EmergencyContactsPage />);
    expect(
      screen.getByText(/Nenhum contato de emergencia cadastrado/),
    ).toBeTruthy();
  });

  it("contato lido segue renderizando", () => {
    state.hook = {
      ...baseHook(),
      contacts: [
        {
          id: "c1",
          name: "Mae",
          email: "mae@exemplo.com",
          phone: null,
          relationship: "Familiar",
          isPrimary: true,
        },
      ],
    };
    render(<EmergencyContactsPage />);
    expect(screen.getByText("Mae")).toBeTruthy();
    expect(screen.getByText("mae@exemplo.com")).toBeTruthy();
  });
});
