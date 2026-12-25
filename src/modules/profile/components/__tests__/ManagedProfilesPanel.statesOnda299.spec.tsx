import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ManagedProfilesPanel } from "@/modules/profile/components/ManagedProfilesPanel";
import type { Profile } from "@/core/profiles/services/multi-profile/types";

const contextState = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => contextState.current,
}));

const personalProfile = {
  id: "profile-1",
  profile_type: "personal",
  display_name: "Pessoa Teste",
  handle: "pessoa",
  is_public: false,
  avatar_url: null,
  bio: null,
  short_bio: null,
  neighborhood: null,
  city: null,
  verified: false,
} as unknown as Profile;

function setContext(overrides: Record<string, unknown>) {
  contextState.current = {
    activeProfile: null,
    contextualProfile: null,
    effectiveProfile: null,
    allProfiles: [],
    loading: false,
    error: null,
    switchProfile: vi.fn(async () => true),
    setModuleContext: vi.fn(),
    refetch: vi.fn(async () => undefined),
    ...overrides,
  };
}

function renderPanel() {
  return render(
    <MemoryRouter>
      <ManagedProfilesPanel />
    </MemoryRouter>,
  );
}

describe("ManagedProfilesPanel — estados de leitura (onda 299A)", () => {
  beforeEach(() => {
    setContext({});
  });

  it("carregando sem perfis não afirma que nenhum perfil existe", () => {
    setContext({ loading: true });
    renderPanel();

    expect(screen.getByText(/carregando seus perfis/i)).toBeInTheDocument();
    expect(screen.queryByText(/nenhum perfil encontrado/i)).not.toBeInTheDocument();
  });

  it("erro de leitura sem perfis mostra alerta com retry, não vazio", () => {
    const refetch = vi.fn(async () => undefined);
    setContext({ error: "Não foi possível carregar os perfis.", refetch });
    renderPanel();

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByText(/nenhum perfil encontrado/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("erro com lista conhecida mantém os perfis e oferece retry", () => {
    setContext({
      allProfiles: [personalProfile],
      activeProfile: personalProfile,
      error: "Não foi possível carregar os perfis.",
    });
    renderPanel();

    expect(screen.getByText("Pessoa Teste")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeInTheDocument();
    expect(screen.queryByText(/nenhum perfil encontrado/i)).not.toBeInTheDocument();
  });

  it("vazio real (sem loading/erro) continua sendo vazio", () => {
    renderPanel();

    expect(screen.getByText(/nenhum perfil encontrado/i)).toBeInTheDocument();
  });
});
