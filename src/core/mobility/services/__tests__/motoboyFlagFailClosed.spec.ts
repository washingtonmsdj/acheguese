import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Flag motoboy fail-closed (Onda 4 / Mobilidade B, criterio 5.1 da lane):
 * config de rollout ausente, nao-booleana ou ilegivel => desabilitado.
 * Habilitar exige `motoboy_enabled: true` explicito no territorio.
 * Vale para os dois leitores da flag: MobilityRolloutService (runtime) e
 * AdminMobilityRuntimeService (admin).
 *
 * Onda 10 (D24): isMotoboyEnabled e o EFETIVO (mobilidade ativa +
 * motoboy_enabled=true); a intencao sozinha vive em
 * isMotoboyConfiguredEnabled/getMotoboyAdminState para o admin exibir
 * "pre-configurado" sem afirmar operacao.
 */
const rolloutState = vi.hoisted(() => ({
  config: null as Record<string, unknown> | null,
  status: "active",
  shouldThrow: false,
  activeLocationId: null as string | null,
}));

vi.mock("@/core/rollout/services/RolloutService", () => ({
  RolloutService: class {
    async getModuleConfig() {
      if (rolloutState.shouldThrow) {
        throw new Error("rollout indisponivel");
      }
      return { config: rolloutState.config };
    }

    async getEffectiveRollout(input: { location_id: string }) {
      if (rolloutState.shouldThrow) {
        throw new Error("rollout indisponivel");
      }
      return {
        effective_rollout: {
          module_key: "mobility",
          location_id: input.location_id,
          status: rolloutState.status,
          config: rolloutState.config,
          source: "local",
          inherited_from: null,
        },
      };
    }
  },
}));

vi.mock("@/core/rollout/repositories/createRolloutRepository", () => ({
  createRolloutRepository: () => ({}),
}));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

vi.mock("../MobilityLocationService", () => ({
  mobilityLocationService: {
    getActiveLocationId: () => rolloutState.activeLocationId,
    hasActiveLocation: () => false,
  },
}));

vi.mock("@/core/mobility/services/MobilityServiceDriverQueries", () => ({
  getDriverProfiles: async () => ({ data: [], error: null }),
  getTopDrivers: async () => [],
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: {
    createEvent: async () => undefined,
    listByDriverProfile: async () => [],
  },
}));

vi.mock("@/core/admin/services/AdminDriverPresenceReadService", () => ({
  AdminDriverPresenceReadService: {
    list: async () => [],
  },
}));

import { MobilityRolloutService } from "../MobilityRolloutService";
import { AdminMobilityRuntimeService } from "@/core/admin/services/AdminMobilityRuntimeService";

const LOCATION_ID = "territorio-teste";

describe("flag motoboy fail-closed", () => {
  const readers = [
    {
      name: "MobilityRolloutService",
      isEnabled: () => new MobilityRolloutService().isMotoboyEnabled(LOCATION_ID),
    },
    {
      name: "AdminMobilityRuntimeService",
      isEnabled: () =>
        new AdminMobilityRuntimeService().isMotoboyEnabled(LOCATION_ID),
    },
  ];

  beforeEach(() => {
    rolloutState.config = null;
    rolloutState.status = "active";
    rolloutState.shouldThrow = false;
    rolloutState.activeLocationId = null;
  });

  for (const reader of readers) {
    describe(reader.name, () => {
      it("config ausente (null) => desabilitado", async () => {
        rolloutState.config = null;
        await expect(reader.isEnabled()).resolves.toBe(false);
      });

      it("config sem a chave motoboy_enabled => desabilitado", async () => {
        rolloutState.config = { outra_chave: true };
        await expect(reader.isEnabled()).resolves.toBe(false);
      });

      it("valor nao-booleano => desabilitado", async () => {
        for (const raw of ["true", 1, "sim", {}, []]) {
          rolloutState.config = { motoboy_enabled: raw };
          await expect(reader.isEnabled()).resolves.toBe(false);
        }
      });

      it("erro ao ler rollout => desabilitado", async () => {
        rolloutState.shouldThrow = true;
        await expect(reader.isEnabled()).resolves.toBe(false);
      });

      it("motoboy_enabled=false explicito => desabilitado", async () => {
        rolloutState.config = { motoboy_enabled: false };
        await expect(reader.isEnabled()).resolves.toBe(false);
      });

      it("motoboy_enabled=true explicito => habilitado", async () => {
        rolloutState.config = { motoboy_enabled: true };
        await expect(reader.isEnabled()).resolves.toBe(true);
      });
    });
  }

  it("intencao true + mobilidade inativa: efetivo false, intencao true (pre-configurado)", async () => {
    rolloutState.config = { motoboy_enabled: true };
    rolloutState.status = "inactive";

    await expect(
      new MobilityRolloutService().isMotoboyEnabled(LOCATION_ID),
    ).resolves.toBe(false);
    await expect(
      new AdminMobilityRuntimeService().isMotoboyEnabled(LOCATION_ID),
    ).resolves.toBe(false);
    await expect(
      new MobilityRolloutService().isMotoboyConfiguredEnabled(LOCATION_ID),
    ).resolves.toBe(true);
    await expect(
      new AdminMobilityRuntimeService().getMotoboyAdminState(LOCATION_ID),
    ).resolves.toEqual({ configuredEnabled: true, mobilityActive: false });
  });

  it("getMotoboyAdminState propaga erro de leitura (painel nao afirma estado nao lido)", async () => {
    rolloutState.shouldThrow = true;
    await expect(
      new MobilityRolloutService().getMotoboyAdminState(LOCATION_ID),
    ).rejects.toThrow("rollout indisponivel");
    await expect(
      new AdminMobilityRuntimeService().getMotoboyAdminState(LOCATION_ID),
    ).rejects.toThrow("rollout indisponivel");
  });

  it("null: runtime cai p/ localizacao ativa, admin nao (territorio explicito)", async () => {
    // Caracterizacao Onda 15 (SSOT D36): os gemeos divergem aqui de
    // proposito. Delegar o admin ao runtime sem guarda faria o painel
    // ler/gravar o territorio ativo em vez do selecionado.
    rolloutState.config = { motoboy_enabled: true };
    rolloutState.activeLocationId = LOCATION_ID;
    await expect(new MobilityRolloutService().isMotoboyEnabled(null)).resolves.toBe(true);
    await expect(new AdminMobilityRuntimeService().isMotoboyEnabled(null)).resolves.toBe(false);
    await expect(
      new AdminMobilityRuntimeService().isMotoboyConfiguredEnabled(null),
    ).resolves.toBe(false);
  });

  it("sem localizacao => desabilitado nos dois leitores", async () => {
    rolloutState.config = { motoboy_enabled: true };
    await expect(new MobilityRolloutService().isMotoboyEnabled(null)).resolves.toBe(
      false,
    );
    await expect(
      new AdminMobilityRuntimeService().isMotoboyEnabled(undefined),
    ).resolves.toBe(false);
  });
});
