import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

let context: {
  businessId: string;
  business: Record<string, unknown>;
  publicUrl: string | null;
};

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => context,
}));

vi.mock("@/modules/business/dashboard/hooks/useBusinessGallery", () => ({
  useBusinessGallery: () => ({
    maxPhotos: 12,
    query: { isPending: false, isError: false, isSuccess: true, refetch: vi.fn(), data: [] },
    upload: { isPending: false, mutate: vi.fn() },
    remove: { isPending: false, mutate: vi.fn() },
    feature: { isPending: false, mutate: vi.fn() },
    reorder: { isPending: false, mutate: vi.fn() },
  }),
}));

import BusinessPhotosPage from "./BusinessPhotosPage";

function renderPage(status: string, publicUrl: string | null) {
  context = {
    businessId: "empresa-1",
    business: {
      business_data_id: "dados-1",
      profile_id: "empresa-1",
      name: "Padaria Central",
      category: "alimentacao",
      status,
      banner_url: null,
      logo_url: null,
      location: null,
      business_city: "Salvador",
      business_state: "BA",
    },
    publicUrl,
  };
  return render(
    <MemoryRouter>
      <BusinessPhotosPage />
    </MemoryRouter>,
  );
}

describe("BusinessPhotosPage — página pública só com empresa ativa (onda 315A)", () => {
  it.each(["pending", "suspended", "inactive", "deleted"])(
    "status %s: sem link público, com mensagem do SSOT e prévia não-pública",
    (status) => {
      renderPage(status, "/empresas/padaria-central");
      expect(screen.queryByRole("link", { name: /Ver página pública/ })).toBeNull();
      expect(screen.getByText(/página pública|desativada/i)).toBeTruthy();
      expect(screen.queryByLabelText("Pré-visualização pública")).toBeNull();
    },
  );

  it("ativa com URL: link público presente e prévia pública", () => {
    renderPage("active", "/empresas/padaria-central");
    const link = screen.getByRole("link", { name: /Ver página pública/ });
    expect(link.getAttribute("href")).toBe("/empresas/padaria-central");
    expect(screen.getByLabelText("Pré-visualização pública")).toBeTruthy();
  });

  it("ativa sem URL (ou só espaços): sem link morto, mensagem de indisponível", () => {
    renderPage("active", "   ");
    expect(screen.queryByRole("link", { name: /Ver página pública/ })).toBeNull();
    expect(screen.getByText("Link público ainda não disponível.")).toBeTruthy();
  });
});
