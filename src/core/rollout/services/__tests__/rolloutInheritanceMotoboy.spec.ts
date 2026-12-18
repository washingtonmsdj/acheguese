import { describe, expect, it, vi } from "vitest";

import { RolloutService } from "../RolloutService";
import { RolloutError } from "../../errors/RolloutError";
import {
  ModuleKey,
  RolloutErrorCode,
  RolloutSource,
  RolloutStatus,
  type ModuleConfig,
  type ModuleRollout,
} from "../../types";
import type { IRolloutRepository } from "../../repositories/IRolloutRepository";
import type { ILocationRepository } from "@/core/location/repositories/ILocationRepository";
import {
  LocationStatus,
  LocationType,
  type Location,
} from "@/core/location/types";

/**
 * Heranca territorial do rollout mobility/motoboy (Onda 8 / Mobilidade B).
 *
 * Caracteriza `RolloutService.resolveEffectiveRollout` pela API publica, com
 * repositorios falsos injetados no construtor (sem Supabase, sem rede):
 *
 * 1. Rollout LOCAL vence qualquer ancestral e a config vale INTEIRA
 *    (sem merge): config local sem `motoboy_enabled` sombreia o `true`
 *    herdado -- com o default fail-closed, o leitor da flag ve desligado.
 * 2. Sem rollout local, vale o ancestral mais proximo COM rollout, mesmo
 *    que ele esteja `inactive` (sombreia ancestrais ativos mais distantes).
 * 3. Ancestral cuja LOCALIZACAO esta inativa e pulado (o rollout dele e
 *    ignorado) e a busca continua para cima.
 * 4. Sem rollout em toda a cadeia: DEFAULT inativo, config null.
 * 5. Localizacao pedida inativa: DEFAULT inativo, config null, mesmo com
 *    rollout local ativo.
 * 6. Localizacao inexistente: lanca LOCATION_NOT_FOUND (os leitores de
 *    mobilidade capturam e respondem desligado/null -- fail-closed).
 * 7. `status` e `config` sao eixos separados: rollout `inactive` com
 *    `motoboy_enabled: true` devolve os dois como estao. Quem exige os
 *    dois e a autorizacao (isMobilityActive + isMotoboyEnabled); o leitor
 *    da flag, sozinho, nao olha o status.
 *
 * Pressuposto nao provado aqui: `findAncestors` devolve do mais proximo
 * para o mais distante. A implementacao Supabase caminha por `parent_id`
 * nessa ordem (e inclui o proprio no mesmo com include_self=false, o que
 * aqui so repete a consulta local ja nula); ciclo em `parent_id` nao tem
 * guarda de visitados/profundidade.
 */

const BAIRRO = "loc-bairro";
const CIDADE = "loc-cidade";
const ESTADO = "loc-estado";
const PAIS = "loc-pais";

function location(
  id: string,
  parent_id: string | null,
  status: LocationStatus = LocationStatus.ACTIVE,
): Location {
  return {
    id,
    parent_id,
    type: LocationType.NEIGHBORHOOD,
    slug: id,
    name: id,
    full_name: id,
    geographic_path: `/${id}`,
    status,
    metadata: {},
    created_at: "2026-12-17T00:00:00.000Z",
    updated_at: "2026-12-17T00:00:00.000Z",
  };
}

function rollout(
  location_id: string,
  status: RolloutStatus,
  config: ModuleConfig | null,
): ModuleRollout {
  return {
    id: `rollout-${location_id}`,
    module_key: ModuleKey.MOBILITY,
    location_id,
    status,
    config,
    created_at: "2026-12-17T00:00:00.000Z",
    updated_at: "2026-12-17T00:00:00.000Z",
  };
}

interface Fixture {
  service: RolloutService;
  findByModuleAndLocation: ReturnType<typeof vi.fn>;
  findAncestors: ReturnType<typeof vi.fn>;
}

function makeService(options: {
  locations?: Record<string, Location | null>;
  ancestors?: Location[];
  rollouts?: Record<string, ModuleRollout | null>;
}): Fixture {
  const locations: Record<string, Location | null> = {
    [BAIRRO]: location(BAIRRO, CIDADE),
    [CIDADE]: location(CIDADE, ESTADO),
    [ESTADO]: location(ESTADO, PAIS),
    [PAIS]: location(PAIS, null),
    ...options.locations,
  };
  const ancestors = options.ancestors ?? [
    locations[CIDADE] as Location,
    locations[ESTADO] as Location,
    locations[PAIS] as Location,
  ];
  const rollouts = options.rollouts ?? {};

  const findByModuleAndLocation = vi.fn(
    async (_moduleKey: ModuleKey, locationId: string) =>
      rollouts[locationId] ?? null,
  );
  const findAncestors = vi.fn(async () => ancestors);

  const repository = {
    findByModuleAndLocation,
  } as unknown as IRolloutRepository;
  const locationRepository = {
    findById: vi.fn(async (id: string) => locations[id] ?? null),
    findAncestors,
  } as unknown as ILocationRepository;

  return {
    service: new RolloutService(repository, locationRepository),
    findByModuleAndLocation,
    findAncestors,
  };
}

const input = { module_key: ModuleKey.MOBILITY, location_id: BAIRRO };

describe("heranca territorial do rollout mobility (motoboy)", () => {
  it("local ativo com motoboy_enabled=true vence ancestral desligado, sem consultar ancestrais", async () => {
    const { service, findAncestors } = makeService({
      rollouts: {
        [BAIRRO]: rollout(BAIRRO, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
        [CIDADE]: rollout(CIDADE, RolloutStatus.ACTIVE, {
          motoboy_enabled: false,
        }),
      },
    });

    const { effective_rollout } = await service.getEffectiveRollout(input);

    expect(effective_rollout).toEqual({
      module_key: ModuleKey.MOBILITY,
      location_id: BAIRRO,
      status: RolloutStatus.ACTIVE,
      config: { motoboy_enabled: true },
      source: RolloutSource.LOCAL,
      inherited_from: null,
    });
    expect(findAncestors).not.toHaveBeenCalled();
  });

  it("config local sem a chave sombreia o true herdado (sem merge entre niveis)", async () => {
    const { service } = makeService({
      rollouts: {
        [BAIRRO]: rollout(BAIRRO, RolloutStatus.ACTIVE, { outra_chave: 1 }),
        [CIDADE]: rollout(CIDADE, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
      },
    });

    const { config, source } = await service.getModuleConfig(input);

    expect(source).toBe(RolloutSource.LOCAL);
    expect(config).toEqual({ outra_chave: 1 });
    expect(config).not.toHaveProperty("motoboy_enabled");
  });

  it("local inativo com motoboy_enabled=true sombreia ancestral ativo (status e config sao eixos separados)", async () => {
    const { service } = makeService({
      rollouts: {
        [BAIRRO]: rollout(BAIRRO, RolloutStatus.INACTIVE, {
          motoboy_enabled: true,
        }),
        [CIDADE]: rollout(CIDADE, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
      },
    });

    const { is_active, effective_rollout } =
      await service.isModuleActive(input);

    expect(is_active).toBe(false);
    expect(effective_rollout.source).toBe(RolloutSource.LOCAL);
    expect(effective_rollout.config).toEqual({ motoboy_enabled: true });
  });

  it("sem local, herda do ancestral mais proximo com rollout e para nele", async () => {
    const { service, findByModuleAndLocation } = makeService({
      rollouts: {
        [ESTADO]: rollout(ESTADO, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
        [PAIS]: rollout(PAIS, RolloutStatus.ACTIVE, {
          motoboy_enabled: false,
        }),
      },
    });

    const { effective_rollout } = await service.getEffectiveRollout(input);

    expect(effective_rollout).toEqual({
      module_key: ModuleKey.MOBILITY,
      location_id: BAIRRO,
      status: RolloutStatus.ACTIVE,
      config: { motoboy_enabled: true },
      source: RolloutSource.INHERITED,
      inherited_from: ESTADO,
    });
    // bairro (local) -> cidade (sem rollout) -> estado (para); pais nao e lido
    expect(
      findByModuleAndLocation.mock.calls.map((call) => call[1]),
    ).toEqual([BAIRRO, CIDADE, ESTADO]);
    expect(
      findByModuleAndLocation.mock.calls.every(
        (call) => call[0] === ModuleKey.MOBILITY,
      ),
    ).toBe(true);
  });

  it("rollout inativo do ancestral mais proximo sombreia ancestral ativo mais distante", async () => {
    const { service } = makeService({
      rollouts: {
        [CIDADE]: rollout(CIDADE, RolloutStatus.INACTIVE, {
          motoboy_enabled: true,
        }),
        [ESTADO]: rollout(ESTADO, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
      },
    });

    const { is_active, effective_rollout } =
      await service.isModuleActive(input);

    expect(is_active).toBe(false);
    expect(effective_rollout.source).toBe(RolloutSource.INHERITED);
    expect(effective_rollout.inherited_from).toBe(CIDADE);
  });

  it("ancestral com localizacao inativa e pulado e a busca continua para cima", async () => {
    const cidadeInativa = location(
      CIDADE,
      ESTADO,
      LocationStatus.INACTIVE,
    );
    const { service, findByModuleAndLocation } = makeService({
      locations: { [CIDADE]: cidadeInativa },
      ancestors: [
        cidadeInativa,
        location(ESTADO, PAIS),
        location(PAIS, null),
      ],
      rollouts: {
        [CIDADE]: rollout(CIDADE, RolloutStatus.ACTIVE, {
          motoboy_enabled: false,
        }),
        [ESTADO]: rollout(ESTADO, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
      },
    });

    const { effective_rollout } = await service.getEffectiveRollout(input);

    expect(effective_rollout.source).toBe(RolloutSource.INHERITED);
    expect(effective_rollout.inherited_from).toBe(ESTADO);
    expect(effective_rollout.config).toEqual({ motoboy_enabled: true });
    expect(
      findByModuleAndLocation.mock.calls.map((call) => call[1]),
    ).toEqual([BAIRRO, ESTADO]);
  });

  it("sem rollout em toda a cadeia: DEFAULT inativo com config null", async () => {
    const { service } = makeService({ rollouts: {} });

    const { is_active, effective_rollout } =
      await service.isModuleActive(input);

    expect(is_active).toBe(false);
    expect(effective_rollout).toEqual({
      module_key: ModuleKey.MOBILITY,
      location_id: BAIRRO,
      status: RolloutStatus.INACTIVE,
      config: null,
      source: RolloutSource.DEFAULT,
      inherited_from: null,
    });
  });

  it("localizacao pedida inativa: DEFAULT inativo mesmo com rollout local ativo, sem ler rollout", async () => {
    const { service, findByModuleAndLocation, findAncestors } = makeService({
      locations: {
        [BAIRRO]: location(BAIRRO, CIDADE, LocationStatus.INACTIVE),
      },
      rollouts: {
        [BAIRRO]: rollout(BAIRRO, RolloutStatus.ACTIVE, {
          motoboy_enabled: true,
        }),
      },
    });

    const { effective_rollout } = await service.getEffectiveRollout(input);

    expect(effective_rollout.status).toBe(RolloutStatus.INACTIVE);
    expect(effective_rollout.config).toBeNull();
    expect(effective_rollout.source).toBe(RolloutSource.DEFAULT);
    expect(findByModuleAndLocation).not.toHaveBeenCalled();
    expect(findAncestors).not.toHaveBeenCalled();
  });

  it("localizacao inexistente lanca LOCATION_NOT_FOUND (leitor de mobilidade captura e desliga)", async () => {
    const { service } = makeService({
      locations: { [BAIRRO]: null },
    });

    await expect(service.getEffectiveRollout(input)).rejects.toBeInstanceOf(
      RolloutError,
    );
    await expect(service.getEffectiveRollout(input)).rejects.toMatchObject({
      code: RolloutErrorCode.LOCATION_NOT_FOUND,
    });
  });
});
