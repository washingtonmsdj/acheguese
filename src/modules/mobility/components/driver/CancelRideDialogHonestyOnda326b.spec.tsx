import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CancelRideDialog } from "./CancelRideDialog";

const RIDE_ID = "ride-326b-0001";

function renderDialog(
  onConfirm: (rideId: string, reason: string) => Promise<boolean>,
  rideId: string = RIDE_ID,
) {
  const onOpenChange = vi.fn();
  render(
    <CancelRideDialog
      open
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      rideId={rideId}
      isDriver
    />,
  );
  return { onOpenChange };
}

function selectReasonAndConfirm() {
  fireEvent.click(screen.getByText("Problema no veículo"));
  fireEvent.click(
    screen.getByRole("button", { name: "Confirmar cancelamento" }),
  );
}

describe("CancelRideDialog (onda 326B — cancelar: sucesso provado)", () => {
  it("falha (false) mantém diálogo aberto, motivo preservado e permite retentar", async () => {
    const onConfirm = vi
      .fn<(rideId: string, reason: string) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const { onOpenChange } = renderDialog(onConfirm);

    selectReasonAndConfirm();

    expect(
      await screen.findByText(/O cancelamento não foi aplicado/),
    ).toBeTruthy();
    expect(onConfirm).toHaveBeenCalledWith(
      RIDE_ID,
      "[vehicle_issue] Problema no veículo",
    );
    // Sucesso nunca falso: não fechou.
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    // Motivo preservado: confirmar continua habilitado sem reselecionar.
    const confirm = screen.getByRole("button", {
      name: "Confirmar cancelamento",
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);

    fireEvent.click(confirm);
    await waitFor(() =>
      expect(onOpenChange).toHaveBeenCalledWith(false),
    );
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("exceção do pai não fecha o diálogo nem vira sucesso", async () => {
    const onConfirm = vi
      .fn<(rideId: string, reason: string) => Promise<boolean>>()
      .mockRejectedValue(new Error("rpc down"));
    const { onOpenChange } = renderDialog(onConfirm);

    selectReasonAndConfirm();

    expect(
      await screen.findByText(/O cancelamento não foi aplicado/),
    ).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("sem identidade da corrida (rideId vazio) é fail-closed", () => {
    const onConfirm = vi
      .fn<(rideId: string, reason: string) => Promise<boolean>>()
      .mockResolvedValue(true);
    renderDialog(onConfirm, "");

    expect(screen.getByText(/Corrida não identificada/)).toBeTruthy();
    fireEvent.click(screen.getByText("Problema no veículo"));
    const confirm = screen.getByRole("button", {
      name: "Confirmar cancelamento",
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("sucesso provado (true) fecha uma única vez, sem duplo envio", async () => {
    let resolveConfirm: (value: boolean) => void = () => {};
    const onConfirm = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const { onOpenChange } = renderDialog(onConfirm);

    selectReasonAndConfirm();
    // Segundo clique enquanto pendente não dispara outro cancelamento.
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelamento" }),
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(
      RIDE_ID,
      "[vehicle_issue] Problema no veículo",
    );

    resolveConfirm(true);
    await waitFor(() =>
      expect(onOpenChange).toHaveBeenCalledWith(false),
    );
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });
});
