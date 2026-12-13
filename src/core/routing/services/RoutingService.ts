/**
 * RoutingService - SSOT para roteamento
 * 
 * Service transversal para cálculo de rotas, ETA e distâncias.
 * Abstrai provider específico e fornece interface unificada.
 * 
 * @module core/routing/services
 */
import { logger } from '@/shared/utils/logger';
import type {
  RouteRequest,
  RouteResponse,
  ETARequest,
  ETAResponse,
  DistanceMatrixRequest,
  DistanceMatrixResponse,
  RoutingProvider,
  TransportProfile,
  PROFILE_MAPPING,
} from '../types';
import type { Coordinates } from '@/core/maps/types';
/**
 * Configuração do RoutingService
 */
interface RoutingServiceConfig {
  provider: RoutingProvider;
  defaultProfile?: TransportProfile;
}

const medidaValida = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;
const arredondarMedida = (v: number, campo: string): number => {
  if (!medidaValida(v)) throw new Error(`Resposta de roteamento inválida: ${campo}`);
  return Math.round(v);
};

/** ETA do provider só com distância/duração finitas e >= 0 (onda17). */
export function normalizeEtaResponse(response: ETAResponse): ETAResponse {
  return {
    ...response,
    distanceMeters: arredondarMedida(response.distanceMeters, 'distanceMeters'),
    durationSeconds: arredondarMedida(response.durationSeconds, 'durationSeconds'),
    durationInTrafficSeconds: response.durationInTrafficSeconds == null
      ? undefined
      : arredondarMedida(response.durationInTrafficSeconds, 'durationInTrafficSeconds'),
  };
}

/** Rota/legs idem: NaN/negativo/infinito não vira ETA exibido (onda17). */
export function normalizeRouteResponse(response: RouteResponse): RouteResponse {
  const normalizarRota = <T extends RouteResponse['routes'][number]>(route: T): T => ({
    ...route,
    distanceMeters: arredondarMedida(route.distanceMeters, 'route.distanceMeters'),
    durationSeconds: arredondarMedida(route.durationSeconds, 'route.durationSeconds'),
    legs: (route.legs ?? []).map((leg) => ({
      ...leg,
      distanceMeters: arredondarMedida(leg.distanceMeters, 'leg.distanceMeters'),
      durationSeconds: arredondarMedida(leg.durationSeconds, 'leg.durationSeconds'),
    })),
  });
  const routes = (response.routes ?? []).map(normalizarRota);
  const primaryRoute = response.primaryRoute
    ? normalizarRota(response.primaryRoute)
    : routes[0];
  return { ...response, routes, primaryRoute };
}

/**
 * Service SSOT de roteamento
 * 
 * Responsabilidades:
 * - Calcular rotas entre pontos
 * - Calcular ETA (tempo estimado)
 * - Calcular matriz de distâncias
 * - Abstrair provider específico
 * - Validar requisições
 * - Normalizar respostas
 */
export class RoutingService {
  private provider: RoutingProvider;
  private defaultProfile: TransportProfile;

  constructor(config: RoutingServiceConfig) {
    this.provider = config.provider;
    this.defaultProfile = config.defaultProfile || 'car';
  }

  /**
   * Calcular rota entre origem e destino
   */
  async calculateRoute(request: RouteRequest): Promise<RouteResponse> {
    this.validateRouteRequest(request);
    
    try {
      const response = await this.provider.calculateRoute(request);
      return this.normalizeRouteResponse(response);
    } catch (error) {
      logger.error('[RoutingService] Erro ao calcular rota:', error);
      throw new Error('Falha ao calcular rota');
    }
  }

  /**
   * Calcular ETA entre origem e destino
   */
  async calculateETA(request: ETARequest): Promise<ETAResponse> {
    this.validateETARequest(request);
    
    try {
      const response = await this.provider.calculateETA(request);
      return this.normalizeETAResponse(response);
    } catch (error) {
      logger.error('[RoutingService] Erro ao calcular ETA:', error);
      throw new Error('Falha ao calcular ETA');
    }
  }

  /**
   * Calcular ETA simples (apenas coordenadas)
   */
  async calculateSimpleETA(
    origin: Coordinates,
    destination: Coordinates,
    profile?: TransportProfile
  ): Promise<ETAResponse> {
    return this.calculateETA({
      origin,
      destination,
      profile: profile || this.defaultProfile,
    });
  }

  /**
   * Calcular matriz de distâncias
   */
  async calculateDistanceMatrix(
    request: DistanceMatrixRequest
  ): Promise<DistanceMatrixResponse> {
    this.validateDistanceMatrixRequest(request);
    
    if (!this.provider.calculateDistanceMatrix) {
      throw new Error('Provider não suporta matriz de distâncias');
    }

    try {
      const response = await this.provider.calculateDistanceMatrix(request);
      return response;
    } catch (error) {
      logger.error('[RoutingService] Erro ao calcular matriz:', error);
      throw new Error('Falha ao calcular matriz de distâncias');
    }
  }

  /**
   * Verificar se provider está disponível
   */
  async isAvailable(): Promise<boolean> {
    try {
      return await this.provider.validate();
    } catch {
      return false;
    }
  }

  /**
   * Obter perfil padrão
   */
  getDefaultProfile(): TransportProfile {
    return this.defaultProfile;
  }

  /**
   * Definir perfil padrão
   */
  setDefaultProfile(profile: TransportProfile): void {
    this.defaultProfile = profile;
  }

  // ============================================
  // VALIDATIONS
  // ============================================

  private validateRouteRequest(request: RouteRequest): void {
    if (!request.origin || !request.destination) {
      throw new Error('Origem e destino são obrigatórios');
    }

    this.validateCoordinates(request.origin);
    this.validateCoordinates(request.destination);

    if (request.waypoints) {
      request.waypoints.forEach((wp) => this.validateCoordinates(wp));
    }

    if (!request.options?.profile) {
      throw new Error('Perfil de transporte é obrigatório');
    }
  }

  private validateETARequest(request: ETARequest): void {
    if (!request.origin || !request.destination) {
      throw new Error('Origem e destino são obrigatórios');
    }

    this.validateCoordinates(request.origin);
    this.validateCoordinates(request.destination);

    if (!request.profile) {
      throw new Error('Perfil de transporte é obrigatório');
    }
  }

  private validateDistanceMatrixRequest(request: DistanceMatrixRequest): void {
    if (!request.origins?.length || !request.destinations?.length) {
      throw new Error('Origens e destinos são obrigatórios');
    }

    request.origins.forEach((origin) => this.validateCoordinates(origin));
    request.destinations.forEach((dest) => this.validateCoordinates(dest));

    if (!request.profile) {
      throw new Error('Perfil de transporte é obrigatório');
    }
  }

  private validateCoordinates(coords: Coordinates): void {
    if (
      !Number.isFinite(coords.latitude) ||
      !Number.isFinite(coords.longitude)
    ) {
      throw new Error('Coordenadas inválidas');
    }

    if (coords.latitude < -90 || coords.latitude > 90) {
      throw new Error('Latitude deve estar entre -90 e 90');
    }

    if (coords.longitude < -180 || coords.longitude > 180) {
      throw new Error('Longitude deve estar entre -180 e 180');
    }
  }

  // ============================================
  // NORMALIZATION
  // ============================================

  private normalizeRouteResponse(response: RouteResponse): RouteResponse {
    return normalizeRouteResponse(response);
  }

  private normalizeETAResponse(response: ETAResponse): ETAResponse {
    return normalizeEtaResponse(response);
  }
}

/**
 * Factory para criar instância do RoutingService
 */
export function createRoutingService(
  provider: RoutingProvider,
  defaultProfile?: TransportProfile
): RoutingService {
  return new RoutingService({ provider, defaultProfile });
}
