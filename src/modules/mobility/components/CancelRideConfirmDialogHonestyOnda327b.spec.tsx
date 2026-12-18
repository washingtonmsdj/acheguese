import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CancelRideConfirmDialog } from "./CancelRideConfirmDialog";

function renderDialog(
  onConfirm: () => Promise<boolean>,
  rideStatus = "searching_driver",
) {
  const onOpenChange = vi.fn();
  const utils = render(
    <CancelRideConfirmDialog
      open
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      rideStatus={rideStatus}
    />,
  );
  return { onOpenChange, ...utils };
}

function confirmButton() {
  return screen.getByRole("button", {
    name: /Sim, Cancelar|Cancelando/,
  }) as HTMLButtonElement;
}

describe("CancelRideConfirmDialog (onda 327B — fechar só com sucesso provado)", () => {
  it("clique não fecha antes do resultado; sucesso provado fecha 1x, sem duplo envio", async () => {
    let resolveConfirm: (value: boolean) => void = () => {};
    const onConfirm = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const { onOpenChange } = renderDialog(onConfirm);

    fireEvent.click(confirmButton());
    fireEvent.click(confirmButton());

    // Radix fecharia no clique sem preventDefault: sucesso falso visual.
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirmButton().disabled).toBe(true);

    await act(async () => resolveConfirm(true));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it("falha (false) mantém aberto com alerta e permite retentar", async () => {
    const onConfirm = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const { onOpenChange } = renderDialog(onConfirm);

    fireEvent.click(confirmButton());

    expect(
      await screen.findByText(/O cancelamento não foi confirmado/),
    ).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(confirmButton().disabled).toBe(false);

    fireEvent.click(confirmButton());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("exceção do pai não fecha nem vira rejeição não tratada", async () => {
    const onConfirm = vi
      .fn<() => Promise<boolean>>()
      .mockRejectedValue(new Error("rpc down"));
    const { onOpenChange } = renderDialog(onConfirm);

    fireEvent.click(confirmButton());

    expect(
      await screen.findByText(/O cancelamento não foi confirmado/),
    ).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("corrida já encerrada não oferece cancelamento", () => {
    const onConfirm = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
    renderDialog(onConfirm, "completed");

    expect(screen.getByText(/já está encerrada/)).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
    fireEvent.click(confirmButton());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("resultado de abertura anterior não fecha a abertura nova", async () => {
    let resolveConfirm: (value: boolean) => void = () => {};
    const onConfirm = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <CancelRideConfirmDialog
        open
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
        rideStatus="searching_driver"
      />,
    );

    fireEvent.click(confirmButton());
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Pai força fechar e reabrir enquanto o envio está em voo.
    rerender(
      <CancelRideConfirmDialog
        open={false}
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
        rideStatus="searching_driver"
      />,
    );
    rerender(
      <CancelRideConfirmDialog
        open
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
        rideStatus="searching_driver"
      />,
    );
    onOpenChange.mockClear();

    await act(async () => resolveConfirm(true));

    // Sucesso obsoleto não fecha a nova abertura nem a deixa travada.
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    await waitFor(() => expect(confirmButton().disabled).toBe(false));
  });
});
