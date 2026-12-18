/**
 * BaseLocationService
 *
 * Núcleo compartilhado entre TODOS os módulos que integram a fundação geográfica.
 * Contém lógica comum para community, business, services, classifieds E mobility.
 *
 * NÃO usar diretamente — estender em cada módulo.
 * 
 * SSOT: Todos os LocationServices devem estender esta classe.
 */

import { locationContextStore } from '@/core/location/stores/LocationContextStore';
import { LocationService } from '@/core/location/services/LocationService';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { LocationStatus, LocationType } from '@/core/location/types/index';
import type { Location, TerritoryFilter } from '@/core/location/types/index';

export abstract class BaseLocationService {
  protected locationService: LocationService;

  constructor() {
    // Usa a factory canônica de locations; produção e desenvolvimento seguem o mesmo contrato.
    this.locationService = new LocationService(createLocationRepository());
  }

  /** Localização ativa do contexto do app */
  getActiveLocation(): Location | null {
    return locationContextStore.getActiveLocation();
  }

  /** Subscreve a mudanças de localização. Retorna cleanup. */
  subscribe(listener: () => void): () => void {
    return locationContextStore.subscribe(listener);
  }

  /** location_id do contexto, trimado; id malformado nunca é identidade provada */
  getActiveLocationId(): string | null {
    const id = this.getActiveLocation()?.id;
    return typeof id === 'string' && id.trim() ? id.trim() : null;
  }

  /** Verifica se há localização ativa */
  hasActiveLocation(): boolean {
    return this.getActiveLocation() !== null;
  }

  /** Nome da localização ativa para exibição */
  getActiveLocationName(): string | null {
    const name = this.getActiveLocation()?.name;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  }

  /** Verifica se localização ativa é cidade */
  isCity(): boolean {
    return this.getActiveLocation()?.type === LocationType.CITY;
  }

  /** Verifica se localização ativa é distrito */
  isDistrict(): boolean {
    const type = this.getActiveLocation()?.type;
    return type === LocationType.DISTRICT || type === LocationType.NEIGHBORHOOD;
  }

  /** Valida se um location_id é válido e ativo na fundação */
  async validateLocationId(locationId: string): Promise<boolean> {
    try {
      const result = await this.locationService.validateLocation({
        location_id: locationId,
        required_status: LocationStatus.ACTIVE,
      });
      return result.is_valid;
    } catch {
      return false;
    }
  }

  /**
   * Obtém location_id operacional para filtros.
   * 
   * Comportamento padrão: retorna location_id ativo.
   * Mobility override: promove district → city (rotas cruzam bairros).
   * 
   * @returns location_id para usar em queries
   */
  async getOperationalLocationId(): Promise<string | null> {
    return this.getActiveLocationId();
  }

  /**
   * Escopo de filtro padrão: district → 'district', city → 'city'.
   * Mobility sobrescreve isso com regra própria (sempre 'city').
   */
  getFilterScope(): 'city' | 'district' | 'none' {
    const location = this.getActiveLocation();
    if (!location) return 'none';
    if (location.type === LocationType.DISTRICT || location.type === LocationType.NEIGHBORHOOD) return 'district';
    if (location.type === LocationType.CITY) return 'city';
    // Estado/país/tipo desconhecido não é cidade: sem escopo cidade/distrito
    // comprovado, o honesto é 'none' — nunca promover a 'city'.
    return 'none';
  }

  /**
   * Comportamento padrão quando não há localização ativa.
   * Cada módulo pode customizar a mensagem.
   */
  abstract getDefaultBehavior(): {
    allowListing: boolean;
    showMessage: string;
    filterScope: 'none';
  };

  /**
   * Retorna o TerritoryFilter canônico para uso em queries.
   *
   * Este método resolve apenas a partir do LocationContextStore (location ativa).
   * Em paginas de modulo com rota territorial, usar useModuleTerritoryFilter()
   * na borda da pagina para preservar grupos e activeMemberIds.
   *
   * scope: 'location' → eq(location_id, id)
   * scope: 'none'     → sem filtro (território não resolvido)
   */
  getTerritoryFilter(): TerritoryFilter {
    const location = this.getActiveLocation();
    if (!location) return { scope: 'none' };
    const locationId = this.getActiveLocationId();
    if (!locationId) {
      // Localização ativa com id malformado não vira filtro vazio nem
      // 'none' (sem filtro = vazamento de todos os territórios).
      throw new Error('Filtro territorial inválido: localização ativa sem location_id válido');
    }
    return { scope: 'location', location_id: locationId };
  }

}
