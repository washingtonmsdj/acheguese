import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  businessId: "biz-a",
  profileId: null as string | null,
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => ({
    businessId: state.businessId,
    business: { status: "active", profile_id: state.profileId },
    publicUrl: `/empresa/${state.businessId}`,
  }),
}));

vi.mock("@/core/profiles/components/ProfileMembersManager", () => ({
  ProfileMembersManager: ({ profileId }: { profileId: string }) => (
    <div data-testid="members-manager">{profileId}</div>
  ),
}));

vi.mock("../components/BusinessSettingsRiskAction", () => ({
  BusinessSettingsRiskAction: () => null,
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

describe("BusinessSettingsPage equipe sem perfil (onda 326A)", () => {
  beforeEach(() => {
    state.businessId = "biz-a";
    state.profileId = null;
  });

  it("sem profile_id a secao Equipe e acessos nao some: avisa indisponivel e nao monta o gestor", () => {
    renderSettings();

    expect(
      screen.getByRole("region", { name: "Equipe e acessos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/gestão de equipe ainda não está disponível/i),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("members-manager")).not.toBeInTheDocument();
  });

  it("com profile_id monta o gestor da empresa e nao mostra o aviso", () => {
    state.profileId = "profile-a";
    renderSettings();

    expect(screen.getByTestId("members-manager")).toHaveTextContent(
      "profile-a",
    );
    expect(
      screen.queryByText(/gestão de equipe ainda não está disponível/i),
    ).not.toBeInTheDocument();
  });

  it("trocar de empresa sem perfil para empresa com perfil troca aviso pelo gestor dela", () => {
    const { rerenderAs } = renderSettings();
    expect(
      screen.getByText(/gestão de equipe ainda não está disponível/i),
    ).toBeInTheDocument();

    state.businessId = "biz-b";
    state.profileId = "profile-b";
    rerenderAs();

    expect(screen.getByTestId("members-manager")).toHaveTextContent(
      "profile-b",
    );
    expect(
      screen.queryByText(/gestão de equipe ainda não está disponível/i),
    ).not.toBeInTheDocument();
  });
});
