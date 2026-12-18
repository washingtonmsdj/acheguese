import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WeeklyEarningsChart } from "./WeeklyEarningsChart";
import { DriverEarningsReadService } from "@/core/mobility/services/DriverEarningsReadService";

vi.mock("@/core/mobility/services/DriverEarningsReadService", () => ({
  DriverEarningsReadService: { list: vi.fn() },
}));

const listMock = vi.mocked(DriverEarningsReadService.list);

type Row = Awaited<ReturnType<typeof DriverEarningsReadService.list>>[number];

function row(over: Partial<Row> = {}): Row {
  const now = new Date().toISOString();
  return {
    created_at: now,
    completed_at: now,
    updated_at: now,
    final_price: 50,
    actual_fare: null,
    ...over,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("WeeklyEarningsChart (onda 344B mobilidade2)", () => {
  beforeEach(() => {
    listMock.mockReset();
  });

  it("sem perfil provado nao inventa semana de R$ 0 nem consulta", async () => {
    render(<WeeklyEarningsChart driverProfileId="   " />);

    expect(
      await screen.findByText("Ganhos semanais indisponíveis"),
    ).toBeTruthy();
    expect(screen.queryByText("Total da semana")).toBeNull();
    expect(listMock).not.toHaveBeenCalled();
  });

  it("resposta tardia do motorista anterior nao vaza para o atual", async () => {
    const pendingA = deferred<Row[]>();
    listMock
      .mockReturnValueOnce(pendingA.promise)
      .mockResolvedValueOnce([row({ final_price: 80 })]);

    const { rerender } = render(
      <WeeklyEarningsChart driverProfileId="driver-a" />,
    );
    rerender(<WeeklyEarningsChart driverProfileId="driver-b" />);

    expect((await screen.findAllByText(/R\$\s?80/)).length).toBeGreaterThan(0);

    pendingA.resolve([row({ final_price: 999 })]);
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/R\$\s?999/)).toBeNull();
    expect(screen.getAllByText(/R\$\s?80/).length).toBeGreaterThan(0);
  });

  it("erro tardio do motorista anterior nao derruba o atual", async () => {
    const pendingA = deferred<Row[]>();
    listMock
      .mockReturnValueOnce(pendingA.promise)
      .mockResolvedValueOnce([row({ final_price: 80 })]);

    const { rerender } = render(
      <WeeklyEarningsChart driverProfileId="driver-a" />,
    );
    rerender(<WeeklyEarningsChart driverProfileId="driver-b" />);
    expect((await screen.findAllByText(/R\$\s?80/)).length).toBeGreaterThan(0);

    pendingA.reject(new Error("tarde demais"));
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Ganhos semanais indisponíveis")).toBeNull();
    expect(screen.getAllByText(/R\$\s?80/).length).toBeGreaterThan(0);
  });

  it("corrida da semana sem valor provado vira erro com retry, nao R$ 0", async () => {
    listMock
      .mockResolvedValueOnce([row({ final_price: null, actual_fare: null })])
      .mockResolvedValueOnce([row({ final_price: 50 })]);

    render(<WeeklyEarningsChart driverProfileId="driver-1" />);

    expect(
      await screen.findByText("Ganhos semanais indisponíveis"),
    ).toBeTruthy();
    expect(screen.queryByText("Total da semana")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Total da semana")).toBeTruthy();
    expect(screen.getAllByText(/R\$\s?50/).length).toBeGreaterThan(0);
  });

  it("timestamp invalido nao some do total em silencio", async () => {
    listMock.mockResolvedValueOnce([
      row({ completed_at: "nao-e-data", updated_at: "tambem-nao" }),
    ]);

    render(<WeeklyEarningsChart driverProfileId="driver-1" />);

    expect(
      await screen.findByText("Ganhos semanais indisponíveis"),
    ).toBeTruthy();
    expect(screen.queryByText("Total da semana")).toBeNull();
  });

  it("zero provado continua zero e linha fora da janela e ignorada", async () => {
    const old = new Date();
    old.setDate(old.getDate() - 30);
    listMock.mockResolvedValueOnce([
      row({ final_price: 0 }),
      row({
        completed_at: old.toISOString(),
        updated_at: old.toISOString(),
        final_price: 999,
      }),
    ]);

    render(<WeeklyEarningsChart driverProfileId="driver-1" />);

    expect(await screen.findByText("Total da semana")).toBeTruthy();
    expect(screen.queryByText(/R\$\s?999/)).toBeNull();
    expect(screen.getAllByText(/R\$\s?0/).length).toBeGreaterThan(0);
  });
});
