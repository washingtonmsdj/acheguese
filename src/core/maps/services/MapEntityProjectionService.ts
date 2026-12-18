/**
 * MapEntityProjectionService - Projeção de entidades para o mapa
 * 
 * SSOT para transformação de entidades do domínio em formato de mapa.
 * Centraliza a lógica de conversão para evitar duplicação.
 * 
 * Responsabilidades:
 * - Converter business → MapMarker
 * - Converter service → MapMarker
 * - Converter classified → MapMarker
 * - Converter event → MapMarker
 * - Converter alert → MapMarker
 * - Validar coordenadas
 * - Enriquecer com metadados
 * 
 * @module core/maps/services
 */
import { logger } from '@/shared/utils/logger';
import { resolveOptionalSafeInternalPath } from '@/shared/utils/safeRedirect';
import { AGENDA_PUBLIC_PATH, APP_MODULE_SLUGS, buildAppModulePath } from '@/shared/config/moduleSlugs';
import { LAUNCH_URLS } from '@/core/routing/config/territory';
import { ProfessionalUrlService } from '@/core/professional/services/ProfessionalUrlService';
import type { MapMarker, MapEntityType, MapEntityStatus, Coordinates } from '../types';
import { isValidCoordinates } from '../types';
import { normalizeNearbyRating } from '@/core/nearby/utils/nearbyRating';
// ============================================
// INPUT TYPES (Entidades do domínio)
// ============================================

/**
 * Interface base para entidades mapeáveis
 */
interface MappableEntity {
  id: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  status?: string;
  slug?: string;
  [key: string]: unknown;
}

/**
 * Opções de projeção
 */
interface ProjectionOptions {
  /** Incluir metadados completos */
  includeMetadata?: boolean;
  /** Calcular score/relevância */
  calculateScore?: boolean;
  /** URL base para construir links */
  baseUrl?: string;
}

// ============================================
// SERVICE
// ============================================

export class MapEntityProjectionService {
  /**
   * Projeta uma entidade genérica para MapMarker
   */
  projectEntity(
    entity: MappableEntity,
    type: MapEntityType,
    options: ProjectionOptions = {}
  ): MapMarker | null {
    // Validar coordenadas
    const coordinates = this.extractCoordinates(entity);
    if (!coordinates) {
      logger.warn(`[MapEntityProjection] Entity ${entity.id} has invalid coordinates`);
      return null;
    }

    // Extrair status
    const status = this.normalizeStatus(entity.status);

    // Construir marker base
    const marker: MapMarker = {
      id: entity.id,
      type,
      coordinates,
      title: entity.name,
      status,
    };

    // Adicionar subtitle se disponível
    if (entity.subtitle || entity.description) {
      marker.subtitle = (entity.subtitle || entity.description) as string;
    }

    // Adicionar somente rota interna validada. Um valor explícito inválido
    // falha fechado e, quando possível, cai para a rota canônica por slug.
    const explicitUrl = resolveOptionalSafeInternalPath(entity.url);
    if (explicitUrl) {
      marker.url = explicitUrl;
    } else if (entity.slug && options.baseUrl) {
      const canonicalUrl = resolveOptionalSafeInternalPath(
        `${options.baseUrl}/${encodeURIComponent(entity.slug)}`,
      );
      if (canonicalUrl) marker.url = canonicalUrl;
    }

    // Adicionar premium flag
    if (entity.is_premium || entity.isPremium) {
      marker.isPremium = true;
    }

    // Adicionar score
    if (options.calculateScore) {
      marker.score = this.calculateScore(entity);
    }

    // Adicionar metadados
    if (options.includeMetadata) {
      marker.metadata = this.extractMetadata(entity, type);
    }

    return marker;
  }

  /**
   * Projeta múltiplas entidades
   */
  projectEntities(
    entities: MappableEntity[],
    type: MapEntityType,
    options: ProjectionOptions = {}
  ): MapMarker[] {
    return entities
      .map((entity) => this.projectEntity(entity, type, options))
      .filter((marker): marker is MapMarker => marker !== null);
  }

  /**
   * Projeta business para MapMarker
   */
  projectBusiness(business: MappableEntity, options: ProjectionOptions = {}): MapMarker | null {
    return this.projectEntity(business, 'business', {
      ...options,
      baseUrl: options.baseUrl || buildAppModulePath(APP_MODULE_SLUGS.business),
    });
  }

  /**
   * Projeta service para MapMarker
   */
  projectService(service: MappableEntity, options: ProjectionOptions = {}): MapMarker | null {
    return this.projectEntity(service, 'service', {
      ...options,
      baseUrl: options.baseUrl || buildAppModulePath(APP_MODULE_SLUGS.services),
    });
  }

  /**
   * Projeta classified para MapMarker
   */
  projectClassified(
    classified: MappableEntity,
    options: ProjectionOptions = {}
  ): MapMarker | null {
    return this.projectEntity(classified, 'classified', {
      ...options,
      baseUrl: options.baseUrl || buildAppModulePath(APP_MODULE_SLUGS.classifieds),
    });
  }

  /**
   * Projeta event para MapMarker
   */
  projectEvent(event: MappableEntity, options: ProjectionOptions = {}): MapMarker | null {
    // Sem rota /eventos montada: marcador de evento abre a agenda viva,
    // sem anexar slug/id ( /agenda/<slug> tambem nao existe).
    return this.projectEntity(
      { ...event, slug: undefined, url: AGENDA_PUBLIC_PATH },
      'event',
      options,
    );
  }

  /**
   * Projeta alert para MapMarker
   */
  projectAlert(alert: MappableEntity, options: ProjectionOptions = {}): MapMarker | null {
    return this.projectEntity(alert, 'alert', {
      ...options,
      baseUrl: options.baseUrl || buildAppModulePath(APP_MODULE_SLUGS.communityAlerts),
    });
  }

  /**
   * Projeta professional para MapMarker
   */
  projectProfessional(
    professional: MappableEntity,
    options: ProjectionOptions = {}
  ): MapMarker | null {
    const publicUrl = ProfessionalUrlService.getCanonicalUrlFromTarget({
      id: professional.id,
      profile_id: typeof professional.profile_id === 'string' ? professional.profile_id : null,
      slug: typeof professional.slug === 'string' ? professional.slug : null,
      geographic_path:
        typeof professional.geographic_path === 'string' ? professional.geographic_path : null,
      geographicPath:
        typeof professional.geographicPath === 'string' ? professional.geographicPath : null,
      state: typeof professional.state === 'string' ? professional.state : null,
      city: typeof professional.city === 'string' ? professional.city : null,
    });

    if (!publicUrl) return null;

    return this.projectEntity(
      { ...professional, url: publicUrl },
      'professional',
      options,
    );
  }

  /**
   * Projeta tourist point para MapMarker
   */
  projectTouristPoint(
    point: MappableEntity,
    options: ProjectionOptions = {}
  ): MapMarker | null {
    return this.projectEntity(point, 'tourist_point', {
      ...options,
      baseUrl: options.baseUrl || LAUNCH_URLS.touristPoints,
    });
  }

  // ============================================
  // PRIVATE HELPERS
  // ============================================

  /**
   * Parse estrito de um eixo de coordenada: número finito ou string
   * numérica não-vazia. `Number('')`/`Number(null)` = 0 e
   * `Number(true)` = 1 inventavam posição real (lat 0) a partir de
   * payload vazio/booleano — aqui isso é ausência, nunca coordenada.
   */
  private parseCoordinateAxis(value: unknown): number | null {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value.trim());
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  /**
   * Extrai coordenadas válidas de uma entidade.
   * Fontes em ordem (direta → address → location): a primeira válida
   * vence; fonte presente mas inválida não bloqueia as seguintes nem
   * vira posição inventada. Nenhuma válida → null (sem marcador).
   */
  private extractCoordinates(entity: MappableEntity): Coordinates | null {
    const sources: unknown[] = [entity, entity.address, entity.location];

    for (const source of sources) {
      if (!source || typeof source !== 'object') continue;
      const record = source as Record<string, unknown>;
      const latitude = this.parseCoordinateAxis(record.latitude);
      const longitude = this.parseCoordinateAxis(record.longitude);
      if (latitude === null || longitude === null) continue;
      const coords = { latitude, longitude };
      if (isValidCoordinates(coords)) return coords;
    }

    return null;
  }

  /**
   * Normaliza status para MapEntityStatus, fail-closed: só afirma
   * 'active' com status ativo explícito. Ausente, vazio ou desconhecido
   * (suspended/blocked/draft/cancelled/…) é 'inactive' — nunca sucesso
   * falso para entidade que o dado não prova estar ativa.
   */
  private normalizeStatus(status?: string): MapEntityStatus {
    const normalized = typeof status === 'string' ? status.trim().toLowerCase() : '';
    if (normalized === 'active' || normalized === 'ativo') return 'active';
    if (normalized === 'pending' || normalized === 'pendente') return 'pending';
    if (normalized === 'expired' || normalized === 'expirado') return 'expired';

    return 'inactive';
  }

  /**
   * Calcula score de relevância
   */
  private calculateScore(entity: MappableEntity): number {
    let score = 0;

    // Premium tem score maior
    if (entity.is_premium || entity.isPremium) {
      score += 100;
    }

    // Verificado tem score maior
    if (entity.is_verified || entity.isVerified) {
      score += 50;
    }

    // Rating/avaliação: inválido (99, NaN, infinito, negativo) vale 0,
    // nunca premia relevância acima de premium/verificado (onda 6).
    score += normalizeNearbyRating(
      typeof entity.rating === 'number' ? entity.rating : undefined,
    ) * 10;

    // Número de reviews: só inteiro positivo, com teto; negativo/NaN vale 0.
    if (
      typeof entity.review_count === 'number' &&
      Number.isInteger(entity.review_count) &&
      entity.review_count > 0
    ) {
      score += Math.min(entity.review_count, 50);
    }

    // Recência (se tiver created_at)
    if (entity.created_at && typeof entity.created_at === 'string') {
      const daysOld = (Date.now() - new Date(entity.created_at).getTime()) / (1000 * 60 * 60 * 24);
      if (daysOld < 30) {
        score += 20;
      }
    }

    return score;
  }

  /**
   * Extrai metadados relevantes
   */
  private extractMetadata(entity: MappableEntity, type: MapEntityType): Record<string, unknown> {
    const metadata: Record<string, unknown> = {
      entityType: type,
    };

    if (entity.category !== undefined) metadata.category = entity.category;
    if (entity.subcategory !== undefined) metadata.subcategory = entity.subcategory;
    if (entity.tags !== undefined) metadata.tags = entity.tags;
    if (entity.phone !== undefined) metadata.phone = entity.phone;
    if (entity.whatsapp !== undefined) metadata.whatsapp = entity.whatsapp;
    if (entity.email !== undefined) metadata.email = entity.email;
    if (entity.website !== undefined) metadata.website = entity.website;
    if (entity.rating !== undefined) {
      metadata.rating = normalizeNearbyRating(
        typeof entity.rating === 'number' ? entity.rating : undefined,
      );
    }
    if (entity.review_count !== undefined) {
      metadata.review_count =
        typeof entity.review_count === 'number' &&
        Number.isInteger(entity.review_count) &&
        entity.review_count > 0
          ? entity.review_count
          : 0;
    }
    if (entity.is_verified !== undefined) metadata.is_verified = entity.is_verified;
    if (entity.is_premium !== undefined) metadata.is_premium = entity.is_premium;
    if (entity.created_at !== undefined) metadata.created_at = entity.created_at;
    if (entity.updated_at !== undefined) metadata.updated_at = entity.updated_at;
    if (entity.coordinate_source !== undefined) metadata.coordinate_source = entity.coordinate_source;
    if (entity.map_layer_key !== undefined) metadata.map_layer_key = entity.map_layer_key;

    // Campos específicos por tipo
    if (type === 'event') {
      if (entity.start_date) metadata.start_date = entity.start_date;
      if (entity.end_date) metadata.end_date = entity.end_date;
    }

    if (type === 'classified') {
      if (entity.price) metadata.price = entity.price;
      if (entity.condition) metadata.condition = entity.condition;
    }

    return metadata;
  }
}

/**
 * Instância singleton do serviço
 */
export const mapEntityProjection = new MapEntityProjectionService();