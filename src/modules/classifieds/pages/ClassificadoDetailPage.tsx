import { useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Share2,
  Heart,
  MapPin,
  Clock,
  ChevronLeft,
  ChevronRight,
  X,
  Tag,
  Flag,
  Camera,
  Package,
  ExternalLink,
  Zap,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useSessionContext } from "@/core/session";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { useClassificadoDetail } from "@/modules/classifieds/hooks/useClassificadoDetail";
import { useClassifiedFavorite } from "@/modules/classifieds/hooks/useClassifiedFavorite";
import { useClassificados } from "@/core/classifieds/hooks/useClassificados";
import { useSellerAds } from "@/modules/classifieds/hooks/useSellerAds";
import { getCategoryLabel } from "@/modules/classifieds/constants/categories";
import {
  CLASSIFIED_STATUS,
  type ClassifiedStatusValue,
} from "@/core/classifieds/constants/statuses";
import {
  classifiedConditionLabel,
  normalizeClassifiedCondition,
} from "@/core/classifieds/constants/conditions";
import { ClassifiedCommentsSection } from "@/modules/classifieds/components/detail/ClassifiedCommentsSection";
import {
  ClassifiedStatusOwnerPanel,
  DetailBox,
  MetaChip,
  MiniAdCard,
  SafetyTips,
  SellerCard,
} from "./ClassificadoDetailPageSections";
import { getClassifiedStatusLabel } from "./ClassificadoDetailStatus";
import {
  CLASSIFIED_REPORT_REASON_OPTIONS,
  classifiedReportService,
  isClassifiedReportDuplicateError,
  classifiedUrlService,
  markAsSold,
  reactivateClassified,
  type ReportReason,
  updateClassified,
} from "@/core/classifieds/services";
import { ReportReasonDialog } from "@/core/moderation";
import { useToast } from "@/shared/components/ui/use-toast";
import { cn } from "@/shared/utils/cn";
import { buildWhatsAppUrl, onlyDigits } from "@/shared/utils/contactLinks";
import { openSafeExternalUrl } from "@/shared/utils/safeRedirect";
import { formatBrlNoCents } from "@/shared/utils/currency";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import { classifiedMessagingService, messagingRoutes } from "@/core/messaging";
import { useVisibleProfileContact } from "@/core/profiles";
import { SEO } from "@/shared/components/seo/SEO";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { generateBreadcrumbSchema } from "@/shared/utils/seo/jsonLd";
import { isLaunchSurfaceEnabled } from "@/app/config/launchScope";

interface ClassificadoDetailPageProps {
  classifiedId?: string;
  internalMessagingEnabled?: boolean;
}

export default function ClassificadoDetailPage({
  classifiedId: propId,
  internalMessagingEnabled = false,
}: ClassificadoDetailPageProps = {}) {
  const { id: paramId } = useParams<{ id: string }>();
  const id = propId || paramId;

  const navigate = useNavigate();
  const { user, activeProfile } = useSessionContext();
  const appUrls = useAppUrls();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [imgIdx, setImgIdx] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [startingChat, setStartingChat] = useState(false);

  const { classificado, isLoading, error, refetch } = useClassificadoDetail(
    id!,
  );

  const {
    classificados: relacionados,
    error: relacionadosError,
    refetch: refetchRelacionados,
  } = useClassificados({
    filters: { category: classificado?.categoria, sortBy: "recente" },
  });

  const { sellerAds, error: sellerAdsError, refetch: refetchSellerAds } =
    useSellerAds(classificado?.vendedor?.id, id);
  const { contact: sellerContact } = useVisibleProfileContact(
    classificado?.vendedor?.id,
  );
  const sellerWhatsAppNumber = sellerContact?.whatsapp || "";
  const sellerHasValidWhatsApp = onlyDigits(sellerWhatsAppNumber).length >= 10;
  const {
    canFavorite,
    isFavorite,
    isError: isFavoriteError,
    refetchFavorite,
    isPending: isFavoritePending,
    toggleFavorite,
  } = useClassifiedFavorite(id);
  const isOwner = Boolean(
    activeProfile?.id && classificado?.vendedor?.id === activeProfile.id,
  );
  const showInternalChat = internalMessagingEnabled;
  const statusMutation = useMutation({
    mutationFn: async (nextStatus: ClassifiedStatusValue) => {
      if (!id || !activeProfile?.id) throw new Error("Perfil ativo ausente");
      if (nextStatus === CLASSIFIED_STATUS.SOLD)
        return markAsSold(id, activeProfile.id);
      if (nextStatus === CLASSIFIED_STATUS.ACTIVE)
        return reactivateClassified(id, activeProfile.id);
      return updateClassified(id, activeProfile.id, {
        status: CLASSIFIED_STATUS.INACTIVE,
      });
    },
    onSuccess: async () => {
      toast({ title: "Status do anúncio atualizado" });
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["classificados"] }),
        queryClient.invalidateQueries({
          queryKey: ["seller-ads", classificado?.vendedor?.id],
        }),
      ]);
    },
    onError: () => {
      toast({
        title: "Erro ao atualizar status",
        description: "Tente novamente em instantes.",
        variant: "destructive",
      });
    },
  });

  const anunciosRelacionados = relacionados
    .filter((ad) => ad.id !== id)
    .slice(0, 4);

  const nextImg = useCallback(() => {
    if (!classificado?.fotos?.length) return;
    const photoCount = classificado.fotos.length;
    setImgIdx((p) => (p >= photoCount - 1 ? 0 : p + 1));
  }, [classificado]);

  const prevImg = useCallback(() => {
    if (!classificado?.fotos?.length) return;
    const photoCount = classificado.fotos.length;
    setImgIdx((p) => (p <= 0 ? photoCount - 1 : p - 1));
  }, [classificado]);

  const handleWhatsApp = useCallback(() => {
    if (!classificado?.vendedor || !sellerHasValidWhatsApp) return;

    const url = buildWhatsAppUrl(
      sellerWhatsAppNumber,
      `Olá! Vi seu anúncio "${classificado.titulo}" e tenho interesse.`,
    );
    if (!url || !openSafeExternalUrl(url, { context: "classified-whatsapp" })) {
      toast({
        title: "WhatsApp indisponível",
        description: "Não foi possível abrir o contato deste vendedor.",
        variant: "destructive",
      });
    }
  }, [
    classificado,
    sellerHasValidWhatsApp,
    sellerWhatsAppNumber,
    toast,
  ]);

  const handleChat = useCallback(async () => {
    if (!user || !activeProfile?.id) {
      navigate(appUrls.auth.login);
      return;
    }

    const sellerId = classificado?.vendedor?.id;
    if (!id || !sellerId) {
      toast({
        title: "Chat indisponível",
        description: "Não foi possível identificar o vendedor deste anúncio.",
        variant: "destructive",
      });
      return;
    }

    if (sellerId === activeProfile.id) {
      navigate(appUrls.messages);
      return;
    }

    setStartingChat(true);
    try {
      const conversation =
        await classifiedMessagingService.findOrCreateConversation(id);
      if (!conversation) throw new Error("Conversation was not created");
      navigate(messagingRoutes.thread("classifieds", conversation.id));
    } catch (error) {
      toast({
        title: "Não foi possível abrir o chat",
        description:
          error instanceof Error
            ? error.message
            : "Tente novamente em alguns instantes.",
        variant: "destructive",
      });
    } finally {
      setStartingChat(false);
    }
  }, [
    activeProfile?.id,
    appUrls.auth.login,
    appUrls.messages,
    classificado?.vendedor?.id,
    id,
    navigate,
    toast,
    user,
  ]);

  const handleShare = useCallback(async () => {
    const url = window.location.href;

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: classificado?.titulo,
          text: classificado?.descricao,
          url,
        });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard indisponível");
      }
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copiado!" });
    } catch {
      toast({
        title: "Não foi possível compartilhar",
        description: "Copie o link direto da barra do navegador.",
        variant: "destructive",
      });
    }
  }, [classificado, toast]);

  const handleToggleFavorite = useCallback(async () => {
    if (!id) return;
    if (!canFavorite) {
      navigate(appUrls.auth.login);
      return;
    }

    // Estado desconhecido por erro de leitura: o clique tenta confirmar
    // de novo, nunca salva/remove às cegas.
    if (isFavoriteError) {
      const retry = await refetchFavorite();
      if (retry.isError) {
        toast({
          title: "Não foi possível confirmar o favorito",
          description: "Verifique sua conexão e tente novamente.",
          variant: "destructive",
        });
      }
      return;
    }

    try {
      const nextIsFavorite = await toggleFavorite();
      toast({
        title: nextIsFavorite ? "Anúncio salvo" : "Anúncio removido",
        description: nextIsFavorite
          ? "Você pode acessar depois em seus favoritos."
          : "O anúncio foi removido dos favoritos.",
      });
    } catch (error) {
      toast({
        title: "Não foi possível atualizar favoritos",
        description:
          error instanceof Error
            ? error.message
            : "Tente novamente em alguns instantes.",
        variant: "destructive",
      });
    }
  }, [
    appUrls.auth.login,
    canFavorite,
    id,
    isFavoriteError,
    navigate,
    refetchFavorite,
    toast,
    toggleFavorite,
  ]);

  const handleOpenReport = useCallback(() => {
    if (!activeProfile?.id) {
      navigate(appUrls.auth.login);
      return;
    }
    // Onda 280: dono nao denuncia o proprio anuncio (a RPC nao
    // barra no servidor; sem isto a denuncia entrava na fila).
    if (isOwner) {
      toast({
        title: "Ação inválida",
        description: "Você não pode denunciar o próprio anúncio.",
        variant: "destructive",
      });
      return;
    }

    setReportOpen(true);
  }, [activeProfile?.id, appUrls.auth.login, isOwner, navigate, toast]);

  const handleReport = useCallback(
    async (reason: ReportReason, details?: string) => {
      if (!activeProfile?.id) {
        navigate(appUrls.auth.login);
        return;
      }
      try {
        await classifiedReportService.createReport({
          classified_id: id!,
          reason,
          description: details,
        });
        toast({
          title: "Denúncia enviada",
          description: "Nossa equipe recebeu a denúncia para análise.",
        });
      } catch (error) {
        // Onda 280: duplicada pendente nao e erro transitorio nem
        // novo envio — ja esta na fila de moderacao.
        if (isClassifiedReportDuplicateError(error)) {
          toast({
            title: "Denúncia já registrada",
            description: "Sua denúncia deste anúncio já está em análise.",
          });
          return;
        }
        toast({
          title: "Erro ao enviar denúncia",
          description: "Tente novamente mais tarde.",
          variant: "destructive",
        });
        throw error;
      }
    },
    [activeProfile?.id, appUrls.auth.login, id, navigate, toast],
  );

  const buildAdUrl = useCallback(
    (ad: {
      id: string;
      public_id?: string | null;
      slug?: string | null;
      geographic_path?: string | null;
      category_slug?: string | null;
      subcategory_slug?: string | null;
    }) => {
      return classifiedUrlService.buildPublicUrl(ad);
    },
    [],
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border px-4 py-3">
          <Skeleton className="h-8 w-24" />
        </div>
        <Skeleton className="w-full aspect-[4/3] sm:aspect-video" />
        <div className="max-w-7xl mx-auto px-4 py-6 space-y-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-10 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // Onda 285B: erro de leitura nao e anuncio inexistente.
  // getClassifiedById reserva null para PGRST116 (nao-encontrado) e
  // lanca o resto; fundir os dois afirmava "nao existe ou foi
  // removido" numa falha de rede/backend, sem retry.
  if (error && !classificado) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <SEO title="Erro ao carregar anúncio" noIndex />
        <div className="text-center max-w-md px-4" role="alert">
          <Package className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h2 className="text-2xl font-bold text-foreground mb-2">
            Não foi possível carregar o anúncio
          </h2>
          <p className="text-muted-foreground mb-6">
            Algo falhou ao buscar este anúncio. Ele pode continuar
            existindo — tente novamente em instantes.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => void refetch()}>
              Tentar novamente
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate(appUrls.classifieds.list)}
            >
              Voltar para Classificados
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!classificado) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <SEO title="Anúncio não encontrado" noIndex />
        <div className="text-center max-w-md px-4">
          <Package className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h2 className="text-2xl font-bold text-foreground mb-2">
            Anúncio não encontrado
          </h2>
          <p className="text-muted-foreground mb-6">
            O anúncio que você procura não existe ou foi removido.
          </p>
          <Button onClick={() => navigate(appUrls.classifieds.list)}>
            Voltar para Classificados
          </Button>
        </div>
      </div>
    );
  }

  const photos = classificado.fotos || [];
  const hasMultiplePhotos = photos.length > 1;
  const currentPhotoUrl = photos.at(imgIdx) ?? null;
  const categoryLabel = getCategoryLabel(classificado.categoria);
  const conditionId = normalizeClassifiedCondition(classificado.condition);
  const conditionLabel = classifiedConditionLabel(classificado.condition);
  const timeAgo = formatDistanceToNow(new Date(classificado.created_at), {
    addSuffix: true,
    locale: ptBR,
  });

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={classificado.titulo}
        description={classificado.descricao?.slice(0, 160)}
        image={photos[0]}
        url={classifiedUrlService.buildPublicUrl(classificado) ?? undefined}
        noIndex={
          !isLaunchSurfaceEnabled("classifieds") ||
          classificado.status !== CLASSIFIED_STATUS.ACTIVE
        }
        structuredData={[
          {
          "@context": "https://schema.org",
          "@type": "Product",
          name: classificado.titulo,
          ...(classificado.descricao ? { description: classificado.descricao } : {}),
          ...(photos.length > 0 ? { image: photos } : {}),
          category: categoryLabel,
          ...(classificado.preco != null &&
          Number.isFinite(classificado.preco) &&
          classificado.preco >= 0
            ? {
                offers: {
                  "@type": "Offer",
                  price: classificado.preco,
                  priceCurrency: "BRL",
                  availability:
                    classificado.status === CLASSIFIED_STATUS.ACTIVE
                      ? "https://schema.org/InStock"
                      : "https://schema.org/OutOfStock",
                  ...(conditionId === "novo"
                    ? { itemCondition: "https://schema.org/NewCondition" }
                    : conditionId
                      ? { itemCondition: "https://schema.org/UsedCondition" }
                      : {}),
                },
              }
            : {}),
          },
          // Onda SEO 16: BreadcrumbList standalone — só indexável
          // (módulo ativo + anúncio ativo), mesmo gate do noIndex acima.
          ...(isLaunchSurfaceEnabled("classifieds") &&
          classificado.status === CLASSIFIED_STATUS.ACTIVE &&
          classifiedUrlService.buildPublicUrl(classificado)
            ? [
                generateBreadcrumbSchema([
                  { name: "Início", url: buildPublicAbsoluteUrl("/") },
                  {
                    name: classificado.titulo,
                    url: buildPublicAbsoluteUrl(
                      classifiedUrlService.buildPublicUrl(classificado)!,
                    ),
                  },
                ]),
              ]
            : []),
        ]}
      />
      {/* -- Sticky Header ------------------------------- */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Voltar</span>
          </button>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleShare}
              className="rounded-full h-9 w-9"
            >
              <Share2 className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleToggleFavorite}
              disabled={
                isFavoritePending ||
                (canFavorite && isFavorite === null && !isFavoriteError)
              }
              aria-label={
                isFavoriteError
                  ? "Não foi possível confirmar o favorito. Tentar novamente"
                  : isFavorite
                    ? "Remover dos favoritos"
                    : "Adicionar aos favoritos"
              }
              title={
                isFavoriteError
                  ? "Não foi possível confirmar o favorito. Tentar novamente"
                  : undefined
              }
              className="rounded-full h-9 w-9"
            >
              <Heart
                className={cn(
                  "h-4 w-4",
                  isFavorite && "fill-red-500 text-red-500",
                  canFavorite && isFavorite === null && "opacity-50",
                )}
              />
            </Button>
          </div>
        </div>
      </header>

      {/* -- Hero Gallery -------------------------------- */}
      <section className="relative bg-secondary">
        <div className="max-w-7xl mx-auto">
          <div
            className="relative aspect-[4/3] sm:aspect-[16/9] lg:aspect-[2.2/1] overflow-hidden cursor-zoom-in"
            onClick={() => setGalleryOpen(true)}
          >
            {currentPhotoUrl ? (
              <motion.img
                key={imgIdx}
                initial={{ opacity: 0.8 }}
                animate={{ opacity: 1 }}
                src={currentPhotoUrl}
                alt={classificado.titulo}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/10 to-accent/10">
                <Package
                  className="h-16 w-16 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            )}

            {/* Gradient overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none" />

            {/* Navigation arrows */}
            {hasMultiplePhotos && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    prevImg();
                  }}
                  className="absolute left-3 top-1/2 -translate-y-1/2 bg-background/70 backdrop-blur-sm p-2 rounded-full hover:bg-background/90 transition-colors"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    nextImg();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 bg-background/70 backdrop-blur-sm p-2 rounded-full hover:bg-background/90 transition-colors"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}

            {/* Photo counter */}
            {photos.length > 0 && (
              <div className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs font-semibold">
                <Camera className="h-3 w-3" />
                {imgIdx + 1}/{photos.length}
              </div>
            )}

            {/* Bottom info overlay */}
            <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  {/* Condition badge */}
                  {conditionLabel && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border mb-2",
                        conditionId === "novo"
                          ? "bg-success/20 text-success border-success/30"
                          : conditionId === "seminovo"
                            ? "bg-primary/20 text-primary border-primary/30"
                            : "bg-white/20 text-white border-white/30",
                      )}
                    >
                      <Package className="h-2.5 w-2.5" />
                      {conditionLabel}
                    </span>
                  )}
                  <h1 className="text-lg sm:text-2xl md:text-3xl font-bold text-white drop-shadow-lg leading-tight">
                    {classificado.titulo}
                  </h1>
                </div>
                <span className="text-xl sm:text-3xl font-bold text-primary drop-shadow-lg shrink-0">
                  {classificado.preco != null
                    ? formatBrlNoCents(classificado.preco)
                    : "Sob consulta"}
                </span>
              </div>
            </div>
          </div>

          {/* Thumbnails */}
          {hasMultiplePhotos && (
            <div className="flex gap-1.5 p-3 overflow-x-auto scrollbar-hide bg-card border-b border-border">
              {photos.map((foto, i) => (
                <button
                  key={i}
                  onClick={() => setImgIdx(i)}
                  className={cn(
                    "shrink-0 w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden border-2 transition-all",
                    i === imgIdx
                      ? "border-primary ring-1 ring-primary/30"
                      : "border-transparent opacity-60 hover:opacity-100",
                  )}
                >
                  <img
                    src={foto}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* -- Content ------------------------------------- */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* -- Left Column: Item Info ------------------ */}
          <div className="lg:col-span-2 space-y-5">
            {/* Meta chips */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-wrap items-center gap-2"
            >
              <MetaChip icon={Tag} text={classificado.categoria} />
              <MetaChip
                icon={MapPin}
                text={classificado.bairro || "Não informado"}
              />
              <MetaChip icon={Clock} text={timeAgo} />
            </motion.div>

            {isOwner && (
              <ClassifiedStatusOwnerPanel
                status={classificado.status}
                isPending={statusMutation.isPending}
                onStatusChange={(nextStatus) =>
                  statusMutation.mutate(nextStatus)
                }
              />
            )}

            {/* Mobile: Seller + CTA (appears above description on mobile) */}
            <div className="lg:hidden">
              <SellerCard
                vendedor={classificado.vendedor}
                onWhatsApp={handleWhatsApp}
                hasWhatsApp={sellerHasValidWhatsApp}
                onChat={showInternalChat ? handleChat : undefined}
                isChatLoading={startingChat}
                activeAdsCount={sellerAds.length + 1}
              />
            </div>

            {/* Description */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="bg-card border border-border rounded-2xl p-5"
            >
              <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-1.5">
                Descrição
              </h2>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {classificado.descricao}
              </p>
            </motion.div>

            {/* Details grid */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3"
            >
              <DetailBox label="Categoria" value={categoryLabel} />
              <DetailBox
                label="Condição"
                value={conditionLabel ?? "-"}
              />
              <DetailBox
                label="Localização"
                value={classificado.bairro || "-"}
              />
              <DetailBox
                label="Status"
                value={getClassifiedStatusLabel(classificado.status)}
              />
              <DetailBox label="Publicado" value={timeAgo} />
            </motion.div>

            {/* Safety tips (mobile) */}
            <div className="lg:hidden">
              <SafetyTips />
            </div>
          </div>

          {/* -- Right Column: Seller + Safety (desktop) */}
          <div className="hidden lg:block space-y-5">
            <div className="sticky top-20">
              <SellerCard
                vendedor={classificado.vendedor}
                onWhatsApp={handleWhatsApp}
                hasWhatsApp={sellerHasValidWhatsApp}
                onChat={showInternalChat ? handleChat : undefined}
                isChatLoading={startingChat}
                activeAdsCount={sellerAds.length + 1}
              />
              <div className="mt-4">
                <SafetyTips />
              </div>
              <button
                onClick={handleOpenReport}
                className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors"
              >
                <Flag className="h-3 w-3" />
                Denunciar anúncio
              </button>
            </div>
          </div>
        </div>

        <ClassifiedCommentsSection
          classifiedId={id!}
          sellerProfileId={classificado?.vendedor?.id ?? null}
        />

        {/* -- Seller's other ads ------------------------ */}
        {sellerAdsError && sellerAds.length === 0 ? (
          <div className="mt-10 text-center" role="alert">
            <p className="font-semibold">
              Não foi possível carregar os outros anúncios do vendedor
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => void refetchSellerAds()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : null}
        {sellerAds.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mt-10"
          >
            <h2 className="text-base sm:text-lg font-bold text-foreground mb-3 flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              Mais de {classificado.vendedor?.nome || "este vendedor"}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {sellerAds.slice(0, 4).map((ad, i) => (
                <MiniAdCard
                  key={ad.id}
                  ad={ad}
                  index={i}
                  onClick={() => {
                    const publicUrl = buildAdUrl(ad);
                    if (publicUrl) navigate(publicUrl);
                  }}
                />
              ))}
            </div>
          </motion.section>
        )}

        {/* -- Related ads ------------------------------- */}
        {relacionadosError ? (
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mt-10"
            role="alert"
          >
            <h2 className="text-base sm:text-lg font-bold text-foreground mb-3">
              Anúncios Relacionados
            </h2>
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Não foi possível carregar os anúncios relacionados.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refetchRelacionados()}
              >
                Tentar novamente
              </Button>
            </div>
          </motion.section>
        ) : (
          anunciosRelacionados.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mt-10"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base sm:text-lg font-bold text-foreground">
                Anúncios Relacionados
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(appUrls.classifieds.list)}
                className="text-primary text-xs"
              >
                Ver todos <ExternalLink className="h-3 w-3 ml-1" />
              </Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {anunciosRelacionados.map((ad, i) => (
                <MiniAdCard
                  key={ad.id}
                  ad={ad}
                  index={i}
                  onClick={() => {
                    const publicUrl = buildAdUrl(ad);
                    if (publicUrl) navigate(publicUrl);
                  }}
                />
              ))}
            </div>
          </motion.section>
          )
        )}

        {/* -- Report link (mobile) ---------------------- */}
        <div className="lg:hidden mt-8 pt-4 border-t border-border text-center">
          <button
            onClick={handleOpenReport}
            className="text-xs text-muted-foreground hover:text-destructive font-medium inline-flex items-center gap-1"
          >
            <Flag className="h-3 w-3" />
            Denunciar este anúncio
          </button>
        </div>
      </main>

      <ReportReasonDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        contentLabel="anuncio"
        reasonOptions={CLASSIFIED_REPORT_REASON_OPTIONS}
        maxDetailsLength={1000}
        onSubmit={handleReport}
      />

      {/* -- Gallery Modal ------------------------------- */}
      <AnimatePresence>
        {galleryOpen && currentPhotoUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center"
            role="dialog"
            aria-modal="true"
            aria-label="Galeria de fotos do anúncio"
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" && hasMultiplePhotos) {
                event.preventDefault();
                prevImg();
              } else if (event.key === "ArrowRight" && hasMultiplePhotos) {
                event.preventDefault();
                nextImg();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setGalleryOpen(false);
              }
            }}
            onClick={() => setGalleryOpen(false)}
          >
            <button
              autoFocus
              aria-label="Fechar galeria de fotos"
              onClick={() => setGalleryOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-10"
            >
              <X className="h-5 w-5" />
            </button>

            <div
              className="relative w-full max-w-5xl px-3 sm:px-10"
              onClick={(e) => e.stopPropagation()}
            >
              <motion.img
                key={imgIdx}
                initial={{ opacity: 0.5, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                src={currentPhotoUrl}
                alt={classificado.titulo}
                onTouchStart={(event) => {
                  const touch = event.changedTouches[0];
                  if (touch) event.currentTarget.dataset.swipeStartX = String(touch.clientX);
                }}
                onTouchEnd={(event) => {
                  const startX = event.currentTarget.dataset.swipeStartX;
                  delete event.currentTarget.dataset.swipeStartX;
                  const endX = event.changedTouches[0]?.clientX;
                  if (!hasMultiplePhotos || startX === undefined || endX === undefined) return;
                  const displacement = endX - Number(startX);
                  if (Math.abs(displacement) < 48) return;
                  if (displacement < 0) nextImg();
                  else prevImg();
                }}
                className="w-full h-auto max-h-[calc(100dvh-8rem)] object-contain rounded-lg touch-pan-y"
              />
              {hasMultiplePhotos && (
                <>
                  <button
                    aria-label="Foto anterior"
                    onClick={prevImg}
                    className="absolute left-1 sm:left-6 top-1/2 -translate-y-1/2 bg-white/10 backdrop-blur-sm p-2 sm:p-3 rounded-full hover:bg-white/20 text-white transition-colors"
                  >
                    <ChevronLeft className="h-6 w-6" />
                  </button>
                  <button
                    aria-label="Próxima foto"
                    onClick={nextImg}
                    className="absolute right-1 sm:right-6 top-1/2 -translate-y-1/2 bg-white/10 backdrop-blur-sm p-2 sm:p-3 rounded-full hover:bg-white/20 text-white transition-colors"
                  >
                    <ChevronRight className="h-6 w-6" />
                  </button>
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-white/10 backdrop-blur-sm px-4 py-2 rounded-full text-white text-sm font-semibold">
                    {imgIdx + 1} / {photos.length}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
