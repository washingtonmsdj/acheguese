/**
 * Location Repository - Interface
 * 
 * Contrato de persistência para locations.
 */

import type { Location, LocationType, LocationStatus } from '../types';

export interface ILocationRepository {
  /**
   * Busca localização por ID
   */
  findById(id: string): Promise<Location | null>;

  /**
   * Busca localização por path geográfico
   */
  findByPath(path: string): Promise<Location | null>;

  /**
   * Busca um estado ativo por nome, sem carregar a árvore territorial.
   * Implementações podem omitir este fallback quando o consumidor usa o UF canônico.
   */
  findActiveStateByName?(name: string): Promise<Location | null>;

  /**
   * Busca localização por slug dentro de um parent
   */
  findBySlugWithinParent(slug: string, parent_id: string): Promise<Location | null>;

  /**
   * Busca ancestrais de uma localização
   */
  findAncestors(location_id: string, include_self?: boolean): Promise<Location[]>;

  /**
   * Busca descendentes de uma localização (paginado)
   */
  findDescendants(
    location_id: string,
    options: {
      include_self?: boolean;
      max_depth?: number;
      page?: number;
      page_size?: number;
    }
  ): Promise<{ locations: Location[]; total_count: number }>;

  /**
   * Busca filhos diretos de uma localização (paginado)
   */
  findChildren(
    location_id: string,
    options: {
      type?: LocationType;
      status?: LocationStatus;
      page?: number;
      page_size?: number;
    }
  ): Promise<{ locations: Location[]; total_count: number }>;

  /**
   * Busca todas as localizações (para construir árvore)
   */
  findAll(): Promise<Location[]>;

  /**
   * Busca localizações ativas dos tipos informados, com projeção enxuta
   * e paginação completa no servidor (#305). O seletor público usa isto
   * em vez de varrer a tabela inteira via findAll. Opcional: consumidores
   * caem para findAll quando a implementação não oferece.
   */
  findActiveByTypes?(types: LocationType[]): Promise<Location[]>;

  /**
   * Busca localizações por IDs (ex.: cidades-âncora de grupos do seletor),
   * sem carregar a árvore territorial.
   */
  findByIds?(ids: string[]): Promise<Location[]>;

  /**
   * Ativas dos tipos informados sob um prefixo de geographic_path
   * (ex.: cidades de /br/ba/), filtradas no servidor (#305).
   */
  findActiveByTypesAndPathPrefix?(types: LocationType[], pathPrefix: string): Promise<Location[]>;

  /**
   * Filhos ativos diretos de um pai e tipo, projeção enxuta e paginação
   * completa (sem truncar em 1000). Erro de leitura lança — nunca vira [].
   * Consumidores (ex.: landing) delegam aqui em vez de ler `locations` direto.
   */
  findActiveChildren?(parentId: string, type: LocationType): Promise<Location[]>;

  /**
   * Contagem de ativos de um tipo (head count, projeção `id`).
   * Erro de leitura lança — nunca vira 0.
   */
  countActiveByType?(type: LocationType): Promise<number>;

  /**
   * Contagem de filhos ativos de um tipo por pai (head counts).
   * Erro em qualquer pai lança — nunca vira 0 parcial.
   */
  countActiveChildrenByParent?(
    parentIds: string[],
    type: LocationType,
  ): Promise<Map<string, number>>;
}
