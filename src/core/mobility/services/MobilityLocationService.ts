/**
 * Mobility Location Service
 *
 * Integra o módulo mobility com a fundação geográfica.
 *
 * DISTINÇÃO CANÔNICA:
 * - "Contexto geográfico do app" → district/city ativo via locationContextStore
 *   Usado para: filtrar rotas disponíveis, verificar rollout, escopo de listagem
 * - "Localização operacional da corrida" → coordenadas GPS (lat/lng) em tempo real
 *   Domínio interno da corrida, NÃO toca na fundação geográfica
 *
 * REGRA DE ESCOPO OPERACIONAL (resolvida neste serviço, sem depender do backend):
 * - Mobility opera por CITY. Rotas cruzam bairros.
 * - Se activeLocation for CITY → usa city_id diretamente
 * - Se activeLocation for DISTRICT → resolve para city_parent_id via LocationService
 * - A promoção district → city é responsabilidade de getOperationalLocationId()
 * 
 * REFATORAÇÃO: Agora estende BaseLocationService (SSOT).
 */

import { BaseLocationService } from '@/core/location/services/BaseLocationService';
import { LocationType } from '@/core/location/types/index';

export class MobilityLocationService extends BaseLocationService {
  /**
   * Override: Obtém o location_id operacional para filtros de rotas.
   *
   * REGRA CANÔNICA: mobility opera por cidade.
   * - CITY ativo → retorna city_id
   * - DISTRICT ativo → resolve para city (parent_id) via LocationService
   *
   * A promoção district → city vive aqui, no MobilityLocationService.
   * A resolucao nao depende de backend/view.
   */
  async getOperationalLocationId(): Promise<string | null> {
    const location = this.getActiveLocation();
    if (!location) return null;

    // Já é cidade — retorna direto
    if (location.type === LocationType.CITY) {
      return location.id;
    }

    // Distrito/bairro — resolve para a cidade pai. Fail-closed: o retorno
    // é sempre um city_id provado ou erro; nunca o id do distrito (que os
    // consumidores leriam como cidade) nem id de estado/país.
    if (
      location.type === LocationType.DISTRICT ||
      location.type === LocationType.NEIGHBORHOOD
    ) {
      if (!location.parent_id) {
        throw new Error(
          `MobilityLocationService: ${location.type} ${location.id} sem cidade pai (parent_id ausente)`,
        );
      }
      // Erro de leitura propaga: erro ≠ distrito promovido.
      const output = await this.locationService.getLocationById({
        id: location.parent_id
      });
      const parent = output.location;
      if (
        !parent ||
        parent.id !== location.parent_id ||
        parent.type !== LocationType.CITY
      ) {
        throw new Error(
          `MobilityLocationService: pai ${location.parent_id} de ${location.id} não é a cidade provada`,
        );
      }
      return parent.id;
    }

    throw new Error(
      `MobilityLocationService: localização ativa ${location.type} ${location.id} não é cidade nem distrito promovível`,
    );
  }

  /**
   * Override: Escopo de filtro para listagem de rotas.
   * Sempre retorna 'city' — mobility não opera por distrito.
   */
  getFilterScope(): 'city' | 'none' {
    const location = this.getActiveLocation();
    if (!location) return 'none';
    return 'city';
  }

  /**
   * Comportamento padrão quando não há localização de contexto ativa.
   */
  getDefaultBehavior() {
    return {
      allowListing: false,
      showMessage: 'Selecione uma localização para ver as rotas disponíveis',
      filterScope: 'none' as const
    };
  }
}

// Singleton instance
export const mobilityLocationService = new MobilityLocationService();
