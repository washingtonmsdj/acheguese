import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CompleteRideDialog } from "./CompleteRideDialog";

const ride = (over: Record<string, unknown> = {}) => ({
  id: "ride-1",
  status: "in_progress",
  origin: "Centro",
  destination: "Praia",
  suggested_price: 25,
  final_price: null,
  ...over,
});

function setup(
  onComplete: (rideId: string) => Promise<boolean>,
  rideOver: Record<string, unknown> = {},
) {
  const onOpenChange = vi.fn();
  render(
    <CompleteRideDialog
      open
      onOpenChange={onOpenChange}
      ride={ride(rideOver)}
      onComplete={onComplete}
    />,
  );
  return { onOpenChange };
}

describe("CompleteRideDialog (onda 325B mobilidade1)", () => {
  it("preço ausente não vira R$ 0,00 e origem em branco não é afirmada", () => {
    setup(vi.fn(async () => true), {
      final_price: null,
      suggested_price: null,
      origin: "   ",
      destination: "",
    });
    expect(screen.getByText("Sem valor registrado")).toBeTruthy();
    expect(screen.queryByText(/R\$\s*0,00/)).toBeNull();
    expect(screen.getByText("Não informada")).toBeTruthy();
    expect(screen.getByText("Não informado")).toBeTruthy();
  });

  it("zero válido registrado continua R$ 0,00", () => {
    setup(vi.fn(async () => true), { final_price: 0, suggested_price: 25 });
    expect(screen.getByText(/R\$\s*0,00/)).toBeTruthy();
  });

  it("falha (false) não fecha como sucesso e permite tentar de novo", async () => {
    const onComplete = vi
      .fn<(rideId: string) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const { onOpenChange } = setup(onComplete);

    fireEvent.click(screen.getByRole("button", { name: "Finalizar corrida" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onComplete).toHaveBeenCalledWith("ride-1");

    fireEvent.click(screen.getByRole("button", { name: "Finalizar corrida" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onComplete).toHaveBeenCalledTimes(2);
  });

  it("rejeição não fecha nem vira erro não tratado", async () => {
    const onComplete = vi.fn(async () => {
      throw new Error("network");
    });
    const { onOpenChange } = setup(onComplete);
    fireEvent.click(screen.getByRole("button", { name: "Finalizar corrida" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("clique duplo durante o envio dispara uma única conclusão", async () => {
    let resolve!: (value: boolean) => void;
    const onComplete = vi.fn(
      () => new Promise<boolean>((res) => { resolve = res; }),
    );
    const { onOpenChange } = setup(onComplete);
    const button = screen.getByRole("button", { name: "Finalizar corrida" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onComplete).toHaveBeenCalledTimes(1);
    resolve(true);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("corrida encerrada não oferece finalizar de novo", () => {
    const onComplete = vi.fn(async () => true);
    setup(onComplete, { status: "completed" });
    const button = screen.getByRole("button", { name: "Finalizar corrida" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/já está encerrada/)).toBeTruthy();
    fireEvent.click(button);
    expect(onComplete).not.toHaveBeenCalled();
  });
});
