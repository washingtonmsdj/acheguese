import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getSummary = vi.fn();

vi.mock("@/core/mobility/services/OperationalVerificationService", () => ({
  OperationalVerificationService: {
    getVerificationStatusSummaryResult: (...args: unknown[]) =>
      getSummary(...args),
    isValidPINFormat: (pin: string) => /^\d{4}$/.test(pin),
  },
}));

import { MotoboyDeliveryActions } from "./MotoboyDeliveryActions";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const baseProps = {
  driverProfileId: "driver-1",
  onGoToPickup: vi.fn(async () => {}),
  onConfirmPickup: vi.fn(async () => {}),
  onStartDelivery: vi.fn(async () => {}),
  onConfirmDelivery: vi.fn(async () => true),
  onFailDelivery: vi.fn(async () => {}),
};

const ride = {
  id: "ride-1",
  status: "in_delivery",
  ride_mode: "motoboy",
  recipient_name: "Maria",
  recipient_phone: "71999990000",
  destination: "Rua A, 1",
};

beforeEach(() => {
  vi.clearAllMocks();
  getSummary.mockResolvedValue({ success: true, data: null });
});

describe("MotoboyDeliveryActions onda324b", () => {
  it("sem identidade do motoboy não expõe PII nem ações", () => {
    render(
      <MotoboyDeliveryActions
        {...baseProps}
        ride={ride}
        driverProfileId=""
      />,
    );
    expect(screen.queryByText("Maria")).toBeNull();
    expect(screen.queryByText("71999990000")).toBeNull();
    expect(screen.queryByRole("button", { name: /Entregue/ })).toBeNull();
  });

  it("sem id da entrega não expõe PII nem ações", () => {
    render(
      <MotoboyDeliveryActions
        {...baseProps}
        ride={{ ...ride, id: "  " }}
      />,
    );
    expect(screen.queryByText("Maria")).toBeNull();
    expect(screen.queryByRole("button", { name: /Entregue/ })).toBeNull();
  });

  it("resposta velha de verificação não sobrescreve a mais recente", async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    getSummary
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    render(<MotoboyDeliveryActions {...baseProps} ride={ride} />);
    // Abrir o diálogo dispara um segundo refresh (o mais recente).
    fireEvent.click(screen.getByRole("button", { name: /Entregue/ }));

    // O refresh recente diz: PIN obrigatório.
    await act(async () => {
      second.resolve({
        success: true,
        data: { isRequired: true, verified: false, attemptsRemaining: 3 },
      });
    });
    expect(screen.getByLabelText(/PIN operacional/)).toBeTruthy();

    // A resposta antiga (sem PIN) chega depois e deve ser ignorada.
    await act(async () => {
      first.resolve({ success: true, data: null });
    });
    expect(screen.getByLabelText(/PIN operacional/)).toBeTruthy();
  });
});
