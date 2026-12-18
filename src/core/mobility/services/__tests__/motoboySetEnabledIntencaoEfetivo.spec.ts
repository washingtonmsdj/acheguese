import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Caracterizacao da ESCRITA setMotoboyEnabled/setMobilityEnabled (Onda 9 /
 * Mobilidade B): intencao (config.motoboy_enabled) x efetivo (status do
 * rollout). Fecha o par leitura/escrita do checklist de config remota:
 * a leitura/heranca ja estao provadas (motoboyFlagFailClosed.spec.ts,
 * rolloutInheritanceMotoboy.spec.ts); aqui prova-se o que o "Salvar" grava.
 *
 * Comportamento apos o patch irmao da Onda 10 (D24/D25):
 * - setMotoboyEnabled preserva o status efetivo e copia a config efetiva
 *   inteira para um rollout LOCAL no territorio salvo (sombreia o pai)
 *   quando o valor MUDA; salvar sem mudanca nao grava nada (nao congela
 *   heranca nem cria override sobre o DEFAULT).
 * - Intencao=true com status=inactive segue gravavel (pre-configuracao),
 *   le-se em isMotoboyConfiguredEnabled, mas o efetivo
 *   isMotoboyEnabled exige mobilidade ativa. Ligar a mobilidade depois
 *   ativa o motoboy sem tocar no toggle; desligar nao apaga a intencao.
 * - Escrita e read-modify-write sem CAS/versao: mudanca concorrente entre
 *   a leitura e a escrita e sobrescrita (lost update).
 * - Erro de leitura/escrita propaga (diferente da leitura da flag, que e
 *   fail-closed silenciosa) e nao grava nada.
 *
 * Vale para os dois escritores gemeos: MobilityRolloutService (runtime,
 * usado por MobilitySettingsPanel/AdminOperacoes) e
 * AdminMobilityRuntimeService (admin). RolloutService e um fake com estado
 * compartilhado, sem Supabase/rede.
 */
type EffectiveState = {
  status: string;
  config: Record<string, unknown> | unknown[] | null;
  source: string;
  inherited_from: string | null;
};

type WriteInput = {
  module_key: string;
  location_id: string;
  status: string;
  config?: Record<string, unknown>;
};

const rolloutState = vi.hoisted(() => ({
  effective: {
    status: "inactive",
    config: null,
    source: "default",
    inherited_from: null,
  } as EffectiveState,
  writes: [] as WriteInput[],
  throwOnRead: false,
  failAtWrite: 0, // 0 = nunca; N = a N-esima escrita lanca
  afterRead: null as (() => void) | null,
}));

vi.mock("@/core/rollout/services/RolloutService", () => ({
  RolloutService: class {
    async getEffectiveRollout(input: { location_id: string }) {
      if (rolloutState.throwOnRead) {
        throw new Error("rollout indisponivel");
      }
      const snapshot = {
        effective_rollout: {
          module_key: "mobility",
          location_id: input.location_id,
          status: rolloutState.effective.status,
          config: rolloutState.effective.config,
          source: rolloutState.effective.source,
          inherited_from: rolloutState.effective.inherited_from,
        },
      };
      const hook = rolloutState.afterRead;
      rolloutState.afterRead = null;
      hook?.();
      return snapshot;
    }

    async getModuleConfig() {
      if (rolloutState.throwOnRead) {
        throw new Error("rollout indisponivel");
      }
      return {
        config: rolloutState.effective.config,
        source: rolloutState.effective.source,
      };
    }

    async isModuleActive(input: { location_id: string }) {
      const { effective_rollout } = await this.getEffectiveRollout(input);
      return {
        is_active: effective_rollout.status === "active",
        effective_rollout,
      };
    }

    async setModuleRollout(input: WriteInput) {
      if (
        rolloutState.failAtWrite > 0 &&
        rolloutState.writes.length + 1 === rolloutState.failAtWrite
      ) {
        throw new Error("escrita recusada");
      }
      rolloutState.writes.push(input);
      rolloutState.effective = {
        status: input.status,
        config: input.config ?? null,
        source: "local",
        inherited_from: null,
      };
      return { rollout: input };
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
    getActiveLocationId: () => null,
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

const LOCATION_ID = "territorio-filho";

function setEffective(partial: Partial<EffectiveState>) {
  rolloutState.effective = {
    status: "inactive",
    config: null,
    source: "default",
    inherited_from: null,
    ...partial,
  };
}

/** Intencao = config; efetivo = status ativo + intencao (Onda 10). */
async function intencaoXEfetivo() {
  const runtime = new MobilityRolloutService();
  return {
    intencao: await runtime.isMotoboyConfiguredEnabled(LOCATION_ID),
    efetivo: await runtime.isMotoboyEnabled(LOCATION_ID),
  };
}

describe("setMotoboyEnabled: intencao x efetivo", () => {
  const writers = [
    {
      name: "MobilityRolloutService",
      make: () => new MobilityRolloutService(),
    },
    {
      name: "AdminMobilityRuntimeService",
      make: () => new AdminMobilityRuntimeService(),
    },
  ];

  beforeEach(() => {
    setEffective({});
    rolloutState.writes = [];
    rolloutState.throwOnRead = false;
    rolloutState.failAtWrite = 0;
    rolloutState.afterRead = null;
  });

  for (const writer of writers) {
    describe(writer.name, () => {
      it("DEFAULT sem rollout: ligar motoboy grava local inactive+true (intencao sim, efetivo nao)", async () => {
        await writer.make().setMotoboyEnabled(LOCATION_ID, true);

        expect(rolloutState.writes).toEqual([
          {
            module_key: "mobility",
            location_id: LOCATION_ID,
            status: "inactive",
            config: { motoboy_enabled: true },
          },
        ]);
        await expect(intencaoXEfetivo()).resolves.toEqual({
          intencao: true,
          efetivo: false,
        });
        // O outro leitor gemeo le a mesma intencao; efetivo segue false.
        await expect(
          new AdminMobilityRuntimeService().isMotoboyConfiguredEnabled(LOCATION_ID),
        ).resolves.toBe(true);
        await expect(
          new AdminMobilityRuntimeService().isMotoboyEnabled(LOCATION_ID),
        ).resolves.toBe(false);
      });

      it("herdado ativo: copia a config inteira do pai para o filho, sem mutar o pai", async () => {
        const configDoPai = {
          motoboy_enabled: false,
          chave_herdada: "do-pai",
        };
        setEffective({
          status: "active",
          config: configDoPai,
          source: "inherited",
          inherited_from: "territorio-pai",
        });

        await writer.make().setMotoboyEnabled(LOCATION_ID, true);

        expect(rolloutState.writes).toEqual([
          {
            module_key: "mobility",
            location_id: LOCATION_ID,
            status: "active",
            config: { motoboy_enabled: true, chave_herdada: "do-pai" },
          },
        ]);
        expect(configDoPai).toEqual({
          motoboy_enabled: false,
          chave_herdada: "do-pai",
        });
        await expect(intencaoXEfetivo()).resolves.toEqual({
          intencao: true,
          efetivo: true,
        });
      });

      it("salvar sem mudanca nao grava: heranca nao congela", async () => {
        setEffective({
          status: "active",
          config: { motoboy_enabled: true },
          source: "inherited",
          inherited_from: "territorio-pai",
        });

        await writer.make().setMotoboyEnabled(LOCATION_ID, true);

        expect(rolloutState.writes).toEqual([]);
        expect(rolloutState.effective.source).toBe("inherited");
        expect(rolloutState.effective.inherited_from).toBe("territorio-pai");
      });

      it("desligar sobre DEFAULT (ja desligado) nao cria override local", async () => {
        await writer.make().setMotoboyEnabled(LOCATION_ID, false);

        expect(rolloutState.writes).toEqual([]);
        expect(rolloutState.effective.source).toBe("default");
      });

      it("setMobilityEnabled sem mudanca de status nao grava", async () => {
        setEffective({
          status: "active",
          config: { motoboy_enabled: true },
          source: "inherited",
          inherited_from: "territorio-pai",
        });

        await writer.make().setMobilityEnabled(LOCATION_ID, true);

        expect(rolloutState.writes).toEqual([]);
        expect(rolloutState.effective.source).toBe("inherited");
      });

      it("setMobilityEnabled nao apaga a intencao: desligar e religar reativa o motoboy", async () => {
        setEffective({
          status: "inactive",
          config: { motoboy_enabled: true },
          source: "local",
        });
        const service = writer.make();

        await service.setMobilityEnabled(LOCATION_ID, true);
        await expect(intencaoXEfetivo()).resolves.toEqual({
          intencao: true,
          efetivo: true,
        });

        await service.setMobilityEnabled(LOCATION_ID, false);
        expect(rolloutState.effective.config).toEqual({
          motoboy_enabled: true,
        });
        await expect(intencaoXEfetivo()).resolves.toEqual({
          intencao: true,
          efetivo: false,
        });
      });

      it("config nao-objeto (array) e descartada na escrita, status preservado", async () => {
        setEffective({
          status: "active",
          config: ["lixo"],
          source: "local",
        });

        await writer.make().setMotoboyEnabled(LOCATION_ID, true);

        expect(rolloutState.writes).toEqual([
          {
            module_key: "mobility",
            location_id: LOCATION_ID,
            status: "active",
            config: { motoboy_enabled: true },
          },
        ]);
      });

      it("erro ao ler o efetivo: rejeita e nao grava (escrita nao e silenciosa)", async () => {
        rolloutState.throwOnRead = true;

        await expect(
          writer.make().setMotoboyEnabled(LOCATION_ID, true),
        ).rejects.toThrow("rollout indisponivel");
        expect(rolloutState.writes).toEqual([]);
      });

      it("erro ao gravar: rejeita e o estado anterior permanece", async () => {
        setEffective({
          status: "active",
          config: { motoboy_enabled: false },
          source: "local",
        });
        rolloutState.failAtWrite = 1;

        await expect(
          writer.make().setMotoboyEnabled(LOCATION_ID, true),
        ).rejects.toThrow("escrita recusada");
        expect(rolloutState.writes).toEqual([]);
        await expect(intencaoXEfetivo()).resolves.toEqual({
          intencao: false,
          efetivo: false,
        });
      });

      it("read-modify-write sem CAS: mudanca concorrente entre leitura e escrita e sobrescrita", async () => {
        setEffective({
          status: "active",
          config: { motoboy_enabled: false, outra_chave: "antes" },
          source: "local",
        });
        rolloutState.afterRead = () => {
          // Outro operador grava no meio do salvar deste.
          rolloutState.effective = {
            status: "active",
            config: {
              motoboy_enabled: false,
              outra_chave: "concorrente",
              chave_nova: true,
            },
            source: "local",
            inherited_from: null,
          };
        };

        await writer.make().setMotoboyEnabled(LOCATION_ID, true);

        // A escrita parte do snapshot velho: chave_nova some e
        // outra_chave volta ao valor anterior.
        expect(rolloutState.effective.config).toEqual({
          motoboy_enabled: true,
          outra_chave: "antes",
        });
      });
    });
  }

  it("sequencia AdminOperacoes (mobilidade depois motoboy) nao e atomica: falha na 2a deixa a 1a aplicada", async () => {
    setEffective({
      status: "inactive",
      config: { motoboy_enabled: false },
      source: "local",
    });
    rolloutState.failAtWrite = 2;
    const service = new MobilityRolloutService();

    await service.setMobilityEnabled(LOCATION_ID, true);
    await expect(
      service.setMotoboyEnabled(LOCATION_ID, true),
    ).rejects.toThrow("escrita recusada");

    // Mobilidade ligada, motoboy nao. Quem nomeia o que persistiu e o
    // saveChangedMobilityControls (adminOperacoesMobilitySave.spec.ts).
    expect(rolloutState.effective.status).toBe("active");
    await expect(intencaoXEfetivo()).resolves.toEqual({
      intencao: false,
      efetivo: false,
    });
  });
});
