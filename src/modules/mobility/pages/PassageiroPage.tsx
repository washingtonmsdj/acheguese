/**
 * Painel do Passageiro - mobile-first
 */

import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  isOpenRideStatus,
  isPreAcceptRideStatus,
} from "@/core/mobility/core/RideLifecycleStatus";
import { PASSENGER_PAGE_LABELS } from "@/core/mobility/constants/passengerPageLabels";
import type { RideRequest } from "@/core/mobility/types";
import { useMobilidade } from "@/modules/mobility/hooks/useMobilidade";
import { useMobilityUrls } from "@/core/mobility/hooks/useMobilityUrls";
import { RIDE_STATUS } from "@/shared/types/constants";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/cn";
import { AnimatePresence, motion } from "framer-motion";
import { MOTION_DURATION_S, MOTION_EXPRESSIVE_DURATION_S } from '@/shared/constants/motion';
import {
  ArrowLeft,
  Car,
  CheckCircle2,
  ChevronRight,
  History,
  Navigation,
  Package,
  Plus,
  Shield,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CreateDeliveryModal } from "../components/CreateDeliveryModal";
import { CreateRideModal } from "../components/CreateRideModal";
import { EmergencyButton } from "../components/EmergencyButton";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { MobilityOperationalSeo } from "../components/MobilityOperationalSeo";
import { ErrorState } from "../components/ErrorState";
import {
  MobilityScope,
  RideRibbon,
} from "../components/identity";
import { useQuoteConfirmation } from "../hooks/useQuoteConfirmation";
import { RideHistoryUnified } from "../components/RideHistoryUnified";
import { CancelRideDialog } from "../components/driver/CancelRideDialog";
import { ActiveRideCard } from "../components/passenger/ActiveRideCard";
import { RateDriverModal } from "../components/passenger/RateDriverModal";
import { RideCompletionConfirmation } from "../components/passenger/RideCompletionConfirmation";

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_EXPRESSIVE_DURATION_S.standard, ease: "easeOut" as const },
  },
};

const stagger = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

/** `/mobilidade/passageiro?pedido=ir|enviar` abre direto o pedido. */
const PASSENGER_ORDER_PARAM = "pedido";

function isDeliveryRide(ride: RideRequest): boolean {
  return (
    ride.ride_mode === "motoboy" ||
    ride.type === "entrega" ||
    ride.type === "delivery"
  );
}

type ActiveTab = "ativas" | "historico" | "seguranca";

export default function PassageiroPage() {
  const navigate = useNavigate();
  const mobilityUrls = useMobilityUrls();
  const {
    myRides,
    createRide,
    cancelRide,
    rateRide,
    confirmRideCompletion,
    reportRideProblem,
    error,
    refetch,
    passengerRating = 0,
    passengerRatingError,
  } = useMobilidade({ realtimeEnabled: true });
  const [searchParams] = useSearchParams();
  const requestedOrder = searchParams.get(PASSENGER_ORDER_PARAM);
  const [isCreateOpen, setIsCreateOpen] = useState(requestedOrder === "ir");
  const [isDeliveryCreateOpen, setIsDeliveryCreateOpen] = useState(
    requestedOrder === "enviar",
  );
  const { confirmQuote, quoteDialog } = useQuoteConfirmation("carro");
  const [ratingRide, setRatingRide] = useState<RideRequest | null>(null);
  const [confirmationRide, setConfirmationRide] = useState<RideRequest | null>(
    null,
  );
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [rideToCancel, setRideToCancel] = useState<RideRequest | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("ativas");

  const activeRides = myRides.filter((ride) => isOpenRideStatus(ride.status));

  useEffect(() => {
    if (activeRides.length > 0) {
      setActiveTab("ativas");
    }
  }, [activeRides.length]);

  const completedRides = myRides.filter(
    (ride) => ride.status === RIDE_STATUS.COMPLETED,
  );
  const needsRating = completedRides.filter((ride) => ride.rating == null);
  const needsConfirmation = completedRides.filter(
    (ride) => !ride.passenger_confirmed,
  );
  const pendingConfirmationRide = needsConfirmation[0] ?? null;

  useEffect(() => {
    if (pendingConfirmationRide && !confirmationRide) {
      setConfirmationRide(pendingConfirmationRide);
    }
  }, [confirmationRide, pendingConfirmationRide]);

  const handleOpenCancelDialog = (ride: RideRequest) => {
    setRideToCancel(ride);
    setCancelDialogOpen(true);
  };

  const handleCancelRide = async (
    rideId: string,
    reason: string,
  ): Promise<boolean> => {
    // Identidade provada + sucesso provado: divergência/falha resolve
    // `false` e o diálogo permanece aberto com o motivo para retentar.
    if (!rideToCancel || rideToCancel.id !== rideId) return false;
    const success = await cancelRide(rideId, reason);
    if (success) {
      setCancelDialogOpen(false);
      setRideToCancel(null);
    }
    return success;
  };

  if (error) {
    return (
      <ErrorBoundary onReset={() => window.location.reload()}>
        <MobilityOperationalSeo />
        <div className="bg-background">
          <div className="sticky top-0 z-50 border-b bg-card/95 backdrop-blur-xl border-border">
            <div className="max-w-lg mx-auto h-14 px-4 flex items-center gap-3">
              <button
                onClick={() => navigate(mobilityUrls.home)}
                className="p-2 -ml-2 rounded-xl text-muted-foreground hover:text-foreground transition-colors"
                aria-label={PASSENGER_PAGE_LABELS.BUTTON_BACK}
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h1 className="text-sm font-bold text-foreground">
                {PASSENGER_PAGE_LABELS.ERROR_TITLE}
              </h1>
            </div>
          </div>
          <div className="max-w-lg mx-auto px-4 py-8">
            <ErrorState
              error={
                error
                  ? new Error(error)
                  : new Error(PASSENGER_PAGE_LABELS.ERROR_UNKNOWN)
              }
              onRetry={() => refetch()}
              title={PASSENGER_PAGE_LABELS.ERROR_TITLE}
              description={PASSENGER_PAGE_LABELS.ERROR_DESCRIPTION}
            />
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  const tabs: {
    id: ActiveTab;
    label: string;
    icon: LucideIcon;
    count?: number;
  }[] = [
    {
      id: "ativas",
      label: PASSENGER_PAGE_LABELS.TAB_ACTIVE,
      icon: Navigation,
      count: activeRides.length || undefined,
    },
    {
      id: "historico",
      label: PASSENGER_PAGE_LABELS.TAB_HISTORY,
      icon: History,
    },
    {
      id: "seguranca",
      label: PASSENGER_PAGE_LABELS.TAB_SECURITY,
      icon: Shield,
    },
  ];

  return (
    <ErrorBoundary onReset={() => window.location.reload()}>
      <MobilityOperationalSeo />
      <MobilityScope service="carro" className="bg-background">
        <div className="sticky top-0 z-50 bg-card/80 backdrop-blur-2xl border-b border-border">
          <div className="max-w-lg mx-auto h-14 px-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate(mobilityUrls.home)}
                className="p-2 -ml-2 rounded-xl text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Voltar"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-foreground">
                  {PASSENGER_PAGE_LABELS.HEADER_TITLE}
                </h1>
              </div>
            </div>
          </div>
        </div>

        <motion.div
          className="max-w-lg mx-auto px-4 pt-5 pb-4"
          variants={stagger}
          initial="hidden"
          animate="visible"
        >
          <motion.div variants={fadeUp} className="mb-6">
            <h2 className="text-lg font-semibold text-foreground">
              {PASSENGER_PAGE_LABELS.ORDER_TITLE}
            </h2>
            <div className="mt-2 divide-y divide-border">
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="flex min-h-16 w-full items-center gap-4 text-left"
              >
                <Car className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-medium text-foreground">
                    {PASSENGER_PAGE_LABELS.ORDER_RIDE}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {PASSENGER_PAGE_LABELS.ORDER_RIDE_HINT}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
              <MobilityScope service="entrega">
                <button
                  type="button"
                  onClick={() => setIsDeliveryCreateOpen(true)}
                  className="flex min-h-16 w-full items-center gap-4 text-left"
                >
                  <Package className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium text-foreground">
                      {PASSENGER_PAGE_LABELS.ORDER_DELIVERY}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {PASSENGER_PAGE_LABELS.ORDER_DELIVERY_HINT}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </MobilityScope>
            </div>
          </motion.div>

          {needsRating.length > 0 && (
            <motion.div variants={fadeUp}>
              <button
                onClick={() => setRatingRide(needsRating[0])}
                className="w-full mb-5 p-4 rounded-2xl bg-gradient-to-r from-warning/10 to-warning/5 border border-warning/20 flex items-center gap-3 text-left hover:border-warning/40 transition-all active:scale-[0.99]"
              >
                <div className="w-10 h-10 rounded-xl bg-warning/15 flex items-center justify-center flex-shrink-0">
                  <Star className="h-5 w-5 text-warning fill-warning" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-foreground">
                    {PASSENGER_PAGE_LABELS.RATING_ALERT_TITLE}
                  </p>
                  <p className="text-[0.65rem] text-muted-foreground">
                    {PASSENGER_PAGE_LABELS.RATING_ALERT_SUBTITLE(needsRating.length)}
                  </p>
                </div>
                <div className="flex-shrink-0">
                  <Badge className="bg-warning/20 text-warning border-0 text-[0.6rem] rounded-full">
                    <Sparkles className="h-3 w-3 mr-1" />
                    {PASSENGER_PAGE_LABELS.RATING_ALERT_BADGE}
                  </Badge>
                </div>
              </button>
            </motion.div>
          )}

          <motion.div
            variants={fadeUp}
            className="flex items-center gap-1.5 p-1 rounded-2xl bg-card border border-border mb-5"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all relative",
                  activeTab === tab.id
                    ? "bg-primary/15 text-primary shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
                {tab.count && tab.count > 0 && (
                  <span
                    className={cn(
                      "w-5 h-5 rounded-full text-[0.55rem] flex items-center justify-center font-bold",
                      activeTab === tab.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </motion.div>

          <AnimatePresence mode="wait">
            {activeTab === "ativas" && (
              <motion.div
                key="ativas"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: MOTION_DURATION_S.normal }}
                className="space-y-3"
              >
                {activeRides.length === 0 ? (
                  <div className="border-t border-border pt-5">
                    <h3 className="text-base font-semibold text-foreground">
                      {PASSENGER_PAGE_LABELS.ACTIVE_EMPTY_TITLE}
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {PASSENGER_PAGE_LABELS.ACTIVE_EMPTY_SUBTITLE}
                    </p>
                  </div>
                ) : (
                  activeRides.map((ride) => {
                    const isPreAccept = isPreAcceptRideStatus(ride.status);

                    return (
                      <motion.div
                        key={ride.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-3"
                      >
                        {isPreAccept ? (
                          <MobilityScope
                            service={isDeliveryRide(ride) ? "entrega" : "carro"}
                            className="rounded-2xl border border-border bg-card p-5"
                          >
                            <RideRibbon
                              status={ride.status}
                              kind={isDeliveryRide(ride) ? "entrega" : "corrida"}
                              className="mb-5"
                            />
                            <h3 className="text-lg font-semibold text-foreground">
                              {isDeliveryRide(ride)
                                ? PASSENGER_PAGE_LABELS.SEARCHING_DELIVERY_TITLE
                                : PASSENGER_PAGE_LABELS.SEARCHING_TITLE}
                            </h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {ride.origin || "Origem"}{" "}
                              {PASSENGER_PAGE_LABELS.SEARCHING_ROUTE_SEPARATOR}{" "}
                              {ride.destination || "Destino"}
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {PASSENGER_PAGE_LABELS.SEARCHING_SUBTITLE}
                            </p>
                            <Button
                              variant="outline"
                              onClick={() => handleOpenCancelDialog(ride)}
                              className="mt-4 h-11 w-full rounded-xl"
                            >
                              {PASSENGER_PAGE_LABELS.SEARCHING_CANCEL_BUTTON}
                            </Button>
                          </MobilityScope>
                        ) : (
                          <ActiveRideCard
                            ride={ride}
                            onCancel={(id) => {
                              const activeRide = activeRides.find(
                                (candidate) => candidate.id === id,
                              );
                              if (activeRide) handleOpenCancelDialog(activeRide);
                            }}
                          />
                        )}
                      </motion.div>
                    );
                  })
                )}
              </motion.div>
            )}

            {activeTab === "historico" && (
              <motion.div
                key="historico"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: MOTION_DURATION_S.normal }}
              >
                <RideHistoryUnified
                  variant="compact"
                  onRate={(ride) => setRatingRide(ride)}
                />
              </motion.div>
            )}

            {activeTab === "seguranca" && (
              <motion.div
                key="seguranca"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: MOTION_DURATION_S.normal }}
                className="space-y-3"
              >
                <EmergencyButton ride={activeRides[0]} variant="full" />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        <CreateRideModal
          open={isCreateOpen}
          onOpenChange={setIsCreateOpen}
          onSubmit={async (data) => {
            const ride = (await createRide(data, confirmQuote)) as {
              id?: string;
            } | null;
            if (!ride?.id) return false;
            navigate(mobilityUrls.passageiro.buscando(ride.id));
            return true;
          }}
        />
        {quoteDialog}
        <CreateDeliveryModal
          open={isDeliveryCreateOpen}
          onOpenChange={setIsDeliveryCreateOpen}
          sourceType="passenger"
        />
        <RateDriverModal
          ride={ratingRide}
          onClose={() => setRatingRide(null)}
          onRate={rateRide}
        />
        <RideCompletionConfirmation
          open={Boolean(confirmationRide)}
          onOpenChange={(open) => !open && setConfirmationRide(null)}
          ride={confirmationRide}
          onConfirm={(rideId: string) => confirmRideCompletion(rideId)}
          onReportProblem={(rideId: string, problem: string) =>
            reportRideProblem(rideId, problem)
          }
        />
        <CancelRideDialog
          open={cancelDialogOpen}
          onOpenChange={setCancelDialogOpen}
          rideId={rideToCancel?.id || ""}
          onConfirm={handleCancelRide}
          isDriver={false}
        />
      </MobilityScope>
    </ErrorBoundary>
  );
}
