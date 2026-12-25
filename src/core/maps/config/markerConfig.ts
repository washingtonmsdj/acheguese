/**
 * markerConfig - SSOT de configuracao visual de marcadores por tipo.
 *
 * Usado por:
 * - MapLibreAdapter (DOM puro para MapLibre GL JS)
 * - MapLayerControl (cores das camadas)
 *
 * Fail-closed: tipo/camada fora do contrato nunca é afirmado como
 * outro tipo (antes: desconhecido virava "Negócio") nem ecoado como
 * label cru (antes: camada legítima `boundaries` exibia o slug).
 * Desconhecido recebe config neutra e honesta ("?"); toda chave do
 * contrato MapLayerKey tem config própria e humana. Configs são
 * congeladas: mutação de um consumidor não polui o SSOT.
 */

import type { MapEntityType, MapLayerKey } from "../types/core";

export interface MarkerTypeConfig {
  readonly label: string;
  readonly abbr: string;
  readonly color: string;
  readonly iconClass: string;
}

function freezeConfig(config: MarkerTypeConfig): MarkerTypeConfig {
  return Object.freeze(config);
}

export const MARKER_TYPE_CONFIG: Readonly<
  Record<MapEntityType, MarkerTypeConfig>
> = Object.freeze({
  business: freezeConfig({ label: "Negócio", abbr: "E", color: "#3b82f6", iconClass: "text-blue-500" }),
  service: freezeConfig({ label: "Serviço", abbr: "S", color: "#10b981", iconClass: "text-emerald-500" }),
  classified: freezeConfig({ label: "Classificado", abbr: "C", color: "#f59e0b", iconClass: "text-amber-500" }),
  event: freezeConfig({ label: "Evento", abbr: "EV", color: "#8b5cf6", iconClass: "text-purple-500" }),
  alert: freezeConfig({ label: "Alerta", abbr: "!", color: "#ef4444", iconClass: "text-red-500" }),
  professional: freezeConfig({ label: "Profissional", abbr: "P", color: "#f97316", iconClass: "text-orange-500" }),
  tourist_point: freezeConfig({ label: "Ponto Turístico", abbr: "T", color: "#14b8a6", iconClass: "text-teal-500" }),
  driver: freezeConfig({ label: "Motorista", abbr: "M", color: "#6b7280", iconClass: "text-gray-500" }),
  ride: freezeConfig({ label: "Corrida", abbr: "R", color: "#6b7280", iconClass: "text-gray-500" }),
  user_location: freezeConfig({ label: "Você", abbr: "V", color: "#10b981", iconClass: "text-emerald-500" }),
});

const UNKNOWN_MARKER_CONFIG = freezeConfig({
  label: "Tipo desconhecido",
  abbr: "?",
  color: "#6b7280",
  iconClass: "text-gray-500",
});

const UNKNOWN_LAYER_CONFIG = freezeConfig({
  label: "Camada desconhecida",
  abbr: "?",
  color: "#6b7280",
  iconClass: "text-gray-500",
});

export function getMarkerConfig(type: MapEntityType): MarkerTypeConfig {
  switch (type) {
    case "business":
    case "service":
    case "classified":
    case "event":
    case "alert":
    case "professional":
    case "tourist_point":
    case "driver":
    case "ride":
    case "user_location":
      return MARKER_TYPE_CONFIG[type];
    default:
      return UNKNOWN_MARKER_CONFIG;
  }
}

/**
 * Config de toda camada do contrato — exaustivo por tipo: camada
 * nova em MapLayerKey sem config aqui quebra a compilação, em vez
 * de cair em fallback com slug cru na tela.
 */
const LAYER_CONFIG: Readonly<Record<MapLayerKey, MarkerTypeConfig>> =
  Object.freeze({
    businesses: MARKER_TYPE_CONFIG.business,
    gastronomy: freezeConfig({
      ...MARKER_TYPE_CONFIG.business,
      label: "Gastronomia",
      color: "#dc2626",
      iconClass: "text-red-600",
    }),
    services: MARKER_TYPE_CONFIG.service,
    classifieds: MARKER_TYPE_CONFIG.classified,
    events: MARKER_TYPE_CONFIG.event,
    alerts: MARKER_TYPE_CONFIG.alert,
    professionals: MARKER_TYPE_CONFIG.professional,
    tourist_points: MARKER_TYPE_CONFIG.tourist_point,
    mobility: MARKER_TYPE_CONFIG.driver,
    user_location: MARKER_TYPE_CONFIG.user_location,
    service_areas: freezeConfig({
      label: "Áreas de atendimento",
      abbr: "AA",
      color: "#0891b2",
      iconClass: "text-cyan-600",
    }),
    boundaries: freezeConfig({
      label: "Limites territoriais",
      abbr: "LT",
      color: "#475569",
      iconClass: "text-slate-600",
    }),
  });

export function getLayerConfig(key: MapLayerKey): MarkerTypeConfig {
  switch (key) {
    case "businesses":
    case "gastronomy":
    case "services":
    case "classifieds":
    case "events":
    case "alerts":
    case "professionals":
    case "tourist_points":
    case "mobility":
    case "user_location":
    case "service_areas":
    case "boundaries":
      return LAYER_CONFIG[key];
    default:
      return UNKNOWN_LAYER_CONFIG;
  }
}
