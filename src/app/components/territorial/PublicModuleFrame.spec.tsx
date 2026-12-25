import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
import { PublicModuleFrame } from "./PublicModuleFrame";

const session = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/core/session", () => ({ useSessionContext: () => session }));

const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PublicModuleFrame view="map">conteúdo</PublicModuleFrame>
      </MemoryRouter>
    </QueryClientProvider>,
  );

it("tem um main, um título e abas que levam ao território no ar", () => {
  open();
  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1, name: "Mapa" })).toBeInTheDocument();

  const tabs = within(screen.getByRole("navigation", { name: "Atalhos do território" }));
  expect(tabs.getByRole("link", { name: "Mapa" })).toHaveAttribute("aria-current", "page");
  expect(tabs.getByRole("link", { name: "Empresas" })).toHaveAttribute("href", LAUNCH_URLS.business);
  expect(tabs.getByRole("link", { name: "Buscar" })).toHaveAttribute("href", LAUNCH_URLS.search);
});

it("quem já entrou vê a conta, não o convite para entrar", () => {
  session.user = { id: "pessoa-1" };
  open();
  expect(screen.getByRole("link", { name: "Minha conta" })).toHaveAttribute("href", "/conta");
  expect(screen.queryByRole("link", { name: "Entrar" })).not.toBeInTheDocument();
});
