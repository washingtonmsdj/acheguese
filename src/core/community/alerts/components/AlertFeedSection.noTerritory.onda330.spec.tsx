import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 330B — Comunidade-2: território não resolvido (scope "none")
// desabilita a query de alertas (useAlerts enabled=false), então
// data=undefined e isLoading=false. Sem guarda, a seção afirmava
// "Nenhum alerta ativo nesta região" sem ter consultado região alguma
// — vazio falso numa afirmação de segurança. A seção gêmea de issues
// (IssueFeedSection) já retorna null nesse estado; alertas não.

const mocks = vi.hoisted(() => ({
  useAlerts: vi.fn(),
}));

vi.mock("../hooks/useAlerts", () => ({ useAlerts: mocks.useAlerts }));
vi.mock("../config/alertConfig", () => ({ COMMUNITY_ALERTS_ENABLED: true }));
vi.mock("./CreateAlertModal", () => ({ CreateAlertModal: () => null }));
vi.mock("./AlertCard", () => ({ AlertCard: () => null }));

import { AlertFeedSection } from "./AlertFeedSection";

describe("AlertFeedSection — sem território não é 'nenhum alerta' (onda 330B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("scope none não renderiza a seção nem afirma região sem alerta", () => {
    // Estado real de query desabilitada no React Query.
    mocks.useAlerts.mockReturnValue({ data: undefined, isLoading: false });
    const { container } = render(
      <AlertFeedSection territoryFilter={{ scope: "none" }} city="Salvador" />,
    );
    expect(screen.queryByText(/Nenhum alerta ativo/i)).toBeNull();
    expect(screen.queryByText(/Alertas da comunidade/i)).toBeNull();
    expect(container.firstChild).toBeNull();
  });

  it("território resolvido com vazio legítimo mantém 'nenhum alerta ativo'", () => {
    mocks.useAlerts.mockReturnValue({ data: [], isLoading: false });
    render(
      <AlertFeedSection
        territoryFilter={{ scope: "location", location_id: "loc-1" }}
        city="Salvador"
        locationId="loc-1"
      />,
    );
    expect(screen.getByText(/Nenhum alerta ativo nesta região/i)).toBeTruthy();
  });
});
