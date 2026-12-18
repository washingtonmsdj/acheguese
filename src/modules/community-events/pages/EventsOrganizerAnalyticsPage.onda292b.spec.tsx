import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 292B (resíduo 286B/289B) — Analytics do organizador era o último
 * consumidor de getEventById (não-strict): falha de leitura virava null
 * e a página afirmava "Evento nao encontrado" (erro != não-encontrado).
 * Agora usa getEventByIdStrict: erro mostra alerta + retry (stale
 * preservado); não-encontrado só quando a consulta responde vazia.
 */

const state = vi.hoisted(() => ({
  getEventByIdStrict: vi.fn(),
  getEventById: vi.fn(),
}));

vi.mock("@/core/community-events", () => ({
  eventRuntimeService: {
    getEventByIdStrict: state.getEventByIdStrict,
    getEventById: state.getEventById,
  },
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ eventId: "event-1" }),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../components/EventAnalyticsCard", () => ({
  EventAnalyticsCard: ({ event }: { event: { title: string } }) => (
    <div>analytics:{event.title}</div>
  ),
}));

vi.mock("../components/EventNotFound", () => ({
  EventNotFound: ({ message }: { message?: string }) => <div>{message}</div>,
}));

vi.mock("../utils/eventAdapters", () => ({
  mapCommunityEventToEvent: (row: { title: string }) => row,
}));

import EventsOrganizerAnalyticsPage from "./EventsOrganizerAnalyticsPage";

function renderPage(client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})) {
  return render(
    <QueryClientProvider client={client}>
      <EventsOrganizerAnalyticsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.getEventByIdStrict.mockReset();
  state.getEventById.mockReset();
});

describe("EventsOrganizerAnalyticsPage — erro != não-encontrado (onda292b)", () => {
  it("falha de leitura: alerta + retry, nunca 'nao encontrado'; retry recupera", async () => {
    state.getEventByIdStrict
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ title: "Festa" });
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Nao foi possivel carregar/,
    );
    expect(screen.queryByText(/nao encontrado/i)).not.toBeInTheDocument();
    expect(state.getEventById).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(await screen.findByText("analytics:Festa")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("não-encontrado real (consulta vazia): continua EventNotFound, sem alerta", async () => {
    state.getEventByIdStrict.mockResolvedValue(null);
    renderPage();

    expect(
      await screen.findByText(/Evento nao encontrado para analytics/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sucesso: mostra analytics sem alerta", async () => {
    state.getEventByIdStrict.mockResolvedValue({ title: "Festa" });
    renderPage();

    expect(await screen.findByText("analytics:Festa")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("erro com stale em cache: mantém analytics e avisa desatualização", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 0 } },
    });
    client.setQueryData(["events-organizer-analytics", "event-1"], {
      title: "Festa",
    });
    state.getEventByIdStrict.mockRejectedValue(new Error("network down"));
    renderPage(client);

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/desatualizados/),
    );
    expect(screen.getByText("analytics:Festa")).toBeInTheDocument();
    expect(screen.queryByText(/nao encontrado/i)).not.toBeInTheDocument();
  });
});
