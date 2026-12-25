import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EventsReadErrorBanner } from "../EventsReadErrorBanner";

// Onda 288B — consumidor de leitura de eventos: erro renderiza alerta +
// retry (nunca estado vazio); com stale, avisa que os dados exibidos
// podem estar desatualizados.

describe("EventsReadErrorBanner (onda288b)", () => {
  it("mostra alerta com a mensagem e retry dispara onRetry", () => {
    const onRetry = vi.fn();
    render(
      <EventsReadErrorBanner
        message="Não foi possível carregar os eventos do calendário."
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os eventos do calendário.",
    );
    expect(screen.queryByText(/desatualizados/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("com stale avisa que os dados exibidos podem estar desatualizados", () => {
    render(
      <EventsReadErrorBanner
        message="Não foi possível carregar seus eventos."
        hasStaleData
        onRetry={() => undefined}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/desatualizados/);
  });
});
