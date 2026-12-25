import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const summaryMock = vi.fn();
const refreshMock = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock("@/core/mobility/services/OperationalVerificationService", () => ({
  OperationalVerificationService: {
    getVerificationStatusSummaryResult: (...args: unknown[]) =>
      summaryMock(...args),
    refreshRequesterPIN: (...args: unknown[]) => refreshMock(...args),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import { OperationalPinCard } from "./OperationalPinCard";

const requiredSummary = (over: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    isRequired: true,
    status: "pending",
    verified: false,
    attemptsRemaining: 5,
    expiresAt: null,
    ...over,
  },
});

async function renderCard(rideId = "ride-a") {
  const view = render(
    <OperationalPinCard rideId={rideId} rideStatus="driver_on_the_way" />,
  );
  await act(async () => {});
  return view;
}

async function clickGenerate() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /gerar.*pin/i }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  summaryMock.mockResolvedValue(requiredSummary());
});

afterEach(() => {
  vi.useRealTimers();
});

describe("OperationalPinCard (onda322b)", () => {
  it("PIN emitido já expirado não é exibido como válido nem vira sucesso", async () => {
    refreshMock.mockResolvedValue({
      success: true,
      data: {
        verificationId: "v1",
        pin: "1234",
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
    });
    await renderCard();
    await clickGenerate();

    expect(screen.queryByText("1234")).not.toBeInTheDocument();
    expect(screen.queryByText(/válido até/i)).not.toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it("PIN válido é exibido com validade", async () => {
    refreshMock.mockResolvedValue({
      success: true,
      data: {
        verificationId: "v1",
        pin: "1234",
        expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      },
    });
    await renderCard();
    await clickGenerate();

    expect(screen.getByText("1234")).toBeInTheDocument();
    expect(screen.getByText(/válido até/i)).toBeInTheDocument();
    expect(toastSuccess).toHaveBeenCalled();
  });

  it("PIN que expira com o card aberto sai da tela como código utilizável", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T10:00:00.000Z"));
    refreshMock.mockResolvedValue({
      success: true,
      data: {
        verificationId: "v1",
        pin: "1234",
        expiresAt: "2026-12-18T10:05:00.000Z",
      },
    });
    await renderCard();
    await clickGenerate();
    expect(screen.getByText("1234")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(5 * 60_000 + 1_000);
    });

    expect(screen.queryByText("1234")).not.toBeInTheDocument();
    expect(screen.getByText(/expirou/i)).toBeInTheDocument();
  });

  it("PIN emitido para outra corrida não aparece na corrida atual (race)", async () => {
    let resolveRefresh: (value: unknown) => void = () => {};
    refreshMock.mockReturnValue(
      new Promise((resolve) => {
        resolveRefresh = resolve;
      }),
    );
    const view = await renderCard("ride-a");
    fireEvent.click(screen.getByRole("button", { name: /gerar pin/i }));

    view.rerender(
      <OperationalPinCard rideId="ride-b" rideStatus="driver_on_the_way" />,
    );
    await act(async () => {});

    await act(async () => {
      resolveRefresh({
        success: true,
        data: {
          verificationId: "v1",
          pin: "9876",
          expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
        },
      });
    });

    expect(screen.queryByText("9876")).not.toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("tentativas esgotadas são avisadas e gerar novo PIN continua possível", async () => {
    summaryMock.mockResolvedValue(
      requiredSummary({ status: "failed", attemptsRemaining: 0 }),
    );
    await renderCard();

    expect(screen.getByText(/limite de tentativas/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /gerar.*pin/i }),
    ).toBeInTheDocument();
  });

  it("PIN não exigido continua sem card", async () => {
    summaryMock.mockResolvedValue({ success: true, data: null });
    const { container } = await renderCard();
    expect(container).toBeEmptyDOMElement();
  });
});
