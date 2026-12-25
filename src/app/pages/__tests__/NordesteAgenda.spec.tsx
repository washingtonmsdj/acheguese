import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicEvent } from "@/core/community-events/types";

const mocks = vi.hoisted(() => ({
  getEventsStrict: vi.fn(),
}));

vi.mock("@/core/community-events/services/EventReadService", () => ({
  eventsReadService: { getEventsStrict: mocks.getEventsStrict },
}));

import { AgendaSection } from "../NordesteAgenda";

function event(partial: Partial<PublicEvent>): PublicEvent {
  return {
    id: "evt-1",
    title: "Feira de artesanato",
    description: "",
    date: "2026-12-20T22:00:00.000Z",
    location: "Praça do Complexo",
    neighborhood: "Nordeste de Amaralina",
    organizer_profile_id: "org-1",
    category: "feira",
    current_participants: 0,
    status: "upcoming",
    created_at: "2026-12-17T00:00:00.000Z",
    updated_at: "2026-12-17T00:00:00.000Z",
    ...partial,
  };
}

function renderAgenda() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AgendaSection />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/**
 * Onda 279: /agenda sem hardcoded — lê `events` pela fonte SSOT,
 * erro ≠ vazio e erro tem retry.
 */
describe("AgendaSection (/agenda)", () => {
  beforeEach(() => {
    mocks.getEventsStrict.mockReset();
  });

  it("mostra carregando e depois o evento real da fonte, sem item fixo", async () => {
    mocks.getEventsStrict.mockResolvedValue([event({})]);
    renderAgenda();

    expect(screen.getByRole("status")).toHaveTextContent("Carregando a agenda");
    expect(await screen.findByText("Feira de artesanato")).toBeInTheDocument();
    expect(screen.getByText("Praça do Complexo")).toBeInTheDocument();
    expect(screen.getByText("Feira")).toBeInTheDocument();
    expect(mocks.getEventsStrict).toHaveBeenCalledWith({ upcoming: true });
    // Itens que viviam hardcoded no cliente não voltam.
    expect(screen.queryByText(/Copa da Favela/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Carnaval 2027/)).not.toBeInTheDocument();
  });

  it("fonte vazia é empty-state honesto, sem inventar evento", async () => {
    mocks.getEventsStrict.mockResolvedValue([]);
    renderAgenda();

    expect(
      await screen.findByText(/Nenhum evento com data confirmada/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("erro de leitura não vira vazio: alerta com retry que relê a fonte", async () => {
    mocks.getEventsStrict
      .mockRejectedValueOnce(new Error("rls/network"))
      .mockResolvedValueOnce([event({})]);
    renderAgenda();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a agenda agora.",
    );
    expect(
      screen.queryByText(/Nenhum evento com data confirmada/),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Feira de artesanato")).toBeInTheDocument();
    expect(mocks.getEventsStrict).toHaveBeenCalledTimes(2);
  });
});
