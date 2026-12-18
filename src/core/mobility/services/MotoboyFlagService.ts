/**
 * Nucleo unico da flag motoboy (SSOT, Onda 15 / D36).
 *
 * Antes a chave/default/leitura intencao x efetivo/escritores viviam
 * duplicados em MobilityRolloutService (runtime) e
 * AdminMobilityRuntimeService (admin) — cada correcao fail-closed
 * pagava dobrado (Ondas 4/9/10). Agora os dois delegam aqui; a unica
 * diferenca preservada fica nos chamadores: runtime sem locationId
 * cai para a localizacao ativa, admin exige territorio explicito
 * (null => false, nunca o ativo).
 *
 * Autoridades (nao fundir): lifecycle = productModuleRegistry
 * (mobility: paused); estado territorial = rollout efetivo
 * (RolloutService.resolveEffectiveRollout); esta flag e so a chave
 * motoboy_enabled dentro do config desse rollout.
 */

import { RolloutService } from '@/core/rollout/services/RolloutService';
import { createRolloutRepository } from '@/core/rollout/repositories/createRolloutRepository';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { ModuleKey, RolloutStatus } from '@/core/rollout/types';
import { getRecordValue } from '@/shared/utils/recordLookup';

const MOTOBOY_ENABLED_CONFIG_KEY = 'motoboy_enabled';
// Fail-closed: config ausente ou nao-booleana mantem motoboy desabilitado;
// habilitar exige motoboy_enabled=true explicito no rollout do territorio.
const DEFAULT_MOTOBOY_ENABLED = false;

function isObjectRecord(
  value: Record<string, unknown> | null
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export interface MotoboyAdminState {
  configuredEnabled: boolean;
  mobilityActive: boolean;
}

export class MotoboyFlagService {
  private rolloutService: RolloutService;

  constructor() {
    this.rolloutService = new RolloutService(
      createRolloutRepository(),
      createLocationRepository()
    );
  }

  /**
   * Intencao configurada do motoboy (config.motoboy_enabled), sem olhar o
   * status da mobilidade. Serve ao admin pre-configurar/exibir a intencao;
   * NAO autoriza operacao. Fail-closed: erro/ausencia => false.
   * locationId explicito: resolver fallback/guarda e do chamador.
   */
  async isConfiguredEnabled(locationId: string): Promise<boolean> {
    const config = await this.getMobilityConfigForLocation(locationId);
    if (!config) {
      return DEFAULT_MOTOBOY_ENABLED;
    }
    const rawValue = getRecordValue(config, MOTOBOY_ENABLED_CONFIG_KEY);
    return typeof rawValue === 'boolean' ? rawValue : DEFAULT_MOTOBOY_ENABLED;
  }

  /**
   * Estado para exibicao admin: intencao + status lado a lado, numa leitura
   * so. Diferente dos leitores fail-closed, PROPAGA erro de leitura para o
   * painel nao afirmar nem salvar um estado que nao conseguiu ler.
   */
  async getAdminState(locationId: string): Promise<MotoboyAdminState> {
    const result = await this.rolloutService.getEffectiveRollout({
      module_key: ModuleKey.MOBILITY,
      location_id: locationId,
    });
    const config = isObjectRecord(result.effective_rollout.config)
      ? result.effective_rollout.config
      : null;
    const rawValue = config
      ? getRecordValue(config, MOTOBOY_ENABLED_CONFIG_KEY)
      : undefined;

    return {
      configuredEnabled:
        typeof rawValue === 'boolean' ? rawValue : DEFAULT_MOTOBOY_ENABLED,
      mobilityActive: result.effective_rollout.status === RolloutStatus.ACTIVE,
    };
  }

  /**
   * Motoboy EFETIVO para a localizacao: exige mobilidade ativa E
   * motoboy_enabled=true, numa leitura so do rollout efetivo. Intencao
   * gravada com mobilidade inativa (pre-configuracao) nao habilita.
   * Fail-closed: erro/ausencia => false.
   */
  async isEnabled(locationId: string): Promise<boolean> {
    try {
      const state = await this.getAdminState(locationId);
      return state.mobilityActive && state.configuredEnabled;
    } catch {
      return false;
    }
  }

  /**
   * Define o toggle de motoboy no config oficial do rollout mobility.
   * Salvar sem mudanca nao grava: criar override local congelaria a
   * heranca do pai sem o operador perceber (Onda 9/10, D25).
   * NOTA: leitura+escrita nao sao atomicas (sem CAS no
   * setModuleRollout) — escrita concorrente entre as duas pode ser
   * sobrescrita; lacuna conhecida, fora deste patch SSOT.
   */
  async setEnabled(locationId: string, enabled: boolean): Promise<void> {
    const effective = await this.rolloutService.getEffectiveRollout({
      module_key: ModuleKey.MOBILITY,
      location_id: locationId,
    });

    const currentConfig = isObjectRecord(effective.effective_rollout.config)
      ? effective.effective_rollout.config
      : {};

    const currentRaw = getRecordValue(currentConfig, MOTOBOY_ENABLED_CONFIG_KEY);
    const currentEnabled =
      typeof currentRaw === 'boolean' ? currentRaw : DEFAULT_MOTOBOY_ENABLED;
    if (currentEnabled === enabled) {
      return;
    }

    await this.rolloutService.setModuleRollout({
      module_key: ModuleKey.MOBILITY,
      location_id: locationId,
      status: effective.effective_rollout.status,
      config: {
        ...currentConfig,
        [MOTOBOY_ENABLED_CONFIG_KEY]: enabled,
      },
    });
  }

  /**
   * Liga/desliga o modulo de mobilidade para uma localizacao.
   * Status ja no valor pedido nao cria override local (idem D25).
   */
  async setMobilityEnabled(locationId: string, enabled: boolean): Promise<void> {
    const effective = await this.rolloutService.getEffectiveRollout({
      module_key: ModuleKey.MOBILITY,
      location_id: locationId,
    });

    const currentConfig = isObjectRecord(effective.effective_rollout.config)
      ? effective.effective_rollout.config
      : {};

    const currentlyActive =
      effective.effective_rollout.status === RolloutStatus.ACTIVE;
    if (currentlyActive === enabled) {
      return;
    }

    await this.rolloutService.setModuleRollout({
      module_key: ModuleKey.MOBILITY,
      location_id: locationId,
      status: enabled ? RolloutStatus.ACTIVE : RolloutStatus.INACTIVE,
      config: currentConfig,
    });
  }

  private async getMobilityConfigForLocation(
    locationId: string
  ): Promise<Record<string, unknown> | null> {
    try {
      const result = await this.rolloutService.getModuleConfig({
        module_key: ModuleKey.MOBILITY,
        location_id: locationId,
      });
      return isObjectRecord(result.config) ? result.config : null;
    } catch {
      return null;
    }
  }
}

export const motoboyFlagService = new MotoboyFlagService();
