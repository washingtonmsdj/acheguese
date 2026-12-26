# FASE 1 - Hardening Arquitetural (Gate-First)

Gerado em: 2026-12-26T02:37:17.808Z

## Problemas encontrados
- Dependencias ciclicas detectadas: 8
- Imports relativos profundos (>= 3 niveis): 6
- Arquivos com acesso DB fora de service/repository: 3
- Services com implementacao duplicada: 0
- Services com aliases/reexports publicos: 7
- Services homonimos em contextos distintos: 0
- Components com implementacao duplicada: 8
- Components com aliases/reexports publicos: 2
- Arquivos grandes (>= 900 linhas): 31
- Violacoes de layer (shared/core boundaries): 0

## Modulos mais criticos
- community
- mobility
- profile/professional
- admin
- landing/routing

## Arquivos mais problematicos
- `src/modules/business/gastronomy/pages/GastronomyCheckoutSurface.tsx` (2438 linhas)
- `src/app/pages/nordeste/territoryData.ts` (2232 linhas)
- `src/core/community-feed/components/CommunityOverviewSurface.tsx` (2173 linhas)
- `src/core/mobility/services/__tests__/statusFailClosed.spec.ts` (2048 linhas)
- `src/core/community-feed/components/CreatePostModal.tsx` (1901 linhas)
- `src/modules/business/gastronomy/pages/OrderTrackingSurface.tsx` (1714 linhas)
- `src/core/business/services/MenuService.ts` (1398 linhas)
- `src/core/maps/pages/MapaPageV4.tsx` (1348 linhas)
- `src/core/mobility/delivery/services/OrderDeliverySSOTService.ts` (1292 linhas)
- `src/app/pages/BuscaPage.tsx` (1266 linhas)
- `src/core/business/services/menu.queries.ts` (1194 linhas)
- `src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx` (1177 linhas)

## Riscos arquiteturais
- Ciclo: src/app/config/platformCapabilityRegistry.ts -> src/app/config/productModuleRegistry.ts -> src/app/config/platformCapabilityRegistry.ts
- Ciclo: src/core/routing/utils/publicTerritoryFallbacks.ts -> src/core/routing/hooks/useResolveTerritoryFromUrl.ts -> src/core/routing/utils/publicTerritoryFallbacks.ts
- Ciclo: src/app/pages/nordeste/foodMenus.ts -> src/app/pages/nordeste/dev/demoMenu.ts -> src/app/pages/nordeste/foodMenus.ts
- Ciclo: src/shared/config/platformCapabilityRegistry.ts -> src/shared/config/productModuleRegistry.ts -> src/shared/config/platformCapabilityRegistry.ts
- Ciclo: src/core/profiles/services/ProfileService.ts -> src/core/profiles/services/profile.mutations.ts -> src/core/profiles/services/profile.queries.ts -> src/core/posts/services/PostService.ts -> src/core/posts/services/posts.mutations.ts -> src/core/profiles/services/ProfileService.ts
- Ciclo: src/core/geospatial/data/officialBoundaryRegistry.ts -> src/core/geospatial/data/brBaSalvadorMunicipality.ts -> src/core/geospatial/data/officialBoundaryRegistry.ts
- Ciclo: src/core/search/providers/searchProviders.ts -> src/core/search/services/SearchDocumentMapper.ts -> src/core/search/services/SearchService.ts -> src/core/search/providers/searchProviders.ts
- Ciclo: src/modules/business/gastronomy/types/menu.ts -> src/modules/business/gastronomy/checkout/checkoutRules.ts -> src/modules/business/gastronomy/types/menu.ts

## Melhorias aplicadas
- Gates de arquitetura e SSOT alinhados com estabilizacao gate-first.
- APIs de service reforcadas para eliminar acesso DB direto em UI.
- Ciclos criticos removidos em profile/professional e mobility driver UI.
- Taxonomia ajustada para modulos oficiais ativos.

## Pendencias restantes
- Duplicacoes amplas em community (componentes/hooks em paralelo) exigem fase dedicada.
- Arquivos grandes ainda exigem fatiamento gradual por responsabilidade.
- Consolidacao estrutural de roots compativeis em core/landing, core/classifieds e core/mobility.

## Score de estabilidade arquitetural
- Score Gate-First (ciclos/boundaries/DB/layers): **42/100**
- Score Debt Estrutural (inclui duplicacoes e arquivos gigantes): **50/100**
- Baseline de referencia: 70/100
- Meta desta fase: 85+/100

## Anexos tecnicos
### Duplicacao de services (top)

### Services com aliases/reexports (top)
- `MobilityAdminQueryService.ts`: canonic `src/core/admin/services/MobilityAdminQueryService.ts`, aliases `src/core/mobility/services/MobilityAdminQueryService.ts`
- `OperationalDiagnosticsService.ts`: canonic `src/core/admin/services/OperationalDiagnosticsService.ts`, aliases `src/modules/admin/services/OperationalDiagnosticsService.ts`
- `tryon.service.ts`: canonic `src/core/ai/virtual-tryon/services/tryon.service.ts`, aliases `src/modules/ai/virtual-tryon/services/tryon.service.ts`
- `VagaReportService.ts`: canonic `src/core/classifieds/jobs/services/VagaReportService.ts`, aliases `src/modules/classifieds/jobs/services/VagaReportService.ts`
- `VagasPublishPermissionService.ts`: canonic `src/core/classifieds/jobs/services/VagasPublishPermissionService.ts`, aliases `src/modules/classifieds/jobs/services/VagasPublishPermissionService.ts`
- `VagasService.ts`: canonic `src/core/classifieds/jobs/services/VagasService.ts`, aliases `src/modules/classifieds/jobs/services/VagasService.ts`
- `LocationAdminService.ts`: canonic `src/core/location/services/LocationAdminService.ts`, aliases `src/modules/admin/services/LocationAdminService.ts`

### Services homonimos por contexto (top)

### Duplicacao de components (top)
- `ContactStep.tsx`: src/modules/business/components/edit/ContactStep.tsx, src/modules/classifieds/components/create/ContactStep.tsx, src/modules/classifieds/jobs/pages/steps/ContactStep.tsx
- `NearbyPage.tsx`: src/app/pages/NearbyPage.tsx, src/core/nearby/pages/NearbyPage.tsx
- `StatCard.tsx`: src/core/admin/components/stats/StatCard.tsx, src/core/admin/drivers/components/cards/StatCard.tsx
- `StatusBadge.tsx`: src/core/admin/identity/components/badges/StatusBadge.tsx, src/core/mobility/components/StatusBadge.tsx
- `PostHeader.tsx`: src/core/community-feed/components/PostHeader.tsx, src/core/community-feed/components/UnifiedPostCard/PostHeader.tsx
- `BasicInfoStep.tsx`: src/modules/business/components/create/BasicInfoStep.tsx, src/modules/business/components/edit/BasicInfoStep.tsx
- `ExtrasStep.tsx`: src/modules/business/components/create/ExtrasStep.tsx, src/modules/business/components/edit/ExtrasStep.tsx
- `PreviewStep.tsx`: src/modules/classifieds/components/create/PreviewStep.tsx, src/modules/classifieds/jobs/pages/steps/PreviewStep.tsx

### Components com aliases/reexports (top)
- `EmptyPanel.tsx`: canonic `src/core/profiles/components/hub/EmptyPanel.tsx`, aliases `src/modules/profile/components/hub/EmptyPanel.tsx`
- `SectionFrame.tsx`: canonic `src/core/profiles/components/hub/SectionFrame.tsx`, aliases `src/modules/profile/components/hub/SectionFrame.tsx`

### Imports profundos (top)
- `src/core/community/alerts/components/sectionCountHonesty.onda322.spec.tsx` -> `../../../community-issues/components/IssueFeedSection` (subidas: 3)
- `src/core/maps/components/v3/controls/MapSearchControl.tsx` -> `../../../utils/mapMarkerSearch` (subidas: 3)
- `src/modules/business/gastronomy/niches/pizzaria/components/PizzaAdminPanel.tsx` -> `../../../utils/currency` (subidas: 3)
- `src/modules/business/gastronomy/niches/pizzaria/components/PizzaBuilder.tsx` -> `../../../utils/currency` (subidas: 3)
- `src/modules/business/gastronomy/niches/pizzaria/components/PizzaBuilder.tsx` -> `../../../utils/menuSearch` (subidas: 3)
- `src/modules/business/gastronomy/niches/pizzaria/components/PizzaPredefinedBuilder.tsx` -> `../../../utils/currency` (subidas: 3)

### DB fora de service/repository (top)
- `src/core/ai/platform/client/aiClient.ts`
- `src/core/community/audit/CommunitySocialAuditReader.ts`
- `src/core/infrastructure/edge-functions/edgeFunctionBroker.ts`

