import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const identity = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/core/mobility/hooks/useDriverProfileIdentity", () => ({
  useDriverProfileIdentity: () => identity.current,
}));
vi.mock("@/core/mobility/components/driver/DriverNotifications", () => ({
  DriverNotifications: () => <div>painel-notificacoes</div>,
}));
vi.mock("@/core/mobility/components/driver/DriverSettingsPanel", () => ({
  DriverSettingsPanel: () => <div>painel-preferencias</div>,
}));
vi.mock("@/core/service-areas", () => ({
  ServiceAreasManager: ({ profileId }: { profileId: string }) => (
    <div>areas:{profileId}</div>
  ),
}));
vi.mock("@/core/mobility/routes/mobilityNavigation", () => ({
  getMobilityServicePath: () => "/central",
}));

import { DriverSettingsLayout } from "./DriverSettingsLayout";

function setIdentity(patch: Record<string, unknown>) {
  identity.current = {
    driverProfileId: null,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    ...patch,
  };
}

describe("DriverSettingsLayout (onda328b)", () => {
  beforeEach(() => setIdentity({}));

  it("carregando sem perfil nao afirma ausencia nem monta paineis", () => {
    setIdentity({ isLoading: true });
    render(<DriverSettingsLayout service="motoboy" />);
    expect(screen.getByText(/carregando perfil/i)).toBeInTheDocument();
    expect(screen.queryByText(/perfil de motoboy ausente/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/crie e vincule/i)).not.toBeInTheDocument();
    expect(screen.queryByText("painel-preferencias")).not.toBeInTheDocument();
    expect(screen.queryByText("painel-notificacoes")).not.toBeInTheDocument();
  });

  it("erro sem perfil nao afirma ausencia e oferece tentar de novo", () => {
    const refetch = vi.fn();
    setIdentity({ error: new Error("boom"), refetch });
    render(<DriverSettingsLayout service="motorista" />);
    expect(screen.getByRole("alert")).toHaveTextContent(/nao foi possivel carregar/i);
    expect(screen.queryByText(/perfil de motorista ausente/i)).not.toBeInTheDocument();
    expect(screen.queryByText("painel-preferencias")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("ausencia provada (sem loading/erro) continua honesta", () => {
    render(<DriverSettingsLayout service="motoboy" />);
    expect(screen.getByText(/perfil de motoboy ausente/i)).toBeInTheDocument();
    expect(screen.getByText(/crie e vincule/i)).toBeInTheDocument();
  });

  it("perfil provado monta paineis e areas com o id exato", () => {
    setIdentity({ driverProfileId: "perfil-123" });
    render(<DriverSettingsLayout service="motorista" />);
    expect(screen.getByText(/perfil de motorista vinculado/i)).toBeInTheDocument();
    expect(screen.getByText("areas:perfil-123")).toBeInTheDocument();
    expect(screen.getByText("painel-preferencias")).toBeInTheDocument();
  });

  it("id em branco nao vira perfil vinculado nem areas", () => {
    setIdentity({ driverProfileId: "   " });
    render(<DriverSettingsLayout service="motoboy" />);
    expect(screen.queryByText(/vinculado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^areas:/)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("servico fora do contrato nao vira motoboy por omissao", () => {
    setIdentity({ driverProfileId: "perfil-123" });
    render(
      <DriverSettingsLayout
        service={"entregador" as unknown as "motoboy"}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indisponive/i);
    expect(screen.queryByText(/configuracoes de motoboy/i)).not.toBeInTheDocument();
    expect(screen.queryByText("painel-preferencias")).not.toBeInTheDocument();
  });
});
