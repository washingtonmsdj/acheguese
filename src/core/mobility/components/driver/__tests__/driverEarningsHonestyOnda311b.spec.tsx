import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const shell = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));
const listEarnings = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/core/mobility/hooks/useMotoristaPage", () => ({
  useMotoristaPage: () => shell.current,
}));
vi.mock("@/core/mobility/services/DriverEarningsReadService", () => ({
  DriverEarningsReadService: { list: listEarnings },
}));

import { DriverEarningsLayout } from "../DriverEarningsLayout";
import { WeeklyEarningsChart } from "../WeeklyEarningsChart";

function readyShell(overrides: Record<string, unknown> = {}) {
  shell.current = {
    driverProfileId: "driver-1",
    driverEarnings: { today: 0, week: 0, month: 0, total: 0 },
    loading: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

describe("ganhos do motorista — zero só com prova (onda311b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listEarnings.mockResolvedValue([]);
    readyShell();
  });

  it("carregando não afirma R$ 0 nem consulta o gráfico", () => {
    readyShell({ loading: true });
    render(<DriverEarningsLayout service="motorista" />);
    expect(screen.getByText(/Carregando ganhos/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*0/)).not.toBeInTheDocument();
    expect(listEarnings).not.toHaveBeenCalled();
  });

  it("erro de leitura não vira ganho zero", () => {
    readyShell({ error: new Error("falha") });
    render(<DriverEarningsLayout service="motoboy" />);
    expect(screen.getByText(/Ganhos indisponíveis/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*0/)).not.toBeInTheDocument();
    expect(listEarnings).not.toHaveBeenCalled();
  });

  it("sem perfil de motorista não afirma ganho zero", () => {
    readyShell({ driverProfileId: null });
    render(<DriverEarningsLayout service="motorista" />);
    expect(screen.getByText(/Ganhos indisponíveis/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*0/)).not.toBeInTheDocument();
  });

  it.each([
    ["NaN", { today: Number.NaN, week: 0, month: 0, total: 0 }],
    ["negativo", { today: 0, week: -1, month: 0, total: 0 }],
    ["ausente", { today: 0, week: 0, month: null, total: 0 }],
  ])("valor %s não é exibido como zero", (_label, driverEarnings) => {
    readyShell({ driverEarnings });
    render(<DriverEarningsLayout service="motorista" />);
    expect(screen.getByText(/Ganhos indisponíveis/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*0/)).not.toBeInTheDocument();
  });

  it("zero comprovado (perfil, sem loading/erro) continua zero", async () => {
    render(<DriverEarningsLayout service="motorista" />);
    expect((await screen.findAllByText(/R\$\s*0/)).length).toBeGreaterThan(0);
    expect(listEarnings).toHaveBeenCalledWith(
      "driver-1",
      expect.objectContaining({ sinceIso: expect.any(String) }),
    );
  });

  it.each(["", "   "])(
    "gráfico sem identidade (%j) mostra erro, não semana zerada",
    async (driverProfileId) => {
      render(<WeeklyEarningsChart driverProfileId={driverProfileId} />);
      expect(
        await screen.findByText(/Ganhos semanais indisponíveis/),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Total da semana/)).not.toBeInTheDocument();
      expect(listEarnings).not.toHaveBeenCalled();
    },
  );

  it("linha com timestamp inválido não some do total em silêncio", async () => {
    listEarnings.mockResolvedValue([
      {
        created_at: "lixo",
        completed_at: "lixo",
        updated_at: "lixo",
        final_price: 50,
        actual_fare: null,
      },
    ]);
    render(<WeeklyEarningsChart driverProfileId="driver-1" />);
    expect(
      await screen.findByText(/Ganhos semanais indisponíveis/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Total da semana/)).not.toBeInTheDocument();
  });

  it("linha válida de hoje entra no total da semana", async () => {
    const now = new Date().toISOString();
    listEarnings.mockResolvedValue([
      {
        created_at: now,
        completed_at: now,
        updated_at: now,
        final_price: 50,
        actual_fare: null,
      },
    ]);
    render(<WeeklyEarningsChart driverProfileId="driver-1" />);
    expect(await screen.findByText(/Total da semana/)).toBeInTheDocument();
    expect(screen.getAllByText(/R\$\s*50/).length).toBeGreaterThan(0);
  });
});
