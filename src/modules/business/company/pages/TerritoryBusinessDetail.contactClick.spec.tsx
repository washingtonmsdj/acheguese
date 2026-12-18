import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { SafeLink } from "@/shared/components/security/SafeLink";
import type { PublicSnapshotInstitutional } from "@/core/business/types/publicSnapshots";
import type { BusinessExtended } from "@/modules/business/company/sections/types";

import { TerritoryBusinessDetail } from "./TerritoryBusinessDetail";

vi.mock("@/core/maps/components/LazyMiniMap", () => ({
  LazyMiniMap: () => null,
}));

/**
 * Onda 287A — `AnalyticsService.trackClick` era órfão: a Central exibe
 * Cliques no WhatsApp/telefone/Como chegar, mas nenhum CTA da página
 * pública registrava o clique. O detalhe agora avisa `onContactClick`
 * em telefone, nos dois CTAs de WhatsApp e em Como chegar (antes de
 * abrir a rota); a página chama `trackClick` excluindo o dono, como já
 * fazia no `trackPageView`.
 */

const business = {
  id: "business-1",
  profile_id: "owner-profile",
  name: "Oficina Central",
  description: "Serviços locais.",
  category: "servicos",
  location_id: null,
  tem_delivery: false,
  aceita_cartao: false,
  aceita_pix: false,
} as unknown as BusinessExtended;

const institutional = {
  name: "Oficina Central",
  description: "Serviços locais.",
  category: "servicos",
  photos: [],
  addressText: "Rua A, 10",
  locationText: "Centro",
  phone: "(71) 3333-4444",
  whatsapp: "(71) 99999-8888",
  openStatus: { open: null, todayHours: null },
  rating: 0,
  reviewCount: 0,
  business,
} as unknown as PublicSnapshotInstitutional;

function renderDetail(onContactClick = vi.fn(), onRoute = vi.fn()) {
  render(
    <MemoryRouter>
      <TerritoryBusinessDetail
        business={business}
        institutional={institutional}
        products={[]}
        nearbyBusinesses={[]}
        openStatus={{ open: null, todayHours: null }}
        territoryName="Centro"
        territoryUrl="/ba/salvador/centro"
        businessDirectoryUrl="/ba/salvador/centro/empresas"
        isFavorite={false}
        isRecommended={false}
        recommendationLoading={false}
        onToggleFavorite={vi.fn()}
        onToggleRecommendation={vi.fn()}
        onShare={vi.fn()}
        onRoute={onRoute}
        onContactClick={onContactClick}
      />
    </MemoryRouter>,
  );
  return { onContactClick, onRoute };
}

describe("TerritoryBusinessDetail — onContactClick (onda 287A)", () => {
  it("avisa phone, whatsapp (2 CTAs) e directions antes de abrir a rota", () => {
    const { onContactClick, onRoute } = renderDetail();

    fireEvent.click(screen.getByText("Toque para ligar"));
    fireEvent.click(screen.getByRole("link", { name: /WhatsApp/ }));
    fireEvent.click(screen.getByRole("link", { name: /Entrar em contato/ }));
    fireEvent.click(screen.getByRole("button", { name: /Como chegar/ }));

    expect(onContactClick.mock.calls).toEqual([
      ["phone"],
      ["whatsapp"],
      ["whatsapp"],
      ["directions"],
    ]);
    expect(onRoute).toHaveBeenCalledTimes(1);
    expect(onContactClick.mock.invocationCallOrder[3]).toBeLessThan(
      onRoute.mock.invocationCallOrder[0],
    );
  });

  it("SafeLink repassa onClick e não dispara em URL bloqueada", () => {
    const onClick = vi.fn();
    render(
      <>
        <SafeLink href="https://wa.me/5571999998888" target="_blank" onClick={onClick}>
          WhatsApp seguro
        </SafeLink>
        <SafeLink href="javascript:alert(1)" onClick={onClick}>
          Link bloqueado
        </SafeLink>
      </>,
    );

    fireEvent.click(screen.getByRole("link", { name: "WhatsApp seguro" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Link bloqueado"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("a página liga o callback ao trackClick excluindo o dono", () => {
    const page = readFileSync(
      resolve(process.cwd(), "src/app/pages/EmpresaDetailLandingPage.tsx"),
      "utf8",
    );

    expect(page).toContain("onContactClick={handleContactClick}");
    expect(page).toContain(
      "void AnalyticsService.trackClick(institutionalBusinessDataId, type);",
    );
    expect(page).toContain(
      "if (activeProfile?.id === snapshotBusiness.profile_id) return;",
    );
  });
});
