import type { PlatformCapabilityKey } from "./platformCapabilityRegistry";

export type ProductModuleStatus = "active" | "paused";

export type ProductModuleKey =
  | "business"
  | "community"
  | "gastronomy"
  | "services"
  | "classifieds"
  | "touristPoints"
  | "education"
  | "jobs"
  | "events"
  | "communication"
  | "mobility"
  | "coupons"
  | "gamification"
  | "communityAlerts"
  | "communityIssues"
  | "communityLostFound"
  | "communityCommunication"
  | "familySafety"
  | "billing"
  | "publicAnalytics";

export interface ProductModuleLifecycle {
  status: ProductModuleStatus;
  dependsOnProductModules?: readonly ProductModuleKey[];
  dependsOnCapabilities?: readonly PlatformCapabilityKey[];
}

/**
 * Domain/product modules only.
 *
 * Horizontal capabilities (Search, Messaging, Map, Nearby, Auth, Profile,
 * Territory, Location, Notifications and Central) live in
 * platformCapabilityRegistry.ts.
 *
 * Launch alignment (decisao do dono, 2026-12-13): o portal do Complexo do
 * Nordeste e a verdade publica. Estao ativos os modulos cujas superficies o
 * portal serve hoje:
 *   business   -> /comercio
 *   gastronomy -> /gastronomia e /gastronomia/:slug
 *   services   -> /servicos
 *   events     -> /agenda
 * As demais areas do portal (cultura, populacao, oportunidades) sao areas
 * nativas do portal, sem chave de lifecycle propria. Seguem pausados os
 * modulos cujas superficies o portal NAO serve (/classificados, /vagas,
 * /educacao, /pontos-turisticos, /comunidade etc.): ativar um deles
 * ligaria superficies de modulo que nao sao a realidade publica atual.
 */
export const PRODUCT_MODULE_REGISTRY: Record<
  ProductModuleKey,
  ProductModuleLifecycle
> = {
  business: { status: "active" },

  community: { status: "paused" },
  gastronomy: {
    status: "active",
    dependsOnProductModules: ["business"],
  },
  services: { status: "active" },
  classifieds: { status: "paused" },
  touristPoints: {
    status: "paused",
    dependsOnCapabilities: ["map"],
  },
  education: {
    status: "paused",
    dependsOnProductModules: ["business"],
  },
  jobs: {
    status: "paused",
    dependsOnProductModules: ["classifieds"],
  },
  events: { status: "active" },
  communication: {
    status: "paused",
    dependsOnProductModules: ["community"],
  },
  mobility: {
    status: "paused",
    dependsOnCapabilities: ["map"],
  },
  coupons: {
    status: "paused",
    dependsOnProductModules: ["business"],
  },
  gamification: { status: "paused" },
  communityAlerts: {
    status: "paused",
    dependsOnProductModules: ["community"],
  },
  communityIssues: {
    status: "paused",
    dependsOnProductModules: ["community"],
  },
  communityLostFound: {
    status: "paused",
    dependsOnProductModules: ["community"],
  },
  communityCommunication: {
    status: "paused",
    dependsOnProductModules: ["community"],
  },
  familySafety: { status: "paused" },
  billing: { status: "paused" },
  publicAnalytics: { status: "paused" },
};
