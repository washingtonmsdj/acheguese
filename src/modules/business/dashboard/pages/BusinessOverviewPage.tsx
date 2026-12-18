import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRight,
  Building2,
  CircleAlert,
  Clock3,
  ImageIcon,
  MapPin,
  MessageCircle,
  Pencil,
  Settings,
  Star,
  Store,
} from "lucide-react";

import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { businessDirectMessagingService } from "@/core/messaging/services/BusinessDirectMessagingService";
import { messagingRoutes } from "@/core/messaging/routes/messagingRoutes";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { WEEK_DAYS, WEEK_DAY_LABELS } from "@/core/business/constants/weekDays";
import { getBusinessStatusPresentation } from "@/modules/business/dashboard/presentation/businessStatusPresentation";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import {
  formatOverviewDaySchedule,
  formatOverviewRating,
  resolveOverviewAddress,
} from "@/modules/business/dashboard/presentation/businessOverviewPresentation";

interface BusinessOverviewPageProps {
  messagingAvailable: boolean;
}

export default function BusinessOverviewPage({
  messagingAvailable,
}: BusinessOverviewPageProps) {
  const { businessId, business } = useActiveBusinessDashboardContext();
  const navigate = useNavigate();
  const { activeProfile, profiles, switchProfile } = useSessionContext();
  // A shell troca de empresa sem remontar a tela: o pendente tem dono
  // (profile_id) e o desfecho so age se a empresa atual ainda for a dona.
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);
  const switchingProfile = switchingProfileId === business.profile_id;
  const currentProfileIdRef = useRef(business.profile_id);
  currentProfileIdRef.current = business.profile_id;
  const isBusinessProfileActive = activeProfile?.id === business.profile_id;
  const canActivateBusinessProfile = profiles.some((profile) => profile.id === business.profile_id);
  const messagesQuery = useQuery({
    queryKey: ["business-overview-messages", business.profile_id],
    queryFn: () => businessDirectMessagingService.listConversationPreviews({
      profileId: business.profile_id,
      limit: 20,
    }),
    enabled: messagingAvailable && isBusinessProfileActive,
    staleTime: 30 * 1000,
    retry: false,
  });
  const businessThreads = messagesQuery.data?.items.filter(
    (thread) => thread.participant_role === "business" && thread.business_profile_id === business.profile_id,
  ) ?? [];
  const recentMessages = businessThreads.slice(0, 3);
  const messageSummary = !isBusinessProfileActive
    ? "Ative o perfil"
    : messagesQuery.isPending
      ? "Carregando…"
      : messagesQuery.isError
        ? "Indisponível"
        : businessThreads.length === 0
          ? "Nenhuma conversa"
          : `${businessThreads.length}${messagesQuery.data?.nextCursor ? "+" : ""} ${businessThreads.length === 1 ? "conversa" : "conversas"}`;
  const statusPresentation = getBusinessStatusPresentation(business.status);
  const StatusIcon = statusPresentation.icon;

  const openBusinessInbox = async () => {
    if (switchingProfile) return;
    if (!isBusinessProfileActive) {
      const ownerProfileId = business.profile_id;
      setSwitchingProfileId(ownerProfileId);
      try {
        await switchProfile(ownerProfileId);
      } catch {
        if (currentProfileIdRef.current === ownerProfileId) {
          toast.error("Não foi possível ativar o perfil da empresa.");
        }
        return;
      } finally {
        setSwitchingProfileId((current) =>
          current === ownerProfileId ? null : current,
        );
      }
      // Trocou de empresa com a ativacao em voo: nao arrastar o gestor
      // para a caixa de entrada da empresa anterior.
      if (currentProfileIdRef.current !== ownerProfileId) return;
    }
    navigate(messagingRoutes.inbox());
  };
  // Capa/logo são referências canônicas storage:// (normalizeMediaAssetReference
  // na escrita): resolver uma vez e usar a fonte resolvida para imagem, contagem
  // e sugestão — referência inválida não é capa presente nem img quebrado.
  const bannerSource = resolveMediaAssetSource(business.banner_url);
  const logoSource = resolveMediaAssetSource(business.logo_url);
  const media = [...new Set([bannerSource, logoSource].filter((url): url is string => Boolean(url)))];
  const businessHours = WEEK_DAYS.flatMap((day) => {
    const label = formatOverviewDaySchedule(business.horario_funcionamento?.[day]);
    if (!label) return [];
    return [{ day, label }];
  });
  const overviewAddress = resolveOverviewAddress(business);
  const quickActions = [
    { label: "Editar dados", detail: "Atualize as informações públicas", icon: Pencil, to: businessManagementRoutes.edit(businessId) },
    { label: "Fotos", detail: "Organize a galeria da empresa", icon: ImageIcon, to: businessManagementRoutes.photos(businessId) },
    { label: "Horários", detail: "Defina os dias e horários de atendimento", icon: Clock3, to: businessManagementRoutes.hours(businessId) },
    { label: "Contato e localização", detail: "Confira os dados cadastrados", icon: MapPin, to: businessManagementRoutes.dados(businessId) },
    { label: "Configurações", detail: "Gerencie o acesso à empresa", icon: Settings, to: businessManagementRoutes.configuracoes(businessId) },
  ];
  const profileSuggestions = [
    !business.description && "Adicione uma descrição do negócio",
    !overviewAddress && "Informe o endereço da empresa",
    !bannerSource && "Adicione uma capa",
    !logoSource && "Adicione um logo",
  ].filter((suggestion): suggestion is string => Boolean(suggestion));

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <h1 className="business-management-title">Visão geral</h1>

      <section aria-label="Resumo da empresa" className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <SummaryCard
          icon={StatusIcon}
          label="Situação"
          value={statusPresentation.label}
          tone={statusPresentation.tone}
        />
        <SummaryCard icon={Star} label="Avaliações" value={formatOverviewRating(business.rating, business.total_reviews)} />
        {messagingAvailable && canActivateBusinessProfile ? (
          <SummaryCard icon={MessageCircle} label="Mensagens" value={messageSummary} />
        ) : (
          <SummaryCard icon={ImageIcon} label="Capa e logo" value={`${media.length} ${media.length === 1 ? "imagem" : "imagens"}`} />
        )}
        <SummaryCard
          icon={Clock3}
          label="Horários"
          value={
            businessHours.length === 0
              ? "Não informado"
              : `${businessHours.length} ${businessHours.length === 1 ? "dia configurado" : "dias configurados"}`
          }
          to={businessManagementRoutes.hours(businessId)}
        />
      </section>

      <section className="business-management-panel">
        <div className="mb-3">
          <h2 className="text-base font-bold text-foreground sm:text-lg">Ações rápidas</h2>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Mantenha sua presença no território atualizada.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-5">
          {quickActions.map((action) => (
            <Link key={action.to} to={action.to} className="group flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-territory-border bg-territory-surface p-2 text-center transition-colors hover:border-territory-brand/30 hover:bg-territory-brand/[0.03] sm:min-h-28 sm:items-start sm:justify-start sm:p-4 sm:text-left">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-territory-brand/10 text-territory-brand"><action.icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-4 text-foreground sm:text-sm">{action.label}</span>
                <span className="mt-0.5 hidden text-xs leading-4 text-muted-foreground sm:block">{action.detail}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className={`grid gap-4 ${profileSuggestions.length ? "xl:grid-cols-2" : ""}`}>
        <section className="rounded-2xl border border-territory-border bg-territory-surface p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><Building2 className="h-5 w-5 text-territory-brand" aria-hidden="true" /> Informações principais</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <InfoRow label="Categoria" value={getBusinessCategoryLabel(business.category)} />
            <InfoRow label="Endereço" value={overviewAddress || "Não informado"} />
            <InfoRow label="Telefone" value={business.phone || "Não informado"} />
          </dl>
          <Link to={businessManagementRoutes.dados(businessId)} className="mt-4 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-territory-brand">Ver dados <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </section>
        {profileSuggestions.length ? (
          <section className="rounded-2xl border border-territory-border bg-territory-surface p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><CircleAlert className="h-5 w-5 text-territory-brand" aria-hidden="true" /> Complete seu perfil</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              {profileSuggestions.slice(0, 3).map((suggestion) => <li key={suggestion} className="flex items-start gap-2"><span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-territory-brand" />{suggestion}</li>)}
            </ul>
            <Link to={businessManagementRoutes.edit(businessId)} className="mt-4 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-territory-brand">Completar dados <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          </section>
        ) : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {messagingAvailable && canActivateBusinessProfile ? (
          <section className="min-w-0 rounded-2xl border border-territory-border bg-territory-surface p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><MessageCircle className="h-5 w-5 text-territory-brand" aria-hidden="true" /> Mensagens recentes</h2>
              <button type="button" onClick={() => void openBusinessInbox()} disabled={switchingProfile} className="min-h-10 shrink-0 text-xs font-semibold text-territory-brand disabled:opacity-50 sm:text-sm">{isBusinessProfileActive ? "Ver todas" : "Ativar perfil"} <ArrowRight className="inline h-4 w-4" aria-hidden="true" /></button>
            </div>
            {!isBusinessProfileActive ? (
              <p className="mt-3 text-sm leading-5 text-muted-foreground">Ative o perfil da empresa para ver e responder às conversas.</p>
            ) : messagesQuery.isPending ? (
              <p className="mt-3 text-sm text-muted-foreground">Carregando conversas…</p>
            ) : messagesQuery.isError ? (
              <p className="mt-3 text-sm text-muted-foreground">Não foi possível carregar as conversas agora.</p>
            ) : recentMessages.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nenhuma conversa recebida ainda.</p>
            ) : (
              <div className="mt-2 divide-y divide-territory-border">
                {recentMessages.map((thread) => (
                  <Link key={thread.id} to={messagingRoutes.thread("business", thread.id)} className="flex min-w-0 items-center gap-3 py-3 hover:text-territory-brand">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-territory-brand/10 text-sm font-bold text-territory-brand">{thread.counterparty_name.charAt(0).toLocaleUpperCase("pt-BR")}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-foreground">{thread.counterparty_name}</span><span className="block truncate text-xs text-muted-foreground">{thread.last_message_text}</span></span>
                    {thread.unread_count > 0 ? <span className="rounded-full bg-territory-brand px-2 py-0.5 text-xs font-bold text-primary-foreground">{thread.unread_count}</span> : null}
                  </Link>
                ))}
              </div>
            )}
          </section>
        ) : null}
        <section className="min-w-0 rounded-2xl border border-territory-border bg-territory-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><ImageIcon className="h-5 w-5 text-territory-brand" aria-hidden="true" /> Capa e logo</h2>
            <Link to={businessManagementRoutes.edit(businessId)} className="inline-flex min-h-10 shrink-0 items-center gap-1 text-xs font-semibold text-territory-brand sm:text-sm">Editar <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
          {media.length ? (
            <div className="mt-2 grid min-h-28 grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
              {bannerSource ? <img src={bannerSource} alt={`Capa de ${business.name}`} className="aspect-[16/9] h-full w-full rounded-xl object-cover" loading="lazy" /> : <div className="flex min-h-28 items-center justify-center rounded-xl bg-muted text-xs text-muted-foreground">Sem capa</div>}
              {logoSource ? <img src={logoSource} alt={`Logo de ${business.name}`} className="aspect-square h-full w-full rounded-xl bg-muted object-contain" loading="lazy" /> : <div className="flex min-h-28 items-center justify-center rounded-xl bg-muted text-xs text-muted-foreground">Sem logo</div>}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Adicione capa e logo para identificar sua empresa.</p>
          )}
        </section>
        {businessHours.length > 0 ? (
          <section className="min-w-0 rounded-2xl border border-territory-border bg-territory-surface p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><Clock3 className="h-5 w-5 text-territory-brand" aria-hidden="true" /> Horário de funcionamento</h2>
            <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
              {businessHours.map(({ day, label }) => (
                <div key={day} className="flex min-w-0 items-center justify-between gap-3 border-b border-territory-border/60 py-1 last:border-0 sm:col-span-2">
                  <dt className="text-muted-foreground">{WEEK_DAY_LABELS[day]}</dt>
                  <dd className="shrink-0 font-medium text-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  className = "",
  to,
  tone = "brand",
}: {
  icon: typeof Store;
  label: string;
  value: string;
  className?: string;
  to?: string;
  tone?: "brand" | "success" | "warning" | "neutral";
}) {
  const toneClass =
    tone === "success"
      ? "bg-territory-success/10 text-territory-success"
      : tone === "warning"
        ? "bg-territory-warning/10 text-territory-warning"
        : tone === "neutral"
          ? "bg-muted text-muted-foreground"
          : "bg-territory-brand/10 text-territory-brand";
  const borderClass =
    tone === "success"
      ? "border-territory-success/20"
      : tone === "warning"
        ? "border-territory-warning/20"
        : "border-territory-border";
  const content = <>
    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${toneClass}`}>
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
    <p className="mt-2 text-xs text-muted-foreground">{label}</p>
    <p className="mt-0.5 break-words text-base font-bold leading-tight text-foreground sm:text-lg">{value}</p>
  </>;
  const classes = `min-w-0 rounded-2xl border ${borderClass} bg-territory-surface p-3 sm:p-4 ${className}`;
  return to ? <Link to={to} className={`${classes} transition-colors hover:border-territory-brand/30 hover:bg-territory-brand/[0.03]`}>{content}</Link> : <div className={classes}>{content}</div>;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-2 border-b border-territory-border/60 pb-2 last:border-0 last:pb-0"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words font-medium text-foreground">{value}</dd></div>;
}
