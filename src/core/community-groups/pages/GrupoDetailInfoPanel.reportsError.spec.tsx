import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B — painel do grupo (moderação): leitura de denúncias em erro ou
// carregando não pode afirmar "0 pendente(s) / Sem denúncias no momento".

const queryState: {
  data: { items: unknown[]; hasMore: boolean };
  isLoading: boolean;
  isError: boolean;
  refetch: ReturnType<typeof vi.fn>;
} = {
  data: { items: [], hasMore: false },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
};

vi.mock("@/core/community-groups/hooks/useGroupQueries", () => ({
  useGroupMessageReports: () => queryState,
  useUpdateGroupMessageReportStatus: () => ({
    mutateAsync: vi.fn(async () => undefined),
  }),
}));

import { GrupoDetailInfoPanel } from "./GrupoDetailInfoPanel";

function renderPanel() {
  return render(
    <GrupoDetailInfoPanel
      groupId="g1"
      group={{ name: "Grupo Teste", created_at: "2026-01-01T00:00:00Z" }}
      membersCount={3}
      canModerate
      onCopyShareLink={() => undefined}
    />,
  );
}

describe("GrupoDetailInfoPanel — fila de moderação honesta", () => {
  beforeEach(() => {
    queryState.data = { items: [], hasMore: false };
    queryState.isLoading = false;
    queryState.isError = false;
    queryState.refetch = vi.fn();
  });

  it("erro de leitura mostra falha + tentar novamente, nunca fila vazia", () => {
    queryState.isError = true;
    renderPanel();
    expect(screen.getByText(/Não foi possível carregar as denúncias/)).toBeTruthy();
    expect(screen.queryByText(/Sem denúncias no momento/)).toBeNull();
    expect(screen.queryByText(/0 denúncia\(s\) pendente\(s\)/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(queryState.refetch).toHaveBeenCalledTimes(1);
  });

  it("carregando não afirma fila vazia", () => {
    queryState.isLoading = true;
    renderPanel();
    expect(screen.getByText(/Carregando denúncias/)).toBeTruthy();
    expect(screen.queryByText(/Sem denúncias no momento/)).toBeNull();
  });

  it("sucesso vazio continua afirmando sem denúncias", () => {
    renderPanel();
    expect(screen.getByText(/Sem denúncias no momento/)).toBeTruthy();
    expect(screen.getByText(/0 denúncia\(s\) pendente\(s\)/)).toBeTruthy();
  });
});
