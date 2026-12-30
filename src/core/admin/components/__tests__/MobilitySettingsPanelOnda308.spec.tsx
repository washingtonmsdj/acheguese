import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 308A — admin-painel (configuracoes de mobilidade).
//
// Defeitos provados contra o codigo anterior:
// 1. AdminMobilityRuntimeService engolia erro de leitura do config
//    e isMotoboyEnabled caia no default `true`: o painel afirmava
//    "ativado" sem ter lido nada, com Salvar ativo para sobrescrever
//    um `false` real as cegas.
// 2. A secao "Prioridade por Destino" era estado local puro (nunca
//    carregada nem persistida, sem nenhum consumidor no sistema),
//    mas o botao "Salvar Configuracoes" + toast "Configuracoes
//    salvas" afirmavam que ela tinha sido salva.
//
// Contrato composto com a main (SSOT MotoboyFlagService): a leitura
// admin (getMotoboyAdminState) propaga erro, switch/salvar ficam
// desabilitados ate o valor real carregar com alerta, e so existe
// controle para o ajuste realmente persistido (toggle motoboy).
// O leitor operacional isMotoboyEnabled segue fail-closed (false),
// e config sem a chave usa o default fail-closed da main (false).

const mocks = vi.hoisted(() => ({
  getModuleConfig: vi.fn(),
  getEffectiveRollout: vi.fn(),
  setModuleRollout: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/core/rollout/services/RolloutService", () => ({
  RolloutService: class {
    getModuleConfig = mocks.getModuleConfig;
    getEffectiveRollout = mocks.getEffectiveRollout;
    setModuleRollout = mocks.setModuleRollout;
  },
}));
vi.mock("@/core/rollout/repositories/createRolloutRepository", () => ({
  createRolloutRepository: () => ({}),
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));
vi.mock("@/core/mobility/services/MobilityServiceDriverQueries", () => ({
  getDriverProfiles: vi.fn(),
  getTopDrivers: vi.fn(),
}));
vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: {},
}));
vi.mock("@/core/admin/services/AdminDriverPresenceReadService", () => ({
  AdminDriverPresenceReadService: { list: vi.fn() },
}));
vi.mock("@/core/location", () => ({
  useLocationContext: () => ({
    activeLocation: { id: "loc-1", name: "Centro" },
  }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

import { MobilitySettingsPanel } from "../MobilitySettingsPanel";
import { adminMobilityRuntimeService } from "@/core/admin/services/AdminMobilityRuntimeService";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getEffectiveRollout.mockResolvedValue({
    effective_rollout: { status: "active", config: { motoboy_enabled: false } },
  });
  mocks.setModuleRollout.mockResolvedValue(undefined);
});

describe("MobilitySettingsPanel (onda 308A)", () => {
  it("erro de leitura nao vira 'ativado': alerta, switch e salvar desabilitados", async () => {
    mocks.getEffectiveRollout.mockRejectedValue(new Error("boom"));

    render(<MobilitySettingsPanel />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    const toggle = screen.getByRole("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
    const save = screen.getByRole("button", { name: /salvar configuracoes/i });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.setModuleRollout).not.toHaveBeenCalled();
  });

  it("leitura admin propaga erro; leitor operacional e fail-closed", async () => {
    mocks.getEffectiveRollout.mockRejectedValue(new Error("boom"));
    await expect(
      adminMobilityRuntimeService.getMotoboyAdminState("loc-1"),
    ).rejects.toThrow("boom");
    await expect(
      adminMobilityRuntimeService.isMotoboyEnabled("loc-1"),
    ).resolves.toBe(false);
  });

  it("config real false carrega desligado e salvar persiste o toggle", async () => {
    mocks.getEffectiveRollout.mockResolvedValue({
      effective_rollout: { status: "active", config: { motoboy_enabled: false } },
    });

    render(<MobilitySettingsPanel />);

    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /salvar configuracoes/i }));
    await waitFor(() => expect(mocks.setModuleRollout).toHaveBeenCalledTimes(1));
    expect(mocks.setModuleRollout.mock.calls[0][0].config).toEqual({
      motoboy_enabled: true,
    });
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Configuracoes salvas" }),
      ),
    );
  });

  it("config sem a chave usa o default fail-closed desligado", async () => {
    mocks.getEffectiveRollout.mockResolvedValue({
      effective_rollout: { status: "active", config: {} },
    });

    render(<MobilitySettingsPanel />);

    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });

  it("nao exibe configuracao ficticia de prioridade por destino", async () => {
    mocks.getEffectiveRollout.mockResolvedValue({
      effective_rollout: { status: "active", config: { motoboy_enabled: true } },
    });

    render(<MobilitySettingsPanel />);

    await screen.findByRole("switch");
    expect(screen.queryByText(/prioridade por destino/i)).toBeNull();
    expect(screen.queryByText(/pontos de bonus/i)).toBeNull();
  });
});
