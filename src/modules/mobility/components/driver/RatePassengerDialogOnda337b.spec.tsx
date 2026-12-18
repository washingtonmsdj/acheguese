import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RatePassengerDialog } from "./RatePassengerDialog";

function chooseAll() {
  fireEvent.click(screen.getByLabelText("4 estrelas em Avaliação geral"));
  fireEvent.click(screen.getByLabelText("3 estrelas em Comportamento"));
  fireEvent.click(screen.getByLabelText("5 estrelas em Pontualidade"));
  fireEvent.click(screen.getByLabelText("2 estrelas em Pagamento"));
}

describe("RatePassengerDialog (onda 337B mobilidade2)", () => {
  it("abre sem nota inventada: enviar desabilitado ate escolher todas", () => {
    const onSubmit = vi.fn(async () => {});
    render(
      <RatePassengerDialog
        open
        onOpenChange={vi.fn()}
        onSubmit={onSubmit}
        passengerName="Ana"
      />,
    );

    const submit = screen.getByRole("button", { name: /Enviar avaliação/ });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(
      screen.getByText("Selecione todas as notas para enviar a avaliação."),
    ).toBeTruthy();
    fireEvent.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();

    // Escolher so a geral nao basta: sub-notas nao copiam a geral.
    fireEvent.click(screen.getByLabelText("4 estrelas em Avaliação geral"));
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });

  it("envia exatamente as notas escolhidas e fecha no sucesso", async () => {
    const onSubmit = vi.fn(async () => {});
    const onOpenChange = vi.fn();
    render(
      <RatePassengerDialog
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        passengerName="Ana"
      />,
    );

    chooseAll();
    fireEvent.change(screen.getByLabelText("Comentário (opcional)"), {
      target: { value: "  tranquilo  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar avaliação/ }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      rating: 4,
      behavior_rating: 3,
      punctuality_rating: 5,
      payment_rating: 2,
      comment: "tranquilo",
    });
  });

  it("erro nao fecha nem apaga: mostra falha e permite tentar de novo", async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(undefined);
    const onOpenChange = vi.fn();
    render(
      <RatePassengerDialog
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        passengerName="Ana"
      />,
    );

    chooseAll();
    fireEvent.change(screen.getByLabelText("Comentário (opcional)"), {
      target: { value: "atrasou" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar avaliação/ }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(
      (screen.getByLabelText("Comentário (opcional)") as HTMLTextAreaElement)
        .value,
    ).toBe("atrasou");

    fireEvent.click(screen.getByRole("button", { name: /Enviar avaliação/ }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("dois cliques no mesmo tick enviam uma vez so", async () => {
    let resolveSubmit: () => void = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );
    render(
      <RatePassengerDialog
        open
        onOpenChange={vi.fn()}
        onSubmit={onSubmit}
        passengerName="Ana"
      />,
    );

    chooseAll();
    const submit = screen.getByRole("button", { name: /Enviar avaliação/ });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    resolveSubmit();
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /Enviar avaliação/ }) as HTMLButtonElement)
          .disabled,
      ).toBe(true),
    );
  });

  it("fechamento programatico nao vaza notas/comentario p/ proxima corrida", () => {
    const props = {
      onOpenChange: vi.fn(),
      onSubmit: vi.fn(async () => {}),
    };
    const { rerender } = render(
      <RatePassengerDialog open passengerName="Ana" {...props} />,
    );
    chooseAll();
    fireEvent.change(screen.getByLabelText("Comentário (opcional)"), {
      target: { value: "da Ana" },
    });

    rerender(
      <RatePassengerDialog open={false} passengerName="Ana" {...props} />,
    );
    rerender(<RatePassengerDialog open passengerName="Beto" {...props} />);

    expect(
      (screen.getByRole("button", { name: /Enviar avaliação/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Comentário (opcional)") as HTMLTextAreaElement)
        .value,
    ).toBe("");
  });
});
