import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * OSRMProvider - Provider de roteamento usando OSRM
 * 
 * Implementação real de RoutingProvider usando Open Source Routing Machine.
 * 
 * OSRM: https://project-osrm.org/
 * API Docs: http://project-osrm.org/docs/v5.24.0/api/
 * 
 * FASE 1: Usa servidor público demo.project-osrm.org (limite: 1 req/s)
 * FASE 2: Self-hosted em produção
 * 
 * @module integrations/maps/providers
 */
import { logger } from '@/shared/utils/logger';
import { fetchJsonBounded } from '@/shared/utils/boundedJsonFetch';
import type {
  RoutingProvider,
  RouteRequest,
  RouteResponse,
  ETARequest,
  ETAResponse,
  DistanceMatrixRequest,
  DistanceMatrixResponse,
  DistanceMatrixElement,
  Route,
  RouteLeg,
  RouteStep,
  TransportProfile,
} from '@/core/routing/types';
import type { Coordinates } from '@/core/maps/types';
import { isValidCoordinates } from '@/shared/validation/validators/common.validators';

// Coordenada provada: WGS84 finito (SSOT shared) e nunca o sentinela
// 0,0. Runtime de integrations não importa de core (camada reversa).
function isProvenCoordinates(coords: Partial<Coordinates>): coords is Coordinates {
  return (
    isValidCoordinates(coords.latitude, coords.longitude) &&
    !(
      Math.abs(coords.latitude as number) < 0.000001 &&
      Math.abs(coords.longitude as number) < 0.000001
    )
  );
}

// ============================================
// CONFIGURAÇÃO
// ============================================

interface OSRMConfig {
  /** URL base do servidor OSRM */
  baseUrl: string;
  /** Timeout em ms */
  timeout?: number;
  /** Retry automático */
  retries?: number;
}

interface OSRMStep {
  distance: number;
  duration: number;
  name?: string | null;
  maneuver?: {
    type?: string | null;
  } | null;
  geometry: {
    coordinates: [number, number][];
  };
}

interface OSRMLeg {
  distance: number;
  duration: number;
  steps: OSRMStep[];
}

interface OSRMRouteData {
  distance: number;
  duration: number;
  confidence?: number | null;
  weight?: number | null;
  geometry: {
    coordinates: [number, number][];
  };
  legs: OSRMLeg[];
}

interface OSRMRouteResponse {
  code: string;
  message?: string;
  routes: OSRMRouteData[];
}

interface OSRMTableResponse {
  code: string;
  durations: Array<Array<number | null>>;
  distances?: Array<Array<number | null>>;
}

// Rota com overview=full, steps e annotations gera GeoJSON grande:
// teto dedicado de 10 MB (o padrão de 1 MB do helper é pros demais).
const OSRM_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

const DEFAULT_CONFIG: OSRMConfig = {
  // FASE 1: Servidor público (desenvolvimento)
  baseUrl: 'https://router.project-osrm.org',
  // FASE 2: Self-hosted (produção)
  // baseUrl: process.env.OSRM_URL || 'https://osrm.seudominio.com',
  timeout: 5000,
  retries: 2,
};

// ============================================
// MAPEAMENTO DE PERFIS
// ============================================

/**
 * Mapeia perfis internos para perfis OSRM
 */
const PROFILE_MAP: Record<TransportProfile, string> = {
  car: 'car',
  motorcycle: 'car', // OSRM não tem perfil específico para moto
  foot: 'foot',
  bicycle: 'bicycle',
};

// ============================================
// VALIDAÇÃO FAIL-CLOSED (fronteira do provider)
// Resposta malformada do servidor de rotas é erro, nunca rota/ETA/matriz
// inventada: medida NaN/negativa/string, geometria fora do WGS84, rota
// vazia ou matriz sem distâncias não viram sucesso.
// ============================================

const invalida = (campo: string): Error =>
  new Error(`Resposta OSRM inválida: ${campo}`);

const medida = (valor: unknown, campo: string): number => {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) {
    throw invalida(campo);
  }
  return Math.round(valor);
};

const geometria = (bruto: unknown, campo: string): Coordinates[] => {
  const coords = (bruto as { coordinates?: unknown } | null)?.coordinates;
  if (!Array.isArray(coords) || coords.length === 0) throw invalida(campo);
  return coords.map((par) => {
    if (!Array.isArray(par) || par.length !== 2) throw invalida(campo);
    const [longitude, latitude] = par as unknown[];
    const ponto = { latitude, longitude } as Coordinates;
    if (!isProvenCoordinates(ponto)) throw invalida(campo);
    return ponto;
  });
};

const rotasDaResposta = (data: OSRMRouteResponse): OSRMRouteData[] => {
  if (!data || typeof data !== 'object' || data.code !== 'Ok') {
    throw new Error(
      `OSRM error: ${data?.code ?? 'sem código'} - ${data?.message || 'Unknown error'}`,
    );
  }
  if (!Array.isArray(data.routes) || data.routes.length === 0) {
    throw invalida('routes');
  }
  return data.routes;
};

const perfilOsrm = (profile: TransportProfile): string => {
  const perfil = PROFILE_MAP[profile];
  if (!perfil) throw new Error(`Perfil de transporte inválido: ${String(profile)}`);
  return perfil;
};

// ============================================
// OSRM PROVIDER
// ============================================

export class OSRMProvider implements RoutingProvider {
  private config: OSRMConfig;

  constructor(config?: Partial<OSRMConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Calcular rota entre pontos
   */
  async calculateRoute(request: RouteRequest): Promise<RouteResponse> {
    const startTime = Date.now();

    try {
      const profile = perfilOsrm(request.options?.profile);
      const coordinates = this.buildCoordinatesString([
        request.origin,
        ...(request.waypoints || []),
        request.destination,
      ]);

      // Parâmetros OSRM
      const params = new URLSearchParams({
        overview: 'full',
        geometries: 'geojson',
        steps: 'true',
        annotations: 'true',
        alternatives: request.options.alternatives ? 'true' : 'false',
      });

      const url = `${this.config.baseUrl}/route/v1/${profile}/${coordinates}?${params}`;

      const data = await this.fetchJson<OSRMRouteResponse>(url);

      // Converter resposta OSRM para formato interno
      const routes = rotasDaResposta(data).map((osrmRoute, index) =>
        this.convertOSRMRoute(osrmRoute, index, request)
      );

      const processingTime = Date.now() - startTime;

      logger.info('[OSRMProvider] Rota calculada', {
        distance: routes[0].distanceMeters,
        duration: routes[0].durationSeconds,
        processingTime,
      });

      return {
        routes,
        primaryRoute: routes[0],
        processingTimeMs: processingTime,
      };
    } catch (error) {
      logger.error('[OSRMProvider] Erro ao calcular rota', error as Error);
      throw new Error(`Falha ao calcular rota: ${extractErrorMessage(error)}`);
    }
  }

  /**
   * Calcular ETA (Estimated Time of Arrival)
   */
  async calculateETA(request: ETARequest): Promise<ETAResponse> {
    try {
      const profile = perfilOsrm(request.profile);
      const coordinates = this.buildCoordinatesString([
        request.origin,
        request.destination,
      ]);

      // Usar endpoint /route com overview=false para performance
      const params = new URLSearchParams({
        overview: 'false',
        geometries: 'geojson',
        steps: 'false',
      });

      const url = `${this.config.baseUrl}/route/v1/${profile}/${coordinates}?${params}`;

      const data = await this.fetchJson<OSRMRouteResponse>(url);

      const route = rotasDaResposta(data)[0];

      return {
        distanceMeters: medida(route.distance, 'route.distance'),
        durationSeconds: medida(route.duration, 'route.duration'),
        // OSRM não fornece duração com tráfego nativamente
        durationInTrafficSeconds: undefined,
      };
    } catch (error) {
      logger.error('[OSRMProvider] Erro ao calcular ETA', error as Error);
      throw new Error(`Falha ao calcular ETA: ${extractErrorMessage(error)}`);
    }
  }

  /**
   * Calcular matriz de distâncias
   */
  async calculateDistanceMatrix(
    request: DistanceMatrixRequest
  ): Promise<DistanceMatrixResponse> {
    try {
      const profile = perfilOsrm(request.profile);
      
      // OSRM Table API
      const sources = request.origins.map((_, i) => i).join(';');
      const destinations = request.destinations
        .map((_, i) => i + request.origins.length)
        .join(';');
      
      const allCoords = [...request.origins, ...request.destinations];
      const coordinates = this.buildCoordinatesString(allCoords);

      const params = new URLSearchParams({
        sources,
        destinations,
        // Sem annotations o Table só devolve durations e a distância
        // virava 0 m com status 'ok' (sucesso falso).
        annotations: 'distance,duration',
      });

      const url = `${this.config.baseUrl}/table/v1/${profile}/${coordinates}?${params}`;

      const data = await this.fetchJson<OSRMTableResponse>(url);

      if (!data || typeof data !== 'object' || data.code !== 'Ok') {
        throw new Error(`OSRM error: ${data?.code ?? 'sem código'}`);
      }

      // Dimensões têm que casar com origens × destinos pedidos e as
      // distâncias pedidas têm que vir: matriz parcial/0 m não é sucesso.
      const linhas = request.origins.length;
      const colunas = request.destinations.length;
      const gradeValida = (grade: unknown): grade is Array<Array<number | null>> =>
        Array.isArray(grade) &&
        grade.length === linhas &&
        grade.every((row) => Array.isArray(row) && row.length === colunas);
      if (!gradeValida(data.durations) || !gradeValida(data.distances)) {
        throw invalida('durations/distances');
      }
      const distances = data.distances;

      const matrix = data.durations.map((row, i) =>
        row.map((duration, j): DistanceMatrixElement => {
          const distance = distances[i][j];
          if (duration === null && distance === null) {
            return { distanceMeters: 0, durationSeconds: 0, status: 'not_found' };
          }
          if (duration === null || distance === null) {
            throw invalida(`matrix[${i}][${j}]`);
          }
          return {
            distanceMeters: medida(distance, `matrix[${i}][${j}].distance`),
            durationSeconds: medida(duration, `matrix[${i}][${j}].duration`),
            status: 'ok',
          };
        })
      );

      return {
        matrix,
        origins: request.origins,
        destinations: request.destinations,
      };
    } catch (error) {
      logger.error('[OSRMProvider] Erro ao calcular matriz', error as Error);
      throw new Error(`Falha ao calcular matriz: ${extractErrorMessage(error)}`);
    }
  }

  /**
   * Validar se provider está disponível
   */
  async validate(): Promise<boolean> {
    try {
      // Testar com rota simples
      const testCoords = '-38.5,-12.9;-38.4,-12.8';
      const url = `${this.config.baseUrl}/route/v1/car/${testCoords}?overview=false`;
      
      const data = await this.fetchJson<OSRMRouteResponse>(url, 3000);
      
      return data.code === 'Ok';
    } catch {
      return false;
    }
  }

  // ============================================
  // PRIVATE HELPERS
  // ============================================

  /**
   * Converter rota OSRM para formato interno
   */
  private convertOSRMRoute(
    osrmRoute: OSRMRouteData,
    index: number,
    request: RouteRequest
  ): Route {
    if (!osrmRoute || typeof osrmRoute !== 'object') throw invalida('route');
    const distanceMeters = medida(osrmRoute.distance, 'route.distance');
    const durationSeconds = medida(osrmRoute.duration, 'route.duration');
    for (const campo of ['confidence', 'weight'] as const) {
      const valor = osrmRoute[campo];
      if (valor != null && (typeof valor !== 'number' || !Number.isFinite(valor))) {
        throw invalida(`route.${campo}`);
      }
    }
    if (!Array.isArray(osrmRoute.legs) || osrmRoute.legs.length === 0) {
      throw invalida('route.legs');
    }

    // Extrair geometria (só pontos WGS84 comprovados)
    const geometry = geometria(osrmRoute.geometry, 'route.geometry');

    // Converter legs
    const legs: RouteLeg[] = osrmRoute.legs.map((osrmLeg, legIndex) => {
      const legCoords: Coordinates[] = [];
      let coordIndex = 0;

      // Extrair coordenadas da leg
      if (!osrmLeg || typeof osrmLeg !== 'object' || !Array.isArray(osrmLeg.steps)) {
        throw invalida('leg.steps');
      }
      osrmLeg.steps.forEach((step) => {
        const total = geometria(step?.geometry, 'step.geometry').length;
        const stepCoords = geometry.slice(coordIndex, coordIndex + total);
        legCoords.push(...stepCoords);
        coordIndex += total - 1;
      });

      // Converter steps
      const steps: RouteStep[] = osrmLeg.steps.map((osrmStep) => {
        if (osrmStep.name != null && typeof osrmStep.name !== 'string') {
          throw invalida('step.name');
        }
        const maneuver = osrmStep.maneuver?.type;
        if (maneuver != null && typeof maneuver !== 'string') {
          throw invalida('step.maneuver.type');
        }
        return {
          distanceMeters: medida(osrmStep.distance, 'step.distance'),
          durationSeconds: medida(osrmStep.duration, 'step.duration'),
          instruction: osrmStep.name || 'Continue',
          maneuver: maneuver ?? undefined,
          coordinates: geometria(osrmStep.geometry, 'step.geometry'),
        };
      });

      return {
        distanceMeters: medida(osrmLeg.distance, 'leg.distance'),
        durationSeconds: medida(osrmLeg.duration, 'leg.duration'),
        coordinates: legCoords,
        steps,
        origin:
          legIndex === 0
            ? request.origin
            : request.waypoints?.at(legIndex - 1) ?? request.origin,
        destination:
          legIndex === osrmRoute.legs.length - 1
            ? request.destination
            : request.waypoints?.at(legIndex) ?? request.destination,
      };
    });

    // Calcular bounds
    const lats = geometry.map((c) => c.latitude);
    const lngs = geometry.map((c) => c.longitude);
    const bounds: [number, number, number, number] = [
      Math.min(...lngs),
      Math.min(...lats),
      Math.max(...lngs),
      Math.max(...lats),
    ];

    return {
      id: `osrm-route-${index}-${Date.now()}`,
      distanceMeters,
      durationSeconds,
      geometry,
      legs,
      bounds,
      summary: `${(distanceMeters / 1000).toFixed(1)} km via ${legs[0].steps?.[0]?.instruction || 'rota'}`,
      metadata: {
        provider: 'osrm',
        confidence: osrmRoute.confidence ?? undefined,
        weight: osrmRoute.weight ?? undefined,
      },
    };
  }

  /**
   * Construir string de coordenadas para OSRM
   * Formato: "lng1,lat1;lng2,lat2;..."
   */
  private buildCoordinatesString(coords: Coordinates[]): string {
    if (!Array.isArray(coords) || coords.length === 0) {
      throw new Error('Coordenadas inválidas');
    }
    return coords
      .map((c) => {
        if (!c || !isProvenCoordinates(c)) {
          throw new Error('Coordenadas inválidas');
        }
        return `${c.longitude},${c.latitude}`;
      })
      .join(';');
  }

  /**
   * Fetch JSON limitado: sem credenciais, sem seguir redirect (um 30x do
   * servidor de rotas não leva a chamada pra outra origem), timeout do
   * provider e teto de corpo por stream.
   */
  private async fetchJson<T>(
    url: string,
    timeout: number = this.config.timeout!
  ): Promise<T> {
    const response = await fetchJsonBounded<T>(url, {
      headers: {
        'User-Agent': 'VizinhancaApp/1.0',
      },
      timeoutMs: timeout,
      maxBytes: OSRM_MAX_RESPONSE_BYTES,
    });

    if (!response.ok || !response.data) {
      throw new Error(`HTTP ${response.status}`);
    }

    return response.data;
  }
}

/**
 * Instância singleton com configuração padrão
 */
export const osrmProvider = new OSRMProvider();

/**
 * Factory para criar instância com configuração customizada
 */
export function createOSRMProvider(config: Partial<OSRMConfig>): OSRMProvider {
  return new OSRMProvider(config);
}
