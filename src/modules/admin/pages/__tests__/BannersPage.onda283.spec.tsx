import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  getAllBanners: vi.fn(),
  createBanner: vi.fn(),
  updateBanner: vi.fn(),
  deleteBanner: vi.fn(),
  toggleBannerStatus: vi.fn(),
  uploadBannerImage: vi.fn(),
}));

vi.mock("@/core/banners/services/BannerService", () => ({
  BannerService: svc,
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "u1" },
    activeProfile: { id: "p1" },
  }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: vi.fn(async () => true),
    ConfirmDialog: () => null,
  }),
}));

import BannersPage from "../BannersPage";

const banner = {
  id: "b1",
  title: "Promo bairro",
  image_url: "https://x/y.png",
  link_url: null,
  position: "top",
  priority: 2,
  is_active: true,
  starts_at: null,
  ends_at: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("BannersPage onda283", () => {
  beforeEach(() => vi.clearAllMocks());

  it("erro de carga nao vira 'nenhum banner' e oferece retry que recarrega", async () => {
    svc.getAllBanners
      .mockRejectedValueOnce(new Error("Erro ao carregar banners: rls"))
      .mockResolvedValueOnce([banner]);
    render(<BannersPage />);

    expect(await screen.findByText(/rls/)).toBeTruthy();
    expect(screen.queryByText("Nenhum banner cadastrado")).toBeNull();

    fireEvent.click(screen.getByText("Tentar novamente"));
    expect(await screen.findByText("Promo bairro")).toBeTruthy();
    expect(svc.getAllBanners).toHaveBeenCalledTimes(2);
  });

  it("lista sem pagina n/a nem contadores fantasma; vazio so sem erro", async () => {
    svc.getAllBanners.mockResolvedValue([]);
    render(<BannersPage />);
    expect(await screen.findByText("Nenhum banner cadastrado")).toBeTruthy();
    expect(screen.queryByText(/n\/a/)).toBeNull();
  });

  it("formulario sem seletor de Pagina/Descricao mortos, com Status fiado", async () => {
    svc.getAllBanners.mockResolvedValue([banner]);
    render(<BannersPage />);
    await screen.findByText("Promo bairro");
    expect(screen.queryByText(/Página:/)).toBeNull();
    expect(screen.queryByText(/👁️|🖱️/)).toBeNull();

    fireEvent.click(screen.getByText("Novo Banner"));
    expect(screen.queryByText("Página *")).toBeNull();
    expect(screen.queryByText("Descrição")).toBeNull();
    expect(screen.getByText("Status")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Posição *")).toBeTruthy());
  });
});
