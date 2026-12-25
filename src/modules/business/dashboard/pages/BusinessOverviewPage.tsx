import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ChevronRight,
  Clock3,
  MapPin,
  MessageCircle,
  Phone,
  Star,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";

import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { businessDirectMessagingService } from "@/core/messaging/services/BusinessDirectMessagingService";
import { messagingRoutes } from "@/core/messaging/routes/messagingRoutes";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { WEEK_DAYS } from "@/core/business/constants/weekDays";
import { getSchedulePreview } from "@/core/business/utils/openingHoursPresentation";
import { BusinessHouse } from "@/modules/business/components/BusinessHouse";
import { getPageParts } from "@/modules/business/dashboard/utils/pageCompleteness";
import { getBusinessStatusPresentation } from "@/modules/business/dashboard/presentation/businessStatusPresentation";
import "./BusinessOverviewPage.css";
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
  const status = getBusinessStatusPresentation(business.status);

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
  // Capa e logo são referências canônicas (storage://): só contam como prontas
  // se resolverem para uma imagem de verdade.
  const overviewAddress = resolveOverviewAddress(business);
  const parts = getPageParts(
    {
      ...business,
      banner_url: resolveMediaAssetSource(business.banner_url) ?? undefined,
      logo_url: resolveMediaAssetSource(business.logo_url) ?? undefined,
      business_address: overviewAddress ?? undefined,
    },
    businessId,
  );
  const missing = parts.filter((part) => !part.done);
  const isActive = business.status === "active";
  const hasReviews = business.total_reviews > 0 && business.rating > 0;
  const recommendations = business.recommendations_count ?? 0;
  // WEEK_DAYS começa na segunda; getDay() começa no domingo.
  const today = WEEK_DAYS[(new Date().getDay() + 6) % 7];
  const todaySchedule = business.horario_funcionamento?.[today];


  return (
    <div>
      <h1 className="sr-only">Visão geral</h1>

      <section
        className="ov-home"
        aria-labelledby="ov-home-title"
        data-tasks={missing.length > 0 ? "true" : undefined}
      >
        <div className="ov-home__intro">
          <BusinessHouse lit={parts.length - missing.length} total={parts.length} />
          <div>
            <h2 id="ov-home-title">
              {missing.length === 0
                ? "Sua página está completa"
                : missing.length === 1
                  ? "Falta 1 coisa na sua página"
                  : `Faltam ${missing.length} coisas na sua página`}
            </h2>
            <p>
              {isActive
                ? missing.length === 0
                  ? "Tudo aceso. Ela já está no ar para quem mora perto."
                  : "Ela já está no ar. Cada coisa pronta acende uma janela."
                : status.unavailablePublicMessage}
            </p>
          </div>
        </div>
        {missing.length > 0 ? (
          <ul className="biz-rows">
            {missing.slice(0, 3).map((part) => (
              <li key={part.id}>
                <OverviewRow title={part.task} detail={part.reason} to={part.to} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="ov-grid">
        <section aria-labelledby="ov-today-title">
          <div className="ov-head">
            <h2 id="ov-today-title" className="biz-heading">Seu negócio agora</h2>
          </div>
          <div className="biz-rows">
            <OverviewRow
              icon={Clock3}
              label="Hoje"
              title={getSchedulePreview(todaySchedule)}
              to={businessManagementRoutes.hours(businessId)}
            />
            <OverviewRow
              icon={Phone}
              label="Contato"
              title={business.whatsapp || business.phone || "Não informado"}
              to={businessManagementRoutes.dados(businessId)}
            />
            <OverviewRow
              icon={MapPin}
              label="Endereço"
              title={overviewAddress || "Não informado"}
              to={businessManagementRoutes.location(businessId)}
            />
          </div>
        </section>

        <section aria-labelledby="ov-people-title">
          <div className="ov-head">
            <h2 id="ov-people-title" className="biz-heading">O que as pessoas dizem</h2>
          </div>
          {hasReviews || recommendations > 0 ? (
            <div className="biz-rows">
              {hasReviews ? (
                <OverviewRow
                  icon={Star}
                  label="Nota média"
                  title={`${business.rating.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} em ${business.total_reviews} ${business.total_reviews === 1 ? "avaliação" : "avaliações"}`}
                />
              ) : null}
              {recommendations > 0 ? (
                <OverviewRow
                  icon={ThumbsUp}
                  label="Recomendações"
                  title={`${recommendations} ${recommendations === 1 ? "pessoa recomenda" : "pessoas recomendam"}`}
                />
              ) : null}
            </div>
          ) : (
            <p className="biz-hint">
              Ninguém avaliou ainda. Mande o link da sua página para quem já é cliente.
            </p>
          )}
        </section>

        {messagingAvailable && canActivateBusinessProfile ? (
          <section aria-labelledby="ov-messages-title">
            <div className="ov-head">
              <h2 id="ov-messages-title" className="biz-heading">Mensagens</h2>
              <button
                type="button"
                className="biz-link"
                onClick={() => void openBusinessInbox()}
                disabled={switchingProfile}
              >
                {isBusinessProfileActive ? "Ver todas" : "Ativar perfil"}
              </button>
            </div>
            {!isBusinessProfileActive ? (
              <p className="biz-hint">Ative o perfil da empresa para ver e responder às conversas.</p>
            ) : messagesQuery.isPending ? (
              <p className="biz-hint" role="status">Carregando conversas…</p>
            ) : messagesQuery.isError ? (
              <p className="biz-hint">Não foi possível carregar as conversas agora.</p>
            ) : recentMessages.length === 0 ? (
              <p className="biz-hint">Nenhuma conversa por enquanto. Quando alguém escrever, aparece aqui.</p>
            ) : (
              <div className="biz-rows">
                {recentMessages.map((thread) => (
                  <Link key={thread.id} className="ov-message" to={messagingRoutes.thread("business", thread.id)}>
                    <span className="biz-rows__icon" aria-hidden="true"><MessageCircle /></span>
                    <span className="biz-rows__copy">
                      <strong>{thread.counterparty_name}</strong>
                      <small>{thread.last_message_text}</small>
                    </span>
                    {thread.unread_count > 0 ? (
                      <span className="ov-unread" aria-label={`${thread.unread_count} não lidas`}>{thread.unread_count}</span>
                    ) : null}
                  </Link>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

function OverviewRow({
  icon: Icon,
  label,
  title,
  detail,
  to,
}: {
  icon?: LucideIcon;
  label?: string;
  title: string;
  detail?: string;
  to?: string;
}) {
  const content = (
    <>
      {Icon ? <span className="biz-rows__icon" aria-hidden="true"><Icon /></span> : null}
      <span className="biz-rows__copy">
        {label ? <small>{label}</small> : null}
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
      </span>
      {to ? <ChevronRight className="biz-rows__go" aria-hidden="true" /> : null}
    </>
  );
  return to ? <Link to={to}>{content}</Link> : <div>{content}</div>;
}
