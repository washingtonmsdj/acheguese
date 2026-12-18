import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import ContaHubPage from "./ContaHubPage";

const personalProfile = {
  id: "personal-1",
  user_id: "user-1",
  profile_type: "personal" as const,
  handle: "",
  display_name: "",
  avatar_url: "",
  is_public: false,
  verified: false,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const businessProfile = {
  id: "business-1",
  user_id: "user-1",
  profile_type: "business" as const,
  handle: "empresa-ativa",
  display_name: "Empresa Ativa",
  avatar_url: "https://example.com/empresa.png",
  is_public: true,
  verified: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

vi.mock("@/modules/profile/hooks/useProfileHub", () => ({
  useProfileHub: () => ({
    // Sessão com a empresa ativa: workspace, handle e verificação são dela.
    profile: businessProfile,
    activeProfile: businessProfile,
    allProfiles: [personalProfile, businessProfile],
    loading: false,
    error: null,
    isVerified: true,
    canOpenPublicProfile: true,
    handle: "empresa-ativa",
    territoryLabel: "Salvador",
    user: { email: "pessoa@example.com" },
    account: null,
    identity: null,
    context: null,
    notifications: { unread: 0, highPriority: 0, urgentPriority: 0 },
    businessModules: [],
    nextActions: [],
    verificationStatus: null,
    verificationRejectionReason: null,
    handleAvatarChange: vi.fn(),
    handleSwitchProfile: vi.fn(),
    refreshWorkspace: vi.fn(),
    appUrls: {
      home: "/",
      profile: {
        edit: (id: string) => `/conta/editar/${id}`,
        addresses: "/conta/enderecos",
        preferences: "/conta/preferencias",
        account: "/conta/seguranca",
        settings: () => "/conta/perfil/configuracoes",
        public: (handle: string) => `/u/${handle}`,
        businesses: "/central",
      },
    },
  }),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ signOut: vi.fn() }),
}));

vi.mock("@/modules/profile/components/AccountSettingsShell", () => ({
  AccountSettingsShell: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/modules/profile/components/ManagedProfilesPanel", () => ({
  ManagedProfilesPanel: () => null,
}));

describe("ContaHubPage — identidade do cabeçalho (onda 294)", () => {
  it("não mistura nome/handle/verificação da empresa ativa no perfil pessoal vazio", () => {
    render(
      <HelmetProvider>
        <MemoryRouter>
          <ContaHubPage />
        </MemoryRouter>
      </HelmetProvider>,
    );

    // Pessoal sem nome: estado honesto, nunca o nome da empresa ativa.
    expect(screen.getByRole("heading", { name: "Minha conta" })).toBeTruthy();
    expect(screen.queryByText("@empresa-ativa")).toBeNull();
    expect(screen.queryByLabelText("Perfil verificado")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ver público/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Ver perfil público/ }),
    ).toBeNull();
  });
});
