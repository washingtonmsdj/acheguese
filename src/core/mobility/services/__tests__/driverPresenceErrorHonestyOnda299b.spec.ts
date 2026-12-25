import { beforeEach, describe, expect, it, vi } from "vitest";

// Presenca do motorista: erro de leitura nao e ausencia/offline.
// Antes, DriverAvailabilityService.getStatus tinha catch -> null e
// DriverActivityStatsService.getStats idem: falha de rede/RLS afirmava
// motorista offline/sem localizacao em identidade, perfil, ofertas e
// elegibilidade, sem sinal de erro para retry.

const availabilityResult = vi.fn();
const sessionsResult = vi.fn();

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "order", "range"]) {
    chain[method] = () => chain;
  }
  chain.maybeSingle = () => Promise.resolve(availabilityResult());
  // A consulta de sessoes e aguardada direto no builder (thenable).
  chain.then = (
    resolve: (value: unknown) => unknown,
    reject: (reason: unknown) => unknown,
  ) => Promise.resolve(sessionsResult()).then(resolve, reject);
  void table;
  return chain;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => builder(table), auth: {} },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock("../MobilityServiceDriverQueries", () => ({
  getDriverOfferCapabilities: vi.fn(),
}));
vi.mock("../MobilityRpcService", () => ({ MobilityRpcService: {} }));

import { DriverAvailabilityService } from "../DriverAvailabilityService";
import { DriverActivityStatsService } from "../DriverActivityStatsService";

const DRIVER = "driver-profile-1";
const onlineRow = {
  profile_id: DRIVER,
  is_online: true,
  is_available: true,
  current_lat: -12.97,
  current_lng: -38.5,
  last_location_update: "2026-12-18T10:00:00Z",
  last_seen_at: "2026-12-18T10:00:00Z",
  active_ride_id: null,
  busy_since: null,
  active_ride_mode: null,
  updated_at: "2026-12-18T10:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  availabilityResult.mockReturnValue({ data: onlineRow, error: null });
  sessionsResult.mockReturnValue({ data: [], error: null });
});

describe("getStatus: erro != ausencia de presenca (onda299b mobilidade1)", () => {
  it("erro de leitura propaga (antes: null = offline afirmado)", async () => {
    availabilityResult.mockReturnValue({
      data: null,
      error: { message: "rls denied", code: "42501" },
    });
    await expect(DriverAvailabilityService.getStatus(DRIVER)).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("ausencia comprovada continua null", async () => {
    availabilityResult.mockReturnValue({ data: null, error: null });
    await expect(DriverAvailabilityService.getStatus(DRIVER)).resolves.toBeNull();
  });

  it("linha presente fora do contrato lanca, nao vira ausencia", async () => {
    availabilityResult.mockReturnValue({
      data: { ...onlineRow, updated_at: "nao-e-data" },
      error: null,
    });
    await expect(DriverAvailabilityService.getStatus(DRIVER)).rejects.toThrow(
      /fora do contrato/,
    );
  });

  it("linha de outro perfil lanca", async () => {
    availabilityResult.mockReturnValue({
      data: { ...onlineRow, profile_id: "outro-motorista" },
      error: null,
    });
    await expect(DriverAvailabilityService.getStatus(DRIVER)).rejects.toThrow(
      /fora do contrato/,
    );
  });

  it("linha valida mapeia presenca online/disponivel", async () => {
    const status = await DriverAvailabilityService.getStatus(DRIVER);
    expect(status).toMatchObject({
      profileId: DRIVER,
      isOnline: true,
      isAvailable: true,
      status: "online_available",
    });
  });
});

describe("getStats: erro != sem stats (onda299b mobilidade1)", () => {
  it("erro ao ler presenca propaga (antes: null)", async () => {
    availabilityResult.mockReturnValue({
      data: null,
      error: { message: "network", code: "PGRST000" },
    });
    await expect(DriverActivityStatsService.getStats(DRIVER)).rejects.toMatchObject({
      code: "PGRST000",
    });
  });

  it("payload de sessoes nulo sem erro lanca, nao afirma zero sessoes", async () => {
    sessionsResult.mockReturnValue({ data: null, error: null });
    await expect(DriverActivityStatsService.getStats(DRIVER)).rejects.toThrow(
      /payload de sessoes nulo/,
    );
  });

  it("presenca ausente comprovada = offline com stats zeradas provadas", async () => {
    availabilityResult.mockReturnValue({ data: null, error: null });
    const stats = await DriverActivityStatsService.getStats(DRIVER);
    expect(stats).toMatchObject({
      isCurrentlyOnline: false,
      availabilityStatus: "offline",
      completedRideCount: 0,
      completedRideMinutesTotal: 0,
    });
  });

  it("caminho feliz: online com sessao concluida agrega", async () => {
    sessionsResult.mockReturnValue({
      data: [
        {
          started_at: "2026-12-18T09:00:00Z",
          completed_at: "2026-12-18T09:30:00Z",
        },
      ],
      error: null,
    });
    const stats = await DriverActivityStatsService.getStats(DRIVER);
    expect(stats.isCurrentlyOnline).toBe(true);
    expect(stats.completedRideCount).toBe(1);
    expect(stats.completedRideMinutesTotal).toBe(30);
  });
});
