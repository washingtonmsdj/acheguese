/**
 * ServicosLandingPage — Vitrine pública de serviços
 * Estilo editorial: dark theme, acentos teal, motion.
 *
 * ✅ SSOT compliant:
 * - Recebe resolved + activeMemberIds (padrão modular)
 * - useServicos com filtro territorial
 * - useServiceUrls para navegação
 * - SERVICE_CATEGORY_OPTIONS do SSOT
 * - TerritoryIndicator para contexto territorial
 */

import { useState, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { isLaunchSurfaceEnabled } from "@/app/config/launchScope";
import { moduleSeoRobots } from '@/core/routing/seo/territorialSeoPolicy';
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { generateBreadcrumbSchema } from "@/shared/utils/seo/jsonLd";
import { motion } from "framer-motion";
import { MOTION_EXPRESSIVE_DURATION_S } from '@/shared/constants/motion';
import {
  Search, Wrench, Star, MapPin, ChevronRight, ArrowRight,
  Sparkles, BadgeCheck, MessageCircle, Shield,
  Clock, Users, Phone, Filter, Trophy, Zap,
} from "lucide-react";
import { CanonicalHero } from "@/shared/components/hero/CanonicalHero";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { useSessionContext } from "@/core/session";
import { TerritoryIndicator, useModuleTerritoryFilter, useTerritoryLabels } from "@/core/location";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { useTerritorialContextOptional } from "@/core/routing/components/TerritorialLayout";
import { useServicos } from "@/modules/professionals/services/hooks/useServicos";
import { useTopRatedProfessionals } from "@/modules/professionals/services/hooks/useTopRatedProfessionals";
import { buildWhatsAppUrl } from "@/shared/utils/contactLinks";
import { openSafeExternalUrl } from "@/shared/utils/safeRedirect";
import { ServicosHeader } from "@/modules/professionals/services/components";
import {
  SERVICE_CATEGORY_OPTIONS,
  SERVICE_FORM_CATEGORY_OPTIONS,
  getServiceCategoryIcon,
  getServiceCategoryLabel,
} from "@/modules/professionals/services/domain/professionalCategories";
import type { ProfessionalItem } from "@/modules/professionals/services/domain/professionalViewModels";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";

import heroImg from "@/assets/servicos-hero.jpg";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";
import { resolveAvatarSource } from "@/shared/media/avatarSource";

// ── Dados estáticos ──────────────────────────────────────────────────

const HOW_IT_WORKS = [
  { step: "01", icon: Search, title: "Busque o serviço",    description: "Encontre o profissional ideal filtrando por categoria, avaliação ou proximidade." },
  { step: "02", icon: Phone,  title: "Entre em contato",    description: "Use os canais de contato informados pelo profissional no perfil." },
  { step: "03", icon: Star,   title: "Avalie o serviço",    description: "Após concluir, avalie o profissional para ajudar outros moradores." },
];

const BENEFITS = [
  { icon: BadgeCheck, title: "Perfis verificados", description: "Profissionais verificados aparecem identificados no perfil e nos resultados.",                                    color: "text-primary", bgColor: "bg-primary/10" },
  { icon: MapPin,     title: "Cobertura no território",   description: "Veja profissionais com atuação informada para a região selecionada.",                                      color: "text-accent",  bgColor: "bg-accent/10"  },
  { icon: Shield,     title: "Avaliações da comunidade",  description: "Consulte notas e avaliações publicadas quando houver histórico disponível.",                              color: "text-success", bgColor: "bg-success/10" },
  { icon: Zap,        title: "Contato direto",           description: "Quando o profissional informa WhatsApp ou prazo de resposta, esses dados aparecem no perfil.",                  color: "text-warning", bgColor: "bg-warning/10" },
];



// ── Componentes auxiliares ────────────────────────────────────────────

const SERVICE_CATEGORY_STYLE_BY_ID: Record<string, { color: string; bg: string }> = {
  eletricista: { color: "text-yellow-400", bg: "bg-yellow-500/15 border-yellow-500/20" },
  encanador: { color: "text-blue-400", bg: "bg-blue-500/15 border-blue-500/20" },
  pedreiro: { color: "text-orange-400", bg: "bg-orange-500/15 border-orange-500/20" },
  pintor: { color: "text-purple-400", bg: "bg-purple-500/15 border-purple-500/20" },
  diarista: { color: "text-pink-400", bg: "bg-pink-500/15 border-pink-500/20" },
  tecnico_celular: { color: "text-cyan-400", bg: "bg-cyan-500/15 border-cyan-500/20" },
  mecanico: { color: "text-gray-400", bg: "bg-gray-500/15 border-gray-500/20" },
  chaveiro: { color: "text-yellow-500", bg: "bg-yellow-600/15 border-yellow-600/20" },
  jardineiro: { color: "text-green-400", bg: "bg-green-500/15 border-green-500/20" },
  saude: { color: "text-red-400", bg: "bg-red-500/15 border-red-500/20" },
  beleza: { color: "text-rose-400", bg: "bg-rose-500/15 border-rose-500/20" },
  educacao: { color: "text-sky-400", bg: "bg-sky-500/15 border-sky-500/20" },
  tecnologia: { color: "text-indigo-400", bg: "bg-indigo-500/15 border-indigo-500/20" },
  construcao: { color: "text-amber-400", bg: "bg-amber-500/15 border-amber-500/20" },
  consultoria: { color: "text-teal-400", bg: "bg-teal-500/15 border-teal-500/20" },
  design: { color: "text-fuchsia-400", bg: "bg-fuchsia-500/15 border-fuchsia-500/20" },
  fotografia: { color: "text-violet-400", bg: "bg-violet-500/15 border-violet-500/20" },
  juridico: { color: "text-slate-400", bg: "bg-slate-500/15 border-slate-500/20" },
  contabilidade: { color: "text-emerald-400", bg: "bg-emerald-500/15 border-emerald-500/20" },
  outros: { color: "text-muted-foreground", bg: "bg-muted/40 border-border" },
};

const SERVICE_CATEGORY_RAIL = SERVICE_FORM_CATEGORY_OPTIONS.map((category) => ({
  ...category,
  ...(SERVICE_CATEGORY_STYLE_BY_ID[category.id] ?? SERVICE_CATEGORY_STYLE_BY_ID.outros),
}));

function formatServicesMetric(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value);
}

function formatAverageRating(value: number | null): string {
  return value == null ? "Sem nota" : value.toFixed(1).replace(".", ",");
}

function ProfessionalCard({ pro, index, onClick }: { pro: ProfessionalItem; index: number; onClick: () => void }) {
  const CategoryIcon = getServiceCategoryIcon(pro.category);
  const hasRating = pro.rating && pro.rating > 0;
  const hasWhatsApp = !!pro.whatsapp;

  const handleWhatsAppClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasWhatsApp) {
      const url = buildWhatsAppUrl(pro.whatsapp);
      if (url) {
        openSafeExternalUrl(url, { context: "services-whatsapp" });
      }
    }
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: Math.min(index, 10) * 0.05 }}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="group relative flex min-h-[104px] flex-row overflow-hidden rounded-xl border border-border/50 bg-card transition-all duration-300 hover:border-primary/30 hover:shadow-md cursor-pointer sm:min-h-[96px]"
      role="article"
      aria-label={`${pro.name} - ${pro.category}`}
    >
      {/* Foto ou icone canonico a esquerda */}
      <div className="relative h-auto w-[84px] shrink-0 overflow-hidden sm:w-[88px]">
        {resolveAvatarSource(pro.avatar_url) ? (
          <img
            src={resolveAvatarSource(pro.avatar_url) ?? undefined}
            alt={pro.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/10 to-accent/10">
            <CategoryIcon className="h-9 w-9 text-primary" />
          </div>
        )}

        {/* Verificado badge */}
        <div className="absolute top-1 left-1">
          <BadgeCheck className="h-3.5 w-3.5 text-primary fill-primary/20" />
        </div>
      </div>

      {/* Conteúdo à direita */}
      <div className="flex min-w-0 flex-1 flex-col justify-between px-2.5 py-2.5 sm:py-2">
        {/* Nome */}
        <h3 className="line-clamp-2 text-[13px] font-bold leading-tight text-foreground transition-colors group-hover:text-primary sm:line-clamp-1 sm:text-sm">
          {pro.name}
        </h3>

        {/* Categoria */}
        <p className="text-[11px] text-muted-foreground truncate">{pro.category}</p>

        {/* Rating + preço */}
        <div className="flex items-center gap-2">
          {hasRating && (
            <span className="flex items-center gap-0.5 text-[11px] font-semibold">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {pro.rating!.toFixed(1)}
              {pro.reviews_count && (
                <span className="text-muted-foreground">({pro.reviews_count})</span>
              )}
            </span>
          )}
          {pro.price_range && (
            <span className="text-[11px] font-semibold text-primary">{pro.price_range}</span>
          )}
        </div>

        {/* Localização + WhatsApp */}
        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
          {pro.neighborhood && (
            <span className="flex items-center gap-0.5 truncate">
              <MapPin className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">{pro.neighborhood}</span>
            </span>
          )}

          {hasWhatsApp && (
            <button
              onClick={handleWhatsAppClick}
              className="flex items-center gap-0.5 shrink-0 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
            >
              <MessageCircle className="h-2.5 w-2.5" />
              WhatsApp
            </button>
          )}
        </div>
      </div>

      {/* Hover Glow */}
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/5 to-transparent" />
      </div>
    </motion.article>
  );
}

function TopRatedCard({ pro, rank, onClick }: { pro: ProfessionalItem; rank: number; onClick: () => void }) {
  const CategoryIcon = getServiceCategoryIcon(pro.category);
  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.95 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }}
      transition={{ delay: rank * 0.1 }}
      onClick={onClick}
      className="flex-shrink-0 w-44 bg-card border border-border rounded-2xl p-3 hover:shadow-xl hover:border-warning/30 transition-all text-left group"
    >
      <div className="relative">
        {resolveAvatarSource(pro.avatar_url) ? (
          <img src={resolveAvatarSource(pro.avatar_url) ?? undefined} alt={pro.name} className="h-24 w-full rounded-xl object-cover mb-2 group-hover:scale-[1.02] transition-transform" loading="lazy" />
        ) : (
          <div className="h-24 w-full rounded-xl bg-gradient-to-br from-warning/10 to-primary/10 flex items-center justify-center mb-2">
            <CategoryIcon className="h-8 w-8 text-primary" />
          </div>
        )}
        <span className="absolute -top-1 -left-1 rounded-full bg-warning px-2 py-0.5 text-[10px] font-bold text-warning-foreground">
          #{rank + 1}
        </span>
      </div>
      <p className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">{pro.name}</p>
      <p className="text-[10px] text-muted-foreground truncate">{pro.service}</p>
      <div className="flex items-center gap-1 mt-1">
        <Star className="h-3 w-3 text-warning fill-warning" />
        <span className="text-xs font-semibold text-foreground">{pro.rating?.toFixed(1) || "0.0"}</span>
        <span className="text-[10px] text-muted-foreground">({pro.reviews_count})</span>
      </div>
    </motion.button>
  );
}

function ServiceCategoryRail({
  selectedCategory,
  onSelectCategory,
}: {
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
}) {
  return (
    <section className="w-full border-b border-border bg-card/50 py-3 sm:py-4">
      <div className="w-full overflow-x-auto scrollbar-hide">
        <div className="flex min-w-max justify-start gap-2 px-4 pb-1 sm:mx-auto sm:justify-center sm:gap-3">
          {SERVICE_CATEGORY_RAIL.map((cat, i) => {
            const Icon = cat.icon;
            const isActive = selectedCategory === cat.id;
            return (
              <motion.button
                key={cat.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.03 * i }}
                whileHover={{ scale: 1.08, y: -4 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => onSelectCategory(isActive ? "todos" : cat.id)}
                className={`group flex min-w-[64px] shrink-0 flex-col items-center gap-1.5 rounded-xl border bg-card/80 px-2.5 py-2 backdrop-blur-sm transition-colors duration-200 sm:min-w-[72px] sm:p-2.5 ${cat.bg} ${isActive ? "ring-2 ring-primary/40" : ""}`}
              >
                <motion.div whileHover={{ rotate: [0, -10, 10, 0] }} transition={{ duration: MOTION_EXPRESSIVE_DURATION_S.standard }}>
                  <Icon className={`h-6 w-6 ${cat.color}`} />
                </motion.div>
                <span className="text-center text-[10px] font-semibold leading-tight text-foreground">
                  {cat.name}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

interface ServicosLandingPageProps {
  resolved?: ResolvedTerritory;
  activeMemberIds?: string[];
}

// ── Página principal ──────────────────────────────────────────────────

export default function ServicosLandingPage({
  resolved,
  activeMemberIds,
}: ServicosLandingPageProps) {
  const territorialContext = useTerritorialContextOptional();
  const routeResolved = territorialContext?.resolved ?? resolved ?? null;
  const routeActiveMemberIds = territorialContext?.activeMemberIds ?? activeMemberIds;
  const navigate = useNavigate();
  const { user } = useSessionContext();
  const territoryLabels = useTerritoryLabels(routeResolved);
  const moduleTerritory = useModuleTerritoryFilter({
    routeResolved,
    activeMemberIds: routeActiveMemberIds,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");
  const resultsSectionRef = useRef<HTMLElement>(null);

  // ✅ SSOT: Nome do território com preposição
  const territoryName = useMemo(() => {
    return territoryLabels.inTerritory || `em ${moduleTerritory.displayLabel}`;
  }, [moduleTerritory.displayLabel, territoryLabels]);

  const { topRated } = useTopRatedProfessionals({
    routeResolved,
    activeMemberIds: routeActiveMemberIds,
    territoryFilter: moduleTerritory.territoryFilter,
    limit: 6,
  });
  // ✅ SSOT global para todas as URLs — inclui services, business, classifieds, community
  const appUrls = useAppUrls(routeResolved);


  // ✅ SSOT: useServicos com filtro territorial — respeita resolved + activeMemberIds
  const { professionals, initialLoading } = useServicos({
    sortBy: "rating",
    filter: selectedCategory,
    search: searchQuery,
    routeResolved,
    activeMemberIds: routeActiveMemberIds,
    territoryFilter: moduleTerritory.territoryFilter,
  });

  const serviceStats = useMemo(() => {
    const ratings = professionals
      .map((professional) => professional.rating)
      .filter((rating) => Number.isFinite(rating) && rating > 0);
    const averageRating =
      ratings.length > 0 ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : null;
    const verifiedCount = professionals.filter((professional) => professional.is_verified).length;
    const responseTime = professionals.find((professional) => professional.response_time.trim())?.response_time.trim();

    return [
      {
        icon: Users,
        value: initialLoading ? "..." : formatServicesMetric(professionals.length),
        label: professionals.length === 1 ? "profissional" : "profissionais",
        color: "text-primary",
      },
      {
        icon: Star,
        value: initialLoading ? "..." : formatAverageRating(averageRating),
        label: "avaliação média",
        color: "text-warning",
      },
      {
        icon: Shield,
        value: initialLoading ? "..." : formatServicesMetric(verifiedCount),
        label: verifiedCount === 1 ? "verificado" : "verificados",
        color: "text-success",
      },
      {
        icon: Clock,
        value: initialLoading ? "..." : responseTime || "Sob consulta",
        label: "tempo de resposta",
        color: "text-accent",
      },
    ];
  }, [initialLoading, professionals]);

  const handleHeroSearch = useCallback(() => {
    resultsSectionRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  }, []);

  const handleProfessionalClick = useCallback(
    (pro: ProfessionalItem) => {
      const detailUrl = appUrls.services.detail({
        id: pro.id,
        profile_id: pro.profile_id,
        slug: pro.slug,
        geographic_path: pro.geographic_path,
        state: pro.state,
        city: pro.city,
      });
      if (!detailUrl) return;
      navigate(detailUrl);
    },
    [navigate, appUrls],
  );

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-screen w-full flex-col bg-background text-foreground focus:outline-none"
      data-module-presentation="standalone"
    >
      {!resolved && (
        <Helmet>
          <title>Serviços locais | Achegue-se</title>
          <meta name="robots" content={moduleSeoRobots('services')} />
          <meta
            name="description"
            content="Encontre profissionais e serviços locais no Achegue-se. Busque prestadores avaliados pela comunidade, acompanhe orçamentos e navegue por território."
          />
          {/* Onda SEO 14: JSON-LD Service do catálogo — só com o módulo
              ativo no registry (mesmo gate do JobPosting/TouristAttraction).
              serviceType vem das categorias reais do SSOT, sem nota/preço
              inventados. */}
          {isLaunchSurfaceEnabled("services") && (
            <script type="application/ld+json">
              {JSON.stringify({
                "@context": "https://schema.org",
                "@type": "Service",
                name: "Serviços locais | Achegue-se",
                serviceType: SERVICE_CATEGORY_OPTIONS.filter(
                  (category) => category.id !== "todos",
                ).map((category) => category.name),
                provider: { "@type": "Organization", name: "Achegue-se" },
                areaServed: moduleTerritory.displayLabel,
              }).replace(/</g, "\\u003c")}
            </script>
          )}
          {/* Onda SEO 18: BreadcrumbList da vitrine standalone — a
              pagina ja emitia o JSON-LD Service atras do gate e nao
              tinha a trilha estruturada (padrao das listas das ondas
              16/17). So sai com robots indexavel. */}
          {moduleSeoRobots('services').startsWith('index') ? (
            <script type="application/ld+json">
              {JSON.stringify(
                generateBreadcrumbSchema([
                  { name: 'Início', url: buildPublicAbsoluteUrl('/') },
                  {
                    name: 'Serviços',
                    url: buildPublicAbsoluteUrl(appUrls.services.list),
                  },
                ]),
              ).replace(/</g, "\\u003c")}
            </script>
          ) : null}
        </Helmet>
      )}

      {/* ── HEADER COM BUSCA ──────────────────────────────────────── */}
      <ServicosHeader
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      {/* ── CATEGORIAS (ESTILO GASTRONOMIA - TOPO) ───────────────── */}
      <ServiceCategoryRail
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
      />

      {/* ── BANNER PROMOCIONAL ────────────────────────────────────── */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
        className="w-full bg-gradient-to-r from-primary/20 via-accent/10 to-primary/20 border-b border-primary/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-center gap-2 text-sm">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-muted-foreground">
            <span className="font-semibold text-foreground">Cadastre seu serviço.</span>{" "}
            Organize seu perfil profissional no território selecionado.
          </span>
          <button onClick={() => navigate(appUrls.services.register)}
            className="text-primary font-semibold hover:underline ml-1 flex items-center gap-0.5">
            Começar <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </motion.div>

      {/* ── HERO ──────────────────────────────────────────────────── */}
      <CanonicalHero
        moduleName="Serviços"
        moduleIcon={Wrench}
        territoryName={territoryName?.replace(/^n[oa]\s/, '')}
        territoryFallback="Sua Região"
        title="Encontre o Profissional"
        titleHighlight={`Ideal ${territoryName}`}
        subtitle="Eletricistas, encanadores, pintores, diaristas e muito mais. Avaliados por moradores da sua comunidade."
        backgroundImage={heroImg}
        search={{
          value: searchQuery,
          onChange: setSearchQuery,
          placeholder: "Buscar eletricista, encanador...",
          onSubmit: handleHeroSearch,
        }}
        primaryCTA={{ label: "Buscar", onClick: handleHeroSearch }}
        quickFilters={SERVICE_CATEGORY_OPTIONS.slice(1, 6).map((cat) => ({
          label: cat.name,
          isActive: selectedCategory === cat.id,
          onClick: () => setSelectedCategory(cat.id),
        }))}
      />



      {/* ── ESTATÍSTICAS ──────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto w-full px-4 py-6 sm:px-6 md:py-14">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {serviceStats.map((stat) => (
              <motion.div key={stat.label} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
                className="rounded-2xl border border-border bg-card p-4 text-center transition-all hover:border-primary/20 hover:shadow-lg sm:p-5">
                <div className="mb-2 flex justify-center">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 sm:h-10 sm:w-10">
                    <stat.icon className={`h-5 w-5 ${stat.color}`} />
                  </div>
                </div>
                <p className="text-xl font-bold text-foreground sm:text-2xl">{stat.value}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{stat.label}</p>
              </motion.div>
            ))}
          </div>
        </section>

      {/* ── TOP RATED ─────────────────────────────────────────────── */}
      {topRated.length > 0 && (
        <section className="max-w-7xl mx-auto w-full px-4 pb-8 sm:px-6 md:pb-14">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-warning" />
              <h2 className="text-xl font-bold text-foreground font-heading">Mais Bem Avaliados</h2>
              </div>
            </div>
            <button onClick={() => navigate(appUrls.services.list)}
              className="hidden items-center gap-1 text-sm text-primary font-semibold hover:underline sm:flex">
              Ver todos <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-hide">
            {topRated.slice(0, 6).map((pro, i) => (
              <TopRatedCard key={pro.id} pro={pro} rank={i} onClick={() => handleProfessionalClick(pro)} />
            ))}
          </div>
          <div className="mt-4 sm:hidden">
            <Button
              variant="outline"
              onClick={() => navigate(appUrls.services.list)}
              className="w-full rounded-lg border-border text-muted-foreground"
            >
              Ver todos os profissionais
            </Button>
          </div>
        </section>
      )}

      {/* ── PROFISSIONAIS ─────────────────────────────────────────── */}
      <section ref={resultsSectionRef} className="max-w-7xl mx-auto w-full scroll-mt-24 px-4 pb-8 sm:px-6 md:pb-14">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-xl md:text-2xl font-bold text-foreground font-heading">
              {selectedCategory === "todos" 
                ? "Profissionais Disponíveis" 
                : getServiceCategoryLabel(selectedCategory) || selectedCategory
              }
            </h2>
            <p className="text-sm text-muted-foreground mt-1">{professionals.length} profissionais encontrados</p>
          </div>
          <Button variant="outline" onClick={() => navigate(appUrls.services.list)}
            className="border-border text-muted-foreground hover:border-primary hover:text-primary font-medium text-sm rounded-lg hidden sm:flex">
            Ver todos
          </Button>
        </div>

        {initialLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-card border border-border rounded-2xl h-64 animate-pulse" />
            ))}
          </div>
        ) : professionals.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {professionals.slice(0, 9).map((pro, i) => (
              <ProfessionalCard key={pro.id} pro={pro} index={i} onClick={() => handleProfessionalClick(pro)} />
            ))}
          </div>
        ) : (
          <div className="bg-card border border-dashed border-border rounded-2xl px-6 py-12 text-center">
            <Wrench className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">Nenhum profissional encontrado nesta categoria.</p>
            <Button variant="outline" onClick={() => setSelectedCategory("todos")} className="mt-3">Ver todos os profissionais</Button>
          </div>
        )}

        <div className="mt-6 text-center sm:hidden">
          <Button variant="outline" onClick={() => navigate(appUrls.services.list)}
            className="w-full border-border text-muted-foreground font-medium text-sm rounded-lg">
            Ver todos os profissionais
          </Button>
        </div>
      </section>

      {/* ── COMO FUNCIONA ─────────────────────────────────────────── */}
      <section className="w-full bg-gradient-to-br from-primary/8 via-card to-accent/8 border-y border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16">
          <div className="text-center mb-10">
            <h2 className="text-2xl md:text-3xl font-bold text-foreground font-heading">Como Funciona</h2>
            <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">
              Simples, rápido e sem burocracia. Conecte-se diretamente com profissionais da sua região.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {HOW_IT_WORKS.map((item, i) => (
              <motion.div key={item.step} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }} transition={{ delay: i * 0.15 }}
                className="relative bg-card border border-border rounded-2xl p-6 text-center hover:shadow-xl hover:border-primary/30 transition-all group">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs font-bold px-3 py-1 rounded-full">
                  PASSO {item.step}
                </div>
                <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-4 mt-2 group-hover:bg-primary/20 transition-colors">
                  <item.icon className="h-6 w-6 text-primary" />
                </div>
                <h3 className="text-base font-bold text-foreground mb-2">{item.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── BENEFÍCIOS ────────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 w-full">
        <div className="text-center mb-8">
          <h2 className="text-2xl md:text-3xl font-bold text-foreground font-heading">Por Que Usar a Plataforma?</h2>
          <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">
            Vantagens exclusivas para quem busca e oferece serviços na comunidade.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {BENEFITS.map((benefit, i) => (
            <motion.div key={benefit.title} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }} transition={{ delay: i * 0.1 }}
              className="flex items-start gap-4 bg-card border border-border rounded-2xl p-5 hover:shadow-lg hover:border-primary/20 transition-all">
              <div className={`${benefit.bgColor} p-3 rounded-xl shrink-0`}>
                <benefit.icon className={`h-5 w-5 ${benefit.color}`} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground mb-1">{benefit.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{benefit.description}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── CTA CADASTRO ──────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 md:pb-16 w-full">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="relative bg-gradient-to-br from-primary/15 via-card to-accent/15 border border-primary/20 rounded-2xl overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          <div className="relative p-6 md:p-10 flex flex-col md:flex-row items-center gap-6">
            <div className="flex-1 text-center md:text-left">
              <h2 className="text-xl md:text-2xl font-bold text-foreground mb-2 font-heading">É profissional? Cadastre seu serviço</h2>
              <p className="text-muted-foreground text-sm md:text-base mb-4 max-w-lg">
                Organize seu perfil profissional com serviços oferecidos, área de atuação e canais de contato para consulta no território.
              </p>
              <div className="flex items-center gap-4 justify-center md:justify-start text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5 text-primary" /> Dados do perfil</span>
                <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 text-accent" /> Avaliações quando houver</span>
                <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5 text-success" /> Canais de contato</span>
              </div>
            </div>
            <Button onClick={() => navigate(user ? appUrls.services.register : appUrls.auth.login)}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm md:text-base h-12 px-8 rounded-xl shadow-lg shrink-0">
              Cadastrar Agora <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </motion.div>
      </section>

      {/* ── CTA FOOTER ────────────────────────────────────────────── */}
      <section className="w-full bg-gradient-to-br from-primary/20 via-card to-accent/20 border-t border-border">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 md:py-16 text-center">
          <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-3 font-heading">Precisa de um Serviço?</h2>
          <p className="text-muted-foreground text-sm md:text-base mb-6 max-w-lg mx-auto">
            Consulte profissionais do território, avaliações disponíveis e os canais de contato informados no perfil.
          </p>
          <Button onClick={() => navigate(appUrls.services.list)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm md:text-base h-11 px-8 rounded-lg shadow-lg">
            Explorar Serviços
          </Button>
        </div>
      </section>

      {/* ── FOOTER ────────────────────────────────────────────────── */}
      <footer className="w-full bg-card border-t border-border px-4 sm:px-6 py-4 flex items-center justify-between text-xs text-muted-foreground">
        <span>Serviços Locais</span>
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(appUrls.business.list)} className="hover:text-primary transition-colors">Empresas</button>
          <button onClick={() => navigate(appUrls.classifieds.list)} className="hover:text-primary transition-colors">Classificados</button>
          <button onClick={() => navigate(appUrls.community.feed)} className="hover:text-primary transition-colors">Comunidade</button>
        </div>
      </footer>

    </main>
  );
}


