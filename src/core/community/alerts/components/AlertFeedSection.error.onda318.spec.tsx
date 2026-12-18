import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 318B — Comunidade-2: falha ao buscar alertas não pode ser exibida
// como "Nenhum alerta ativo nesta região" (afirmação de segurança falsa).

const mocks = vi.hoisted(() => ({
  useAlerts: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("../hooks/useAlerts", () => ({ useAlerts: mocks.useAlerts }));
vi.mock("../config/alertConfig", () => ({ COMMUNITY_ALERTS_ENABLED: true }));
vi.mock("./CreateAlertModal", () => ({ CreateAlertModal: () => null }));
vi.mock("./AlertCard", () => ({ AlertCard: () => null }));

import { AlertFeedSection } from "./AlertFeedSection";

const props = {
  territoryFilter: { scope: "location", location_id: "loc-1" } as never,
  city: "Salvador",
  locationId: "loc-1",
};

describe("AlertFeedSection — erro ≠ vazio (onda 318B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("erro de leitura mostra falha com retry, nunca 'nenhum alerta'", () => {
    mocks.useAlerts.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: mocks.refetch,
    });
    render(<AlertFeedSection {...props} />);
    expect(screen.queryByText(/Nenhum alerta ativo/i)).toBeNull();
    expect(screen.getByText(/Não foi possível carregar os alertas/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });

  it("vazio legítimo continua 'nenhum alerta ativo'", () => {
    mocks.useAlerts.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: mocks.refetch,
    });
    render(<AlertFeedSection {...props} />);
    expect(screen.getByText(/Nenhum alerta ativo nesta região/i)).toBeTruthy();
  });
});
