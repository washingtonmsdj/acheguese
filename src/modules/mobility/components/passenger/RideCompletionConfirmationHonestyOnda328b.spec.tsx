import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RideCompletionConfirmation } from "./RideCompletionConfirmation";

const ride = (over: Record<string, unknown> = {}) =>
  ({
    id: "ride-1",
    status: "completed",
    passenger_confirmed: false,
    type: "ride",
    origin: "Praça da Sé",
    destination: "Barra",
    final_price: 25,
    suggested_price: 20,
    completed_at: "2026-12-18T10:00:00.000Z",
    driver: { name: "Ana", rating: 4.9, vehicle_model: "Onix" },
    ...over,
  }) as never;

const setup = (over: Record<string, unknown> = {}, props = {}) => {
  const onConfirm = vi.fn(async () => ({ success: true }));
  const onReportProblem = vi.fn(async () => ({ success: true }));
  const onOpenChange = vi.fn();
  const utils = render(
    <RideCompletionConfirmation
      open
      onOpenChange={onOpenChange}
      ride={ride(over)}
      onConfirm={onConfirm}
      onReportProblem={onReportProblem}
      {...props}
    />,
  );
  return { ...utils, onConfirm, onReportProblem, onOpenChange };
};

describe("RideCompletionConfirmation (onda 328B)", () => {
  it("corrida não concluída não é afirmada finalizada nem confirmável", () => {
    const { onConfirm } = setup({ status: "in_progress" });
    expect(screen.getByText("Confirmação indisponível")).toBeTruthy();
    expect(screen.queryByText("Corrida finalizada")).toBeNull();
    const btn = screen.getByRole("button", { name: /Confirmar conclusão/ });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(btn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("já confirmada pelo passageiro não oferece nova confirmação", () => {
    setup({ passenger_confirmed: true });
    expect(screen.getByText("Confirmação indisponível")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Reportar problema/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("falha do confirmar mantém aberto com alerta e permite retry", async () => {
    const onConfirm = vi
      .fn()
      .mockResolvedValueOnce({ success: false })
      .mockResolvedValueOnce({ success: true });
    const { onOpenChange } = setup({}, { onConfirm });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar conclusão/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: /Confirmar conclusão/ }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("exceção do relato preserva o texto e avisa, sem fechar", async () => {
    const onReportProblem = vi.fn(async () => {
      throw new Error("rede");
    });
    const { onOpenChange } = setup({}, { onReportProblem });
    fireEvent.click(screen.getByRole("button", { name: /Reportar problema/ }));
    fireEvent.change(screen.getByLabelText(/Descrição do problema/), {
      target: { value: "Cobrança divergente" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar relato/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      (screen.getByLabelText(/Descrição do problema/) as HTMLTextAreaElement).value,
    ).toBe("Cobrança divergente");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("clique duplo no mesmo tick dispara um único confirmar", async () => {
    let resolve!: (v: { success: boolean }) => void;
    const onConfirm = vi.fn(() => new Promise<{ success: boolean }>((r) => (resolve = r)));
    setup({}, { onConfirm });
    const btn = screen.getByRole("button", { name: /Confirmar conclusão/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    resolve({ success: true });
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("sucesso tardio de outra corrida não fecha o diálogo atual", async () => {
    let resolve!: (v: { success: boolean }) => void;
    const onConfirm = vi.fn(() => new Promise<{ success: boolean }>((r) => (resolve = r)));
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <RideCompletionConfirmation
        open
        onOpenChange={onOpenChange}
        ride={ride()}
        onConfirm={onConfirm}
        onReportProblem={vi.fn(async () => ({ success: true }))}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Confirmar conclusão/ }));
    rerender(
      <RideCompletionConfirmation
        open
        onOpenChange={onOpenChange}
        ride={ride({ id: "ride-2" })}
        onConfirm={onConfirm}
        onReportProblem={vi.fn(async () => ({ success: true }))}
      />,
    );
    resolve({ success: true });
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /Confirmar conclusão/ }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("estimativa não é rotulada valor final; data inválida e nota fora da escala somem", () => {
    setup({
      final_price: null,
      completed_at: "não-é-data",
      origin: "  ",
      origin_address: "",
      driver: { name: "Ana", rating: 99, vehicle_model: " " },
    });
    expect(screen.getByText("Valor estimado")).toBeTruthy();
    expect(screen.queryByText(/Finalizada em/)).toBeNull();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
    expect(screen.queryByText("99.0")).toBeNull();
    expect(screen.getByText("Não informado")).toBeTruthy();
  });
});
