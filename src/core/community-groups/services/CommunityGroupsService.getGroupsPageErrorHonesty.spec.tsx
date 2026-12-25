import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 303B comunidade1 — erro de leitura de grupos nao e lista vazia.
// getGroupsPage engolia o erro da RPC e devolvia pagina vazia/total 0:
// a pagina de grupos afirmava "Nenhum grupo encontrado" e o overview
// "Nenhum grupo ativo" numa falha de rede/RLS, sem retry.

const rpcMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getRequiredActiveProfile: vi.fn() },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { CommunityGroupsService } from "./CommunityGroupsService";
import { GruposList } from "@/shared/components/grupos/GruposList";

describe("CommunityGroupsService.getGroupsPage — erro != vazio", () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it("propaga o erro da RPC em vez de devolver pagina vazia", async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: new Error("network down"),
    });

    await expect(CommunityGroupsService.getGroupsPage({})).rejects.toThrow(
      "network down",
    );
  });

  it("sucesso vazio continua pagina vazia", async () => {
    rpcMock.mockResolvedValue({
      data: { items: [], total_count: 0, has_more: false, next_offset: null },
      error: null,
    });

    await expect(CommunityGroupsService.getGroupsPage({})).resolves.toEqual({
      items: [],
      totalCount: 0,
      hasMore: false,
      nextOffset: null,
    });
  });
});

describe("GruposList — estado de erro", () => {
  const baseProps = {
    groups: [],
    isLoading: false,
    tab: "todos" as const,
    getGroupHref: (id: string) => `/grupos/${id}`,
    onJoin: vi.fn(),
    onTabChange: vi.fn(),
  };

  it("erro sem grupos mostra erro + retry, nao 'nenhum grupo'", () => {
    const onRetry = vi.fn();
    render(
      <MemoryRouter>
        <GruposList {...baseProps} isError onRetry={onRetry} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os grupos",
    );
    expect(screen.queryByText("Nenhum grupo encontrado")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("vazio sem erro continua estado vazio", () => {
    render(
      <MemoryRouter>
        <GruposList {...baseProps} isError={false} onRetry={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Nenhum grupo encontrado")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
