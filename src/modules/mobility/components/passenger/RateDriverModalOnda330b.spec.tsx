import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RateDriverModal } from "./RateDriverModal";

type RideProp = React.ComponentProps<typeof RateDriverModal>["ride"];

function ride(id: string): RideProp {
  return {
    id,
    driver: { name: "Ana", vehicle_model: "Onix", vehicle_plate: "ABC1D23" },
  } as RideProp;
}

function submitButton() {
  return screen.getByRole("button", {
    name: /Enviar avaliação|Enviando/,
  }) as HTMLButtonElement;
}

function chooseRating(value: number) {
  fireEvent.click(
    screen.getByRole("radio", {
      name: new RegExp(`Avaliar com ${value} estrela`),
    }),
  );
}

describe("RateDriverModal (onda 330B — nota escolhida, falha visível, sem vazar entre corridas)", () => {
  it("sem nota escolhida não envia: nenhuma estrela pré-marcada inventa 5", () => {
    const onRate = vi.fn(async () => ({ success: true }));
    render(<RateDriverModal ride={ride("ride-1")} onClose={vi.fn()} onRate={onRate} />);

    for (const star of screen.getAllByRole("radio")) {
      expect(star.getAttribute("aria-checked")).toBe("false");
    }
    expect(submitButton().disabled).toBe(true);
    fireEvent.click(submitButton());
    expect(onRate).not.toHaveBeenCalled();
  });

  it("falha (success:false) mostra alerta, não fecha, preserva nota/comentário e retry fecha", async () => {
    const onClose = vi.fn();
    const onRate = vi
      .fn()
      .mockResolvedValueOnce({ success: false })
      .mockResolvedValueOnce({ success: true });
    render(<RateDriverModal ride={ride("ride-1")} onClose={onClose} onRate={onRate} />);

    chooseRating(4);
    fireEvent.change(screen.getByLabelText("Comentário da avaliação"), {
      target: { value: "  Boa viagem  " },
    });
    fireEvent.click(submitButton());

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("radio", { name: /Avaliar com 4 estrelas/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      (screen.getByLabelText("Comentário da avaliação") as HTMLTextAreaElement)
        .value,
    ).toBe("  Boa viagem  ");

    fireEvent.click(submitButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onRate).toHaveBeenLastCalledWith("ride-1", 4, "Boa viagem");
  });

  it("exceção do onRate vira alerta e mantém o modal aberto", async () => {
    const onClose = vi.fn();
    const onRate = vi.fn(async () => {
      throw new Error("rede caiu");
    });
    render(<RateDriverModal ride={ride("ride-1")} onClose={onClose} onRate={onRate} />);

    chooseRating(2);
    fireEvent.click(submitButton());

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
  });

  it("sucesso tardio da corrida anterior não fecha o modal da nova corrida", async () => {
    const onClose = vi.fn();
    let resolveFirst: (value: { success: boolean }) => void = () => {};
    const onRate = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<{ success: boolean }>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ success: true });
    const { rerender } = render(
      <RateDriverModal ride={ride("ride-1")} onClose={onClose} onRate={onRate} />,
    );

    chooseRating(5);
    fireEvent.click(submitButton());
    expect(onRate).toHaveBeenCalledTimes(1);

    rerender(
      <RateDriverModal ride={ride("ride-2")} onClose={onClose} onRate={onRate} />,
    );
    await act(async () => {
      resolveFirst({ success: true });
    });
    expect(onClose).not.toHaveBeenCalled();

    chooseRating(3);
    fireEvent.click(submitButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onRate).toHaveBeenLastCalledWith("ride-2", 3, "");
  });

  it("corrida sem id provado não chama onRate", () => {
    const onRate = vi.fn(async () => ({ success: true }));
    render(<RateDriverModal ride={ride("   ")} onClose={vi.fn()} onRate={onRate} />);

    chooseRating(5);
    expect(submitButton().disabled).toBe(true);
    fireEvent.click(submitButton());
    expect(onRate).not.toHaveBeenCalled();
  });

  it("comentário segue o teto SSOT da avaliação (600), sem corte silencioso em 200", () => {
    render(
      <RateDriverModal
        ride={ride("ride-1")}
        onClose={vi.fn()}
        onRate={vi.fn(async () => ({ success: true }))}
      />,
    );
    expect(
      (screen.getByLabelText("Comentário da avaliação") as HTMLTextAreaElement)
        .maxLength,
    ).toBe(600);
  });

  it("duplo clique envia uma única vez", async () => {
    let resolveRate: (value: { success: boolean }) => void = () => {};
    const onRate = vi.fn(
      () =>
        new Promise<{ success: boolean }>((resolve) => {
          resolveRate = resolve;
        }),
    );
    const onClose = vi.fn();
    render(<RateDriverModal ride={ride("ride-1")} onClose={onClose} onRate={onRate} />);

    chooseRating(5);
    fireEvent.click(submitButton());
    fireEvent.click(submitButton());
    expect(onRate).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRate({ success: true });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
