import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const removeMutate = vi.fn();
let activeBusiness: "a" | "b" = "a";

const businesses = {
  a: {
    businessId: "empresa-a",
    business: {
      business_data_id: "dados-a",
      profile_id: "empresa-a",
      name: "Padaria A",
      category: "alimentacao",
      banner_url: null,
      logo_url: null,
      location: null,
      business_city: "Salvador",
      business_state: "BA",
    },
    publicUrl: null,
  },
  b: {
    businessId: "empresa-b",
    business: {
      business_data_id: "dados-b",
      profile_id: "empresa-b",
      name: "Mercado B",
      category: "mercado",
      banner_url: null,
      logo_url: null,
      location: null,
      business_city: "Salvador",
      business_state: "BA",
    },
    publicUrl: null,
  },
};

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => businesses[activeBusiness],
}));

vi.mock("@/modules/business/dashboard/hooks/useBusinessGallery", () => ({
  useBusinessGallery: (businessDataId: string) => ({
    maxPhotos: 12,
    query: {
      isPending: false,
      isError: false,
      isSuccess: true,
      refetch: vi.fn(),
      data: [
        {
          id: `foto-${businessDataId}`,
          image_url: "/images/fachada.jpg",
          caption: businessDataId === "dados-a" ? "Fachada A" : "Fachada B",
          is_featured: true,
        },
      ],
    },
    upload: { isPending: false, mutate: vi.fn() },
    remove: { isPending: false, mutate: removeMutate },
    feature: { isPending: false, mutate: vi.fn() },
    reorder: { isPending: false, mutate: vi.fn() },
  }),
}));

import BusinessPhotosPage from "./BusinessPhotosPage";

function renderPage() {
  return render(
    <MemoryRouter>
      <BusinessPhotosPage />
    </MemoryRouter>,
  );
}

describe("BusinessPhotosPage — troca de empresa", () => {
  beforeEach(() => {
    activeBusiness = "a";
    removeMutate.mockClear();
  });

  it("diálogo de remoção da empresa A não sobrevive à troca para a B", () => {
    const { rerender } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remover foto 1" }));
    expect(screen.getByText(/Foto: Fachada A/)).toBeTruthy();

    activeBusiness = "b";
    rerender(
      <MemoryRouter>
        <BusinessPhotosPage />
      </MemoryRouter>,
    );

    expect(screen.queryByText(/Foto: Fachada A/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(screen.getByText("Fachada B")).toBeTruthy();
    expect(removeMutate).not.toHaveBeenCalled();
  });

  it("foto ampliada da empresa A não sobrevive à troca para a B", () => {
    const { rerender } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Ampliar foto 1/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    activeBusiness = "b";
    rerender(
      <MemoryRouter>
        <BusinessPhotosPage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Fachada B")).toBeTruthy();
  });

  it("rerender na mesma empresa preserva o diálogo aberto", () => {
    const { rerender } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remover foto 1" }));
    rerender(
      <MemoryRouter>
        <BusinessPhotosPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Foto: Fachada A/)).toBeTruthy();
  });
});
