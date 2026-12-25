export type AuditCriticality = "low" | "medium" | "high" | "critical";

export interface DomainRegistryEntry {
  id:
    | "core-routing-location-public-identity"
    | "profile"
    | "admin"
    | "business"
    | "gastronomy"
    | "professionals-services"
    | "communication-territorial"
    | "community-experience"
    | "community-feed"
    | "community-alerts"
    | "community-issues"
    | "community-groups"
    | "community-events"
    | "community-recommendations"
    | "community-lost-found"
    | "map"
    | "classifieds"
    | "mobility"
    | "messaging"
    | "notifications";
  label: string;
  sourceRoots: string[];
  docsPaths: string[];
  ssotPaths: string[];
  routePrefixes: string[];
  adminRoutePrefixes: string[];
  criticality: AuditCriticality;
  canonicalServiceBasenames: string[];
  canonicalTypeBasenames: string[];
  adminSummary: string;
  docsSummary: string;
  ssotSummary: string;
}

export const DOMAIN_REGISTRY: DomainRegistryEntry[] = [
  {
    id: "core-routing-location-public-identity",
    label: "core/routing/location/public-identity",
    sourceRoots: [
      "src/core/routing",
      "src/core/location",
      "src/core/public-identity",
      "src/core/city",
      "src/core/territorial",
      "src/core/governance",
      "src/core/landing",
    ],
    docsPaths: [
      "docs/ARCHITECTURE.md",
      "docs/GEOGRAPHIC_FOUNDATION.md",
      "docs/TERRITORIAL_FOUNDATION.md",
      "src/core/routing/README.md",
      "src/core/location/README.md",
      "src/core/location/docs/LOCATION_ARCHITECTURE.md",
      "src/core/location/docs/LOCATION_COORDINATES_SYSTEM.md",
      "src/core/public-identity/README.md",
    ],
    ssotPaths: [
      "src/core/routing/services/RoutingService.ts",
      "src/core/location/services/LocationService.ts",
      "src/core/location/LocationService.ts",
      "src/core/public-identity/services/PublicIdentityService.ts",
    ],
    routePrefixes: [
      "/brasil",
      "/br",
      "/:state",
      "/:state/:city",
      "/:state/:city/:groupSlugOrDistrict",
    ],
    adminRoutePrefixes: [
      "/admin/locations",
      "/admin/city-metadata",
      "/admin/territorial-groups",
      "/admin/territory-content",
      "/admin/territory-management",
    ],
    criticality: "critical",
    canonicalServiceBasenames: [
      "RoutingService.ts",
      "LocationService.ts",
      "PublicIdentityService.ts",
      "TerritorialManagementService.ts",
    ],
    canonicalTypeBasenames: ["types.ts", "index.ts"],
    adminSummary:
      "Parcial. Ha superfícies de locations e territorio no admin, mas a governanca de identidade publica e de roteamento ainda esta espalhada entre owners de core.",
    docsSummary:
      "Parcial. Location e public-identity possuem docs proprias, mas routing, landing e fundamentos geograficos ainda se sobrepoem e parte das referencias aponta para caminhos antigos.",
    ssotSummary:
      "SSOT concentrado nos owners de core/location, core/routing, core/public-identity e core/landing. A composicao de rota permanece na camada app, sem facade duplicada de landing.",
  },
  {
    id: "profile",
    label: "profile",
    sourceRoots: [
      "src/core/profiles",
      "src/modules/profile",
      "src/core/residence",
      "src/core/family",
    ],
    docsPaths: [
      "docs/audits/PROFILE_IDENTITY_GOVERNANCE.md",
      "src/core/profiles/docs/CONTRACT_AUDIT_USERID_PROFILEID.md",
      "src/core/profiles/README.md",
      "src/modules/profile/components/README.md",
    ],
    ssotPaths: [
      "src/core/profiles/services/ProfileService.ts",
      "src/core/profiles/services/multi-profile/profileService.ts",
      "src/core/family/services/FamilyService.ts",
    ],
    routePrefixes: [
      "/conta",
      "/conta/editar/:profileId",
      "/conta/perfil/configuracoes",
      "/u/:username",
    ],
    adminRoutePrefixes: [
      "/admin/usuarios",
      "/admin/roles",
      "/admin/verificacoes",
      "/admin/assinaturas",
      "/admin/identidade",
    ],
    criticality: "critical",
    canonicalServiceBasenames: [
      "ProfileService.ts",
      "profileService.ts",
      "profileMembersService.ts",
      "FamilyService.ts",
    ],
    canonicalTypeBasenames: ["profile.ts", "profile-edit.ts", "types.ts"],
    adminSummary:
      "Boa. O dominio possui coverage administrativa formal em `/admin/identidade`, alem de usuarios, roles, verificacoes e assinaturas. Family ja entra por FamilyService e possui schema local formalizado; o backlog residual esta no rollout da migration, historico de permissoes e politica de override reputacional.",
    docsSummary:
      "Boa. Alem da auditoria userId-profileId, o dominio possui documento vivo de governanca de identidade cobrindo publico/privado, username, reputacao, plano, preferencias, residence, family e permissoes.",
    ssotSummary:
      "ProfileService segue como SSOT tecnico da identidade raiz. FamilyService passou a ser o contrato canonico da entidade derivada `family`, consumido pelo agregado admin sem acesso direto as tabelas e alinhado a migration local do dominio.",
  },
  {
    id: "admin",
    label: "admin",
    sourceRoots: [
      "src/core/admin",
      "src/modules/admin",
      "src/core/verification",
    ],
    docsPaths: [
      "src/modules/admin/README.md",
      "src/modules/admin/docs/ADMIN_LOCATIONS_INTERFACE.md",
      "src/modules/admin/docs/SISTEMA_ESCALAVEL_ADMIN.md",
    ],
    ssotPaths: [
      "src/core/admin/services/AdminCrudService.ts",
      "src/core/admin/services/AdminRolesService.ts",
      "src/core/admin/services/AdminUserService.ts",
    ],
    routePrefixes: ["/admin"],
    adminRoutePrefixes: ["/admin"],
    criticality: "critical",
    canonicalServiceBasenames: [
      "AdminCrudService.ts",
      "AdminRolesService.ts",
      "AdminUserService.ts",
      "AdminBusinessService.ts",
      "AdminMobilityService.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Ampla. O admin cobre varios dominios e ja opera sobre contratos centrais, mas ainda precisa fechar ownership formal das superficies, coverage faltante e padronizacao de shell/tabela.",
    docsSummary:
      "Parcial. Existem docs para locations e escalabilidade, mas falta mapa mestre da cobertura administrativa por dominio e do ownership de cada pagina/servico.",
    ssotSummary:
      "Core/admin e o agregador canonico atual. O problema remanescente deixou de ser import invertido e passou a ser consolidacao de ownership, cobertura e padrao visual das superficies administrativas.",
  },
  {
    id: "business",
    label: "business",
    sourceRoots: ["src/core/business", "src/modules/business"],
    docsPaths: [
      "src/core/business/README.md",
      "src/modules/business/README.md",
    ],
    ssotPaths: [
      "src/core/business/services/BusinessService.ts",
      "src/core/business/services/BusinessUrlService.ts",
      "src/core/business/services/NetworkService.ts",
    ],
    routePrefixes: [
      "/p/:slug",
      "/:state/:city/empresas",
      "/:state/:city/:territory/empresas",
      "/:state/:city/:territory/empresas/:slug",
      "/central/empresas",
      "/central/empresas/:businessId",
      "/central/empresas/:businessId/editar",
    ],
    adminRoutePrefixes: ["/admin/businesss"],
    criticality: "critical",
    canonicalServiceBasenames: [
      "BusinessService.ts",
      "BusinessUrlService.ts",
      "NetworkService.ts",
    ],
    canonicalTypeBasenames: ["Business.ts"],
    adminSummary:
      "Boa cobertura administrativa para catalogo e reivindicacoes, mas ainda sem matriz formal do que e governado por admin vs dashboard do proprio negocio.",
    docsSummary:
      "Boa para URLs publicas: o contrato canonico esta documentado em docs/ROTAS_PUBLICAS_CANONICAS.md e os documentos de identidade apontam para esse SSOT.",
    ssotSummary:
      "BusinessService e o SSOT de dados. BusinessUrlService e o SSOT das URLs publicas de empresa, incluindo detalhe por comunidade, fallback tecnico e mini-site premium.",
  },
  {
    id: "gastronomy",
    label: "gastronomy",
    sourceRoots: [
      "src/core/verticals/gastronomy",
      "src/modules/business/gastronomy",
    ],
    docsPaths: ["src/modules/business/gastronomy/README.md"],
    ssotPaths: [
      "src/core/verticals/gastronomy/services/GastronomyUrlService.ts",
      "src/modules/business/gastronomy/services/GastronomyService.ts",
      "src/core/business/services/gastronomy-runtime.queries.ts",
      "src/core/business/services/GastronomyProfileService.ts",
      "src/core/business/services/MenuService.ts",
    ],
    routePrefixes: [
      "/:state/:city/gastronomia",
      "/:state/:city/:territory/gastronomia",
      "/:state/:city/:territory/gastronomia/:slug",
    ],
    adminRoutePrefixes: ["/admin/gastronomia"],
    criticality: "high",
    canonicalServiceBasenames: [
      "GastronomyService.ts",
      "GastronomyProfileService.ts",
      "MenuService.ts",
      "GastronomyUrlService.ts",
    ],
    canonicalTypeBasenames: ["gastronomy.ts", "menu.ts"],
    adminSummary:
      "Parcial. Ha pagina administrativa para gastronomia, mas nao ha cobertura explicita para menu, catalogo, promocao de itens e integridade operacional do cardapio.",
    docsSummary:
      "Boa no modulo, mas restrita ao runtime publico e delivery. Faltam contratos administrativos e matriz de ownership entre business_data, gastronomy_profiles e menu_*.",
    ssotSummary:
      "GastronomyProfileService e MenuService concentram persistencia reutilizavel em core/business; gastronomy-runtime.queries concentra leituras do vertical; GastronomyUrlService concentra URLs publicas. O modulo mantem somente aplicacao/UI e nao possui bridge de compatibilidade para os owners removidos.",
  },
  {
    id: "professionals-services",
    label: "professionals/services",
    sourceRoots: [
      "src/core/professional",
      "src/core/service-areas",
      "src/core/services",
      "src/core/vagas",
      "src/modules/professionals/services",
      "src/modules/professionals",
      "src/modules/classifieds/jobs",
    ],
    docsPaths: ["src/core/professional/README.md"],
    ssotPaths: [
      "src/core/professional/services/ProfessionalService.ts",
      "src/core/service-areas/services/ServiceAreasService.ts",
      "src/core/services/services/ServicesService.ts",
      "src/modules/classifieds/jobs/services/VagasService.ts",
      "src/core/admin/services/AdminVagasService.ts",
    ],
    routePrefixes: [
      "/services/:id",
      "/services/:id/editar",
      "/services/cadastrar",
      "/:state/:city/servicos",
      "/:state/:city/:territory/servicos",
      "/:state/:city/:territory/servicos/profissional/:slug",
      "/:state/:city/vagas",
      "/:state/:city/:territory/vagas",
      "/vagas/publicar",
    ],
    adminRoutePrefixes: [
      "/admin/services",
      "/admin/vagas",
      "/admin/verificacoes",
    ],
    criticality: "high",
    canonicalServiceBasenames: [
      "ProfessionalService.ts",
      "ServiceAreasService.ts",
      "ServicesService.ts",
      "VagasService.ts",
      "AdminVagasService.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Parcial. Existem paginas de servicos, vagas e verificacoes, mas nao ha uma matriz unificada para profissional, area de atendimento, reputacao e disponibilidade.",
    docsSummary:
      "Fraca. Professional tem README em core, mas professionals/services ainda carece de documentacao viva sobre ownership, tipos oficiais e fronteiras com business/profile.",
    ssotSummary:
      "ProfessionalService, ServicesService e VagasService formam o eixo SSOT em core para professionals/services/vagas, com composicao oficial em modules/professionals/services e modules/classifieds/jobs.",
  },
  {
    id: "communication-territorial",
    label: "communication-territorial",
    sourceRoots: [
      "src/core/communication-territorial",
      "src/modules/communication-territorial",
    ],
    docsPaths: [
      "docs/COMUNICACAO_TERRITORIAL_ARCHITECTURE.md",
      "src/core/communication-territorial/README.md",
    ],
    ssotPaths: [
      "src/core/communication-territorial/services/CommunicationTerritorialService.ts",
      "src/core/communication-territorial/services/AdminCommunicationTerritorialService.ts",
    ],
    routePrefixes: ["/comunicacao"],
    adminRoutePrefixes: ["/admin/comunicacao"],
    criticality: "high",
    canonicalServiceBasenames: [
      "CommunicationTerritorialService.ts",
      "AdminCommunicationTerritorialService.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "MVP com aprovacao administrativa fechada para canais, ativacao de territorio principal e auditoria de decisoes.",
    docsSummary:
      "Dominio documentado em core e no plano arquitetural de Comunicacao Territorial.",
    ssotSummary:
      "Core/communication-territorial concentra servicos, tipos, URL canonica e acesso ao Supabase. UI publica, admin e central consomem apenas esses contratos.",
  },
  {
    id: "community-experience",
    label: "community-experience",
    sourceRoots: ["src/core/community-experience", "src/core/community/access"],
    docsPaths: [
      "docs/03-architecture/COMMUNITY_FIRST_ARCHITECTURE_SSOT.md",
      "docs/10-archive/plans/COMMUNITY_FIRST_ARCHITECTURE_PLAN.md",
    ],
    ssotPaths: [
      "src/core/community-experience/repositories/CommunityExperienceRepository.ts",
      "src/core/community-experience/repositories/CommunityMembershipRepository.ts",
      "src/core/community-experience/repositories/CommunityEntityLinkRepository.ts",
      "src/core/community-experience/services/CommunityExperienceService.ts",
      "src/core/community-experience/services/CommunityMembershipService.ts",
      "src/core/community-experience/services/CommunityEntityLinkService.ts",
      "src/core/community-experience/types.ts",
      "src/core/community-experience/access/CommunityAccessPolicy.ts",
    ],
    routePrefixes: [
      "/:state/:city/comunidade",
      "/:state/:city/:territory/comunidade",
      "/:state/:city/:territory/comunidade/*",
    ],
    adminRoutePrefixes: [
      "/admin/territory-communities",
      "/admin/territory-content",
    ],
    criticality: "critical",
    canonicalServiceBasenames: [
      "CommunityExperienceRepository.ts",
      "CommunityMembershipRepository.ts",
      "CommunityEntityLinkRepository.ts",
      "CommunityExperienceService.ts",
      "CommunityMembershipService.ts",
      "CommunityEntityLinkService.ts",
      "CommunityAccessPolicy.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Parcial. A Comunidade Local ja possui tabela e alias publico, mas a administracao ainda divide responsabilidades com territorio e conteudo.",
    docsSummary:
      "Boa para decisao arquitetural. `COMMUNITY_FIRST_ARCHITECTURE_SSOT.md` define Comunidade Local como core domain e aponta para o plano incremental.",
    ssotSummary:
      "CommunityExperienceRepository e o owner unico de leitura direta de `territory_communities` no app. CommunityMembershipRepository e o owner unico de `community_memberships`. CommunityEntityLinkRepository e o owner unico de `community_entity_links`. CommunityExperienceService, CommunityMembershipService e CommunityEntityLinkService sao as fachadas canonicas consumidas por routing e modulos. URLs publicas sao derivadas exclusivamente do Territory canonico; nao existe namespace por alias. Feed e demais experiencias comunitarias nao devem redefinir a identidade territorial.",
  },
  {
    id: "community-feed",
    label: "community-feed",
    sourceRoots: [
      "src/core/posts",
      "src/core/comments",
      "src/core/social",
      "src/core/favorites",
      "src/core/feed",
      "src/core/community-feed",
      "src/modules/community-feed",
    ],
    docsPaths: [
      "src/modules/community-feed/README.md",
      "docs/03-architecture/COMMUNITY_FIRST_ARCHITECTURE_SSOT.md",
      "docs/posts",
    ],
    ssotPaths: [
      "src/core/posts/services/PostService.ts",
      "src/core/comments/services/CommentService.ts",
    ],
    routePrefixes: [
      "/:state/:city/comunidade",
      "/:state/:city/:territory/comunidade",
      "/:state/:city/:territory/comunidade/feed",
      "/:state/:city/:territory/comunidade/grupos",
      "/:state/:city/:territory/comunidade/grupos/:id",
      "/novo-post",
    ],
    adminRoutePrefixes: [
      "/admin/moderacao",
      "/admin/moderacao-completa",
      "/admin/zeladoria",
    ],
    criticality: "critical",
    canonicalServiceBasenames: [
      "CommunityService.ts",
      "PostService.ts",
      "CommentService.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Parcial. Moderacao existe, mas a gestao administrativa do ciclo de posts, grupos, recomendacoes, eventos e achados/perdidos nao esta consolidada numa cobertura unica.",
    docsSummary:
      "Parcial. Ha README do modulo, docs/posts e o contrato Community First; posts eh o SSOT de feed, enquanto Q&A pertence a community_questions/question_answers.",
    ssotSummary:
      "Feed transversal usa core/posts, core/comments, core/social e core/feed. A identidade da Comunidade Local pertence a community-experience; feed nao deve recriar community profile, alias ou territorio.",
  },
  {
    id: "community-alerts",
    label: "community-alerts",
    sourceRoots: ["src/core/alerts", "src/core/community/alerts"],
    docsPaths: [],
    ssotPaths: [
      "src/core/alerts/services/AlertService.ts",
      "src/core/community/alerts/services/CommunityAlertService.ts",
    ],
    routePrefixes: [
      "/:state/:city/comunidade/feed?tab=alertas",
      "/:state/:city/:territory/comunidade/feed?tab=alertas",
    ],
    adminRoutePrefixes: ["/admin/community-alerts"],
    criticality: "high",
    canonicalServiceBasenames: ["AlertService.ts", "CommunityAlertService.ts"],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Boa cobertura administrativa para alertas e issues. O admin ja consome contratos centrais; a lacuna atual e documental e de ownership unificado do dominio.",
    docsSummary:
      "Parcial. O owner e unico em core/community/alerts; falta consolidar alertas, issues e civic reports em um contrato documental dedicado.",
    ssotSummary:
      "Alertas comunitarios pertencem a core/community/alerts, sem facade em modules. O contrato territorial deve ser location_id; nomes de cidade/bairro sao apresentacao.",
  },
  {
    id: "community-issues",
    label: "community-issues",
    sourceRoots: ["src/core/community-issues", "src/modules/community-issues"],
    docsPaths: ["src/modules/community-issues/README.md"],
    ssotPaths: ["src/core/community-issues/services/CommunityIssueService.ts"],
    routePrefixes: [
      "/:state/:city/comunidade/problemas",
      "/:state/:city/:territory/comunidade/problemas",
    ],
    adminRoutePrefixes: ["/admin/community-issues"],
    criticality: "high",
    canonicalServiceBasenames: ["CommunityIssueService.ts"],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Boa cobertura administrativa para issues. O modulo transversal agora e separado de alertas e feed.",
    docsSummary: "Inicial. README local documenta boundary e dependencia em location_id.",
    ssotSummary:
      "Issues comunitarias usam core/community-issues como owner explicito e nao devem importar outros modulos.",
  },
  {
    id: "community-groups",
    label: "community-groups",
    sourceRoots: [
      "src/core/social",
      "src/core/community-groups",
      "src/modules/community-groups",
    ],
    docsPaths: ["src/modules/community-groups/README.md"],
    ssotPaths: ["src/core/social/services/GroupService.ts"],
    routePrefixes: [
      "/:state/:city/comunidade/grupos",
      "/:state/:city/comunidade/grupos/:id",
      "/:state/:city/:territory/comunidade/grupos",
      "/:state/:city/:territory/comunidade/grupos/:id",
    ],
    adminRoutePrefixes: [],
    criticality: "medium",
    canonicalServiceBasenames: ["GroupService.ts"],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Pendente. Ainda nao ha superficie administrativa dedicada a grupos comunitarios.",
    docsSummary: "Inicial. Boundary separado do antigo agregador community.",
    ssotSummary:
      "Grupos devem depender de core/social e location_id quando territoriais.",
  },
  {
    id: "community-events",
    label: "community-events",
    sourceRoots: [
      "src/modules/community-events",
      "src/core/verticals/events",
    ],
    docsPaths: ["src/modules/community-events/README.md"],
    ssotPaths: [
      "src/core/verticals/events/services/EventReadService.ts",
      "src/core/verticals/events/services/EventMutationService.ts",
      "src/core/verticals/events/services/EventRuntimeService.ts",
    ],
    routePrefixes: [
      "/:state/:city/eventos",
      "/:state/:city/:territory/eventos",
      "/:state/:city/:territory/eventos/:id",
    ],
    adminRoutePrefixes: ["/admin/eventos"],
    criticality: "medium",
    canonicalServiceBasenames: [
      "EventReadService.ts",
      "EventMutationService.ts",
      "EventRuntimeService.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Parcial. Admin eventos consome core/admin e core/verticals/events.",
    docsSummary:
      "Boundary transversal criado; runtime canonico vive no vertical de eventos.",
    ssotSummary:
      "Eventos comunitarios devem consumir core/verticals/events e location_id, sem depender do agregador community.",
  },
  {
    id: "community-recommendations",
    label: "community-recommendations",
    sourceRoots: [
      "src/core/community-recommendations",
      "src/modules/community-recommendations",
      "src/core/community",
    ],
    docsPaths: ["src/modules/community-recommendations/README.md", "docs/qa"],
    ssotPaths: ["src/core/community/services/CommunityQAService.ts"],
    routePrefixes: [
      "/recomendacoes",
      "/recomendacoes/nova",
      "/recomendacoes/:id",
    ],
    adminRoutePrefixes: ["/admin/moderacao"],
    criticality: "medium",
    canonicalServiceBasenames: ["CommunityQAService.ts"],
    canonicalTypeBasenames: ["qa-types.ts"],
    adminSummary: "Parcial. Moderacao cobre parte do ciclo.",
    docsSummary:
      "Parcial. QA ja possui documentos, mas precisa remover prefixo conceitual community.",
    ssotSummary: "Recomendacoes dependem do contrato QA em core e location_id.",
  },
  {
    id: "community-lost-found",
    label: "community-lost-found",
    sourceRoots: [
      "src/core/community-lost-found",
      "src/modules/community-lost-found",
      "src/core/community/services",
    ],
    docsPaths: ["src/modules/community-lost-found/README.md"],
    ssotPaths: ["src/core/community/services/LostFoundRuntimeService.ts"],
    routePrefixes: [
      "/achados-perdidos",
      "/achados-perdidos/novo",
      "/achados-perdidos/:id",
    ],
    adminRoutePrefixes: [],
    criticality: "medium",
    canonicalServiceBasenames: ["LostFoundRuntimeService.ts"],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary: "Pendente. Sem superficie administrativa dedicada.",
    docsSummary: "Inicial. Boundary separado do antigo agregador community.",
    ssotSummary: "Achados e perdidos deve depender de core e location_id.",
  },
  {
    id: "map",
    label: "map",
    sourceRoots: [
      "src/core/maps",
      "src/core/geocoding",
      "src/core/geospatial",
      "src/integrations/maps",
      "src/core/nearby",
    ],
    docsPaths: [
      "src/core/maps/README.md",
      "src/core/geospatial/README.md",
      "src/core/geocoding/README.md",
      "docs/audits/MAP_GOVERNANCE.md",
    ],
    ssotPaths: [
      "src/core/maps/services/MapEntityProjectionService.ts",
      "src/core/geospatial/services/GeospatialService.ts",
      "src/core/geocoding/services/GeocodingService.ts",
    ],
    routePrefixes: [
      "/mapa",
      "/perto-de-mim",
      "/:state/:city/mapa",
      "/:state/:city/:territory/mapa",
      "/:state/:city/perto-de-mim",
      "/:state/:city/:territory/perto-de-mim",
    ],
    adminRoutePrefixes: [
      "/admin/mapa",
      "/admin/locations",
      "/admin/pontos-turisticos",
    ],
    criticality: "high",
    canonicalServiceBasenames: [
      "GeocodingService.ts",
      "GeospatialService.ts",
      "BoundaryService.ts",
      "NeighborhoodBoundaryService.ts",
    ],
    canonicalTypeBasenames: ["core.ts", "types.ts"],
    adminSummary:
      "Parcial. O dominio agora possui coverage operacional dedicada em `/admin/mapa`, alem de locations e pontos turisticos. Ainda faltam write-side de boundaries, reconciliacao geografica e convergencia final de Nearby.",
    docsSummary:
      "Boa. Maps ja tinha documentacao tecnica forte e agora ganhou documento vivo de governanca administrativa; o passivo principal restante esta em alinhar docs historicas com a implementacao real dos providers.",
    ssotSummary:
      "Maps agora tem SSOT explicito para runtime layers e coverage administrativa do produto, mas ainda convive com `NearbyPage` fora do ownership de `core/maps` e com composicao de alertas puxada direto do modulo.",
  },
  {
    id: "classifieds",
    label: "classifieds",
    sourceRoots: ["src/core/classifieds", "src/modules/classifieds"],
    docsPaths: ["src/modules/classifieds/data/README.md"],
    ssotPaths: [
      "src/modules/classifieds/services/ClassifiedService.ts",
      "src/core/classifieds/services/ClassifiedUrlService.ts",
    ],
    routePrefixes: [
      "/:state/:city/classificados",
      "/:state/:city/:territory/classificados",
      "/:state/:city/:territory/classificados/:category/:subcategory",
      "/classificados/:id",
      "/classificados/novo",
      "/c/:publicId",
    ],
    adminRoutePrefixes: [
      "/admin/classificados",
      "/admin/classificados/denuncias",
    ],
    criticality: "high",
    canonicalServiceBasenames: [
      "ClassifiedService.ts",
      "ClassifiedUrlService.ts",
    ],
    canonicalTypeBasenames: ["types.ts"],
    adminSummary:
      "Boa cobertura para catalogo e denuncias, mas ainda sem matriz de gestao de categorias, subcategorias, vendedor e historico de URL em um so lugar.",
    docsSummary:
      "Fraca. A documentacao ativa do dominio ainda precisa de contrato vivo para categorias, publicacao, denuncia, vendedor e historico de URL.",
    ssotSummary:
      "ClassifiedService e ClassifiedUrlService formam o nucleo atual. O dominio ainda precisa consolidar paginas, hooks e rotas em torno da URL canonica.",
  },
  {
    id: "mobility",
    label: "mobility",
    sourceRoots: [
      "src/core/mobility",
      "src/modules/mobility",
      "src/core/tracking",
      "src/core/safety",
    ],
    docsPaths: [
      "docs/architecture/SSOT_REGISTRY.md",
      "docs/08-roadmap/EXECUCAO_MAIN_ONLY.md",
      "src/core/safety/README.md",
      "src/core/tracking/README.md",
    ],
    ssotPaths: [
      "src/core/mobility/services/MobilityService.ts",
      "src/core/mobility/services/MobilityRuntimeService.ts",
      "src/core/mobility/services/RideService.ts",
      "src/core/mobility/services/DriverService.ts",
      "src/core/mobility/services/DriverAvailabilityService.ts",
      "src/core/mobility/services/ChatService.ts",
      "src/core/mobility/services/MobilityOfferService.ts",
      "src/core/mobility/services/MobilityDispatchConfigService.ts",
      "src/core/mobility/services/MobilityAdminQueryService.ts",
      "src/core/mobility/types/dispatch.types.ts",
    ],
    routePrefixes: [
      "/mobilidade",
      "/mobilidade/passageiro",
      "/mobilidade/motorista",
      "/mobilidade/motorista/perfil",
      "/mobilidade/buscando/:rideId",
      "/track/:token",
    ],
    adminRoutePrefixes: [
      "/admin/motoristas",
      "/admin/reports-passageiros",
      "/admin/analytics-mobilidade",
      "/admin/realtime-dashboard",
      "/admin/pontos-embarque",
    ],
    criticality: "critical",
    canonicalServiceBasenames: [
      "MobilityService.ts",
      "MobilityRuntimeService.ts",
      "RideService.ts",
      "DriverService.ts",
      "DriverAvailabilityService.ts",
      "ChatService.ts",
      "MobilityOfferService.ts",
      "MobilityDispatchConfigService.ts",
      "MobilityAdminQueryService.ts",
    ],
    canonicalTypeBasenames: ["types.ts", "dispatch.types.ts", "chat.types.ts"],
    adminSummary:
      "Boa cobertura operacional para motoristas, passageiros, analytics e pontos de embarque. A certificacao publica continua dependente de build, E2E, autorizacao e prova same-SHA.",
    docsSummary:
      "O registry SSOT e o plano main-only descrevem os owners ativos. Checkpoints e docs em archive sao evidencia historica e nao devem ser usados como paths executaveis.",
    ssotSummary:
      "O ownership operacional de Mobilidade vive em `src/core/mobility`; `src/modules/mobility` concentra UI/testes de feature. Facades publicas so permanecem quando possuem consumidores reais, e compatibility owners aposentados nao fazem parte do registry.",
  },
  {
    id: "messaging",
    label: "messaging",
    sourceRoots: ["src/core/messaging", "src/modules/messaging"],
    docsPaths: [
      "src/core/messaging/README.md",
      "src/modules/messaging/README.md",
    ],
    ssotPaths: [
      "src/core/messaging/providers/messagingProviderRegistry.ts",
      "src/core/messaging/routes/messagingRoutes.ts",
      "src/core/messaging/services/BusinessDirectMessagingService.ts",
      "src/core/messaging/services/ClassifiedMessagingService.ts",
      "src/core/messaging/services/CommunityDirectMessagingService.ts",
    ],
    routePrefixes: ["/mensagens"],
    adminRoutePrefixes: [],
    criticality: "high",
    canonicalServiceBasenames: [
      "BusinessDirectMessagingService.ts",
      "ClassifiedMessagingService.ts",
      "CommunityDirectMessagingService.ts",
    ],
    canonicalTypeBasenames: ["inboxTypes.ts"],
    adminSummary:
      "Capability horizontal preservada e pausada no MVP. Nao existe superficie administrativa ativa que reative a Inbox; os agregados permanecem sob autorizacao dos seus dominios.",
    docsSummary:
      "Os READMEs de core e UI documentam o owner horizontal, providers preservados e o lifecycle pausado. Rotas versionadas nao significam rotas ativas.",
    ssotSummary:
      "Core/messaging concentra contratos, providers, rotas e services; modules/messaging concentra apresentacao. A capability esta pausada e fica fora do grafo ativo ate nova certificacao.",
  },
  {
    id: "notifications",
    label: "notifications",
    sourceRoots: [
      "src/core/notifications",
      "src/modules/admin",
      "src/modules/profile",
    ],
    docsPaths: ["src/core/notifications/README.md"],
    ssotPaths: ["src/core/notifications/services/NotificationService.ts"],
    routePrefixes: ["/notificacoes", "/conta/notificacoes"],
    adminRoutePrefixes: ["/admin/notifications"],
    criticality: "high",
    canonicalServiceBasenames: [
      "NotificationService.ts",
      "notification.service.ts",
    ],
    canonicalTypeBasenames: ["notification.types.ts"],
    adminSummary:
      "Parcial. O sistema preserva leitura administrativa em `/admin/notifications`, enquanto a Inbox publica permanece pausada no MVP.",
    docsSummary:
      "Core/notifications documenta separadamente o lifecycle pausado da UI e a autoridade server-side/outbox preservada.",
    ssotSummary:
      "Core/notifications e o SSOT real. A Inbox publica esta pausada; materializacao, preferencias e outbox permanecem server-owned e nao pertencem a Messaging.",
  },
];

export const CRITICAL_SHARED_COMPONENTS = [
  "src/app/components/AppLayoutSidebar.tsx",
  "src/app/components/navigation/AppPageHeader.tsx",
  "src/core/navigation/BottomNav.tsx",
  "src/shared/components/errors/ErrorBoundary.tsx",
  "src/shared/components/hero/CanonicalHero.tsx",
  "src/shared/components/loading/PageLoader.tsx",
  "src/shared/components/ui/card.tsx",
  "src/shared/components/ui/table.tsx",
  "src/shared/components/ui/dialog.tsx",
  "src/shared/components/ui/drawer.tsx",
  "src/shared/components/ui/sheet.tsx",
];

export const DOC_OBSERVATIONS = [
  "docs/README.md e a unica entrada documental canonica; registries tecnicos nao devem recriar um segundo indice.",
  "docs/03-architecture/CURRENT_RULES.md e o contrato vigente para fronteiras, SSOT e schema.",
  "Documentacao de dominio continua misturada entre docs/, src/*/README.md e src/*/docs/, sem indice unico por dominio.",
  "Documentacao historica deve permanecer explicitamente sob docs/10-archive e nunca ser tratada como contrato executavel atual.",
];

export const GOVERNANCE_ALLOWED_DB_PATH_MARKERS = [
  "/services/",
  "/repositories/",
  "/migrations/",
  "/scripts/",
  "supabase/functions/",
];

export const GOVERNANCE_SERVICE_FACADE_HINTS = [
  "compatibility facade",
  "canonical implementation moved",
  "re-export público",
  "re-export publico",
];
