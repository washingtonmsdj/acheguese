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

import { DriverPassengerRideProgression } from "../DriverPassengerRideProgression";

const PIN_REQUIRED = {
  success: true,
  data: {
    isRequired: true,
    status: "pending",
    verified: false,
    attemptsRemaining: 3,
    expiresAt: null,
  },
};
const NO_PIN = { success: true, data: null };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("DriverPassengerRideProgression amarrado a corrida (onda330b)", () => {
  beforeEach(() => {
    getSummary.mockReset();
  });

  it("trocar de corrida limpa o PIN digitado e nao o submete na nova", async () => {
    getSummary.mockResolvedValue(PIN_REQUIRED);
    const onConfirmBoarding = vi.fn().mockResolvedValue(true);
    const { rerender } = render(
      <DriverPassengerRideProgression
        rideId="ride-a"
        status="driver_arriving"
        onConfirmBoarding={onConfirmBoarding}
      />,
    );
    const input = await screen.findByLabelText("PIN de embarque");
    fireEvent.change(input, { target: { value: "1234" } });
    expect((input as HTMLInputElement).value).toBe("1234");

    rerender(
      <DriverPassengerRideProgression
        rideId="ride-b"
        status="driver_arriving"
        onConfirmBoarding={onConfirmBoarding}
      />,
    );
    const nextInput = await screen.findByLabelText("PIN de embarque");
    expect((nextInput as HTMLInputElement).value).toBe("");
    expect(
      screen.getByRole("button", { name: /validar pin/i }),
    ).toBeDisabled();
    expect(onConfirmBoarding).not.toHaveBeenCalled();
  });

  it("resposta tardia da corrida anterior nao impõe PIN na corrida atual", async () => {
    const lateA = deferred<typeof PIN_REQUIRED>();
    getSummary.mockImplementation((rideId: string) =>
      rideId === "ride-a" ? lateA.promise : Promise.resolve(NO_PIN),
    );
    const { rerender } = render(
      <DriverPassengerRideProgression
        rideId="ride-a"
        status="driver_arriving"
        onConfirmBoarding={vi.fn()}
      />,
    );
    rerender(
      <DriverPassengerRideProgression
        rideId="ride-b"
        status="driver_arriving"
        onConfirmBoarding={vi.fn()}
      />,
    );
    expect(await screen.findByText(/não exige PIN/i)).toBeInTheDocument();

    await act(async () => {
      lateA.resolve(PIN_REQUIRED);
    });
    expect(screen.getByText(/não exige PIN/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("PIN de embarque")).not.toBeInTheDocument();
  });

  it("rideId em branco e fail-closed: sem servico, sem acao", async () => {
    getSummary.mockResolvedValue(PIN_REQUIRED);
    const onStartPickupRoute = vi.fn();
    const { container, rerender } = render(
      <DriverPassengerRideProgression
        rideId="   "
        status="driver_arriving"
        onConfirmBoarding={vi.fn()}
        onStartPickupRoute={onStartPickupRoute}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <DriverPassengerRideProgression
        rideId=""
        status="driver_accepted"
        onStartPickupRoute={onStartPickupRoute}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(getSummary).not.toHaveBeenCalled();
    expect(onStartPickupRoute).not.toHaveBeenCalled();
  });

  it("excecao ao confirmar embarque mostra alerta, preserva PIN e permite retry", async () => {
    getSummary.mockResolvedValue(PIN_REQUIRED);
    const onConfirmBoarding = vi
      .fn()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(true);
    render(
      <DriverPassengerRideProgression
        rideId="ride-a"
        status="driver_arriving"
        onConfirmBoarding={onConfirmBoarding}
      />,
    );
    const input = await screen.findByLabelText("PIN de embarque");
    fireEvent.change(input, { target: { value: "9876" } });
    fireEvent.click(screen.getByRole("button", { name: /validar pin/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /não foi possível confirmar o embarque/i,
    );
    expect((input as HTMLInputElement).value).toBe("9876");

    fireEvent.click(screen.getByRole("button", { name: /validar pin/i }));
    await act(async () => {});
    expect(onConfirmBoarding).toHaveBeenCalledTimes(2);
    expect(onConfirmBoarding).toHaveBeenLastCalledWith("ride-a", "9876");
  });

  it("sucesso tardio de outra corrida nao limpa o PIN da corrida atual", async () => {
    getSummary.mockResolvedValue(PIN_REQUIRED);
    const lateBoarding = deferred<boolean>();
    const onConfirmBoarding = vi.fn(() => lateBoarding.promise);
    const { rerender } = render(
      <DriverPassengerRideProgression
        rideId="ride-a"
        status="driver_arriving"
        onConfirmBoarding={onConfirmBoarding}
      />,
    );
    const inputA = await screen.findByLabelText("PIN de embarque");
    fireEvent.change(inputA, { target: { value: "1111" } });
    fireEvent.click(screen.getByRole("button", { name: /validar pin/i }));
    expect(onConfirmBoarding).toHaveBeenCalledWith("ride-a", "1111");

    rerender(
      <DriverPassengerRideProgression
        rideId="ride-b"
        status="driver_arriving"
        onConfirmBoarding={onConfirmBoarding}
      />,
    );
    const inputB = await screen.findByLabelText("PIN de embarque");
    fireEvent.change(inputB, { target: { value: "2222" } });

    await act(async () => {
      lateBoarding.resolve(true);
    });
    expect((inputB as HTMLInputElement).value).toBe("2222");
  });
});
