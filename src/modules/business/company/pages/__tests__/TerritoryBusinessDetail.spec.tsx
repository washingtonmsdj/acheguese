import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { TerritoryBusinessDetail } from "../TerritoryBusinessDetail";

vi.mock("@/core/maps/components/LazyMiniMap", () => ({
  LazyMiniMap: () => <div data-testid="mini-map" />,
}));

type Props = ComponentProps<typeof TerritoryBusinessDetail>;

function renderDetail(
  institutional: Partial<Props["institutional"]> = {},
  props: Partial<Props> = {},
) {
  const business = { id: "b1", name: "Oficina Exemplo", category: "servicos" } as Props["business"];
  return render(
    <MemoryRouter>
      <TerritoryBusinessDetail
        business={business}
        institutional={{ name: business.name, photos: [], ...institutional } as Props["institutional"]}
        products={[]}
        nearbyBusinesses={[]}
        openStatus={{ open: false, todayHours: null, unknown: true } as unknown as Props["openStatus"]}
        territoryName="Santa Cruz"
        territoryUrl="/ba/salvador/santa-cruz"
        businessDirectoryUrl="/ba/salvador/santa-cruz/empresas"
        isAuthenticated={false}
        isFavorite={false}
        favoriteLoading={false}
        isRecommended={false}
        recommendationLoading={false}
        onToggleFavorite={vi.fn()}
        onToggleRecommendation={vi.fn()}
        onShare={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("TerritoryBusinessDetail", () => {
  it("não mostra nota, status nem seções sem dado", () => {
    renderDetail();
    expect(screen.queryByText("0,0")).not.toBeInTheDocument();
    expect(screen.queryByText(/aberto|fechado|não confirmado/i)).not.toBeInTheDocument();
    for (const name of ["Produtos", "Fotos", "Horários"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
  });

  it("sem sessão e sem contato, convida a entrar e volta para a empresa", () => {
    renderDetail();
    const [link] = screen.getAllByRole("link", { name: "Entrar para ver o contato" });
    expect(link.getAttribute("href")).toMatch(/login/);
  });

  it("com sessão e sem contato, não promete contato", () => {
    renderDetail({}, { isAuthenticated: true });
    expect(screen.queryByRole("link", { name: /ver o contato/ })).not.toBeInTheDocument();
  });

  it("mostra o WhatsApp como ação principal quando ele existe", () => {
    renderDetail({ whatsapp: "71999990000" }, { isAuthenticated: true });
    const [link] = screen.getAllByRole("link", { name: "Chamar no WhatsApp" });
    expect(link.getAttribute("href")).toContain("wa.me");
  });

  it("mostra a nota só quando há avaliação de verdade", () => {
    renderDetail({ rating: 4.6, reviewCount: 12 });
    expect(screen.getAllByText("4,6", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getByText("(12 avaliações)")).toBeInTheDocument();
  });
});
