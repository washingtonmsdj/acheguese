/**
 * Mobility Module - Public API
 *
 * Exports only the public API of the mobility module.
 * Internal implementation details are not exported.
 */

// Components - Main
export { MobilidadeLeftSidebar } from "./components/MobilidadeLeftSidebar";
export { MobilidadeRightSidebar } from "./components/MobilidadeRightSidebar";
export { CreateRideModal } from "./components/CreateRideModal";
export { CreateDeliveryModal } from "./components/CreateDeliveryModal";
export {
  RideRequestCard,
  DriverOfferCard,
  RouteEstimateCard,
} from "./components";
export { RideTrackingMap } from "@/core/mobility/components/RideTrackingMap";
export { ActiveRideWidget } from "./components/ActiveRideWidget";
export { RideHistoryList } from "./components/RideHistoryList";
export { EmergencyButton } from "./components/EmergencyButton";
export { ShareRideButton } from "./components/ShareRideButton";
export { StatusBadge } from "@/core/mobility/components/StatusBadge";
export { StatusTimeline } from "./components/StatusTimeline";

// Components - Driver
export { DriverStatsCard } from "./components/driver/DriverStatsCard";
export { DriverEarningsCard } from "@/core/mobility/components/driver/DriverEarningsCard";
export { DriverRidesList } from "@/core/mobility/components/driver/DriverRidesList";
export { MotoboyDeliveryActions } from "@/core/mobility/components/driver/MotoboyDeliveryActions";

// Components - Passenger
export { ActiveRideCard } from "./components/passenger/ActiveRideCard";
export { PassengerRideHistory } from "./components/passenger/PassengerRideHistory";
export { RateDriverModal } from "./components/passenger/RateDriverModal";

// Components - Chat

// Components - Landing
export { HeroBanner } from "./components/landing/HeroBanner";

// Services
export { rideService } from "@/core/mobility/services/RideService";
export { driverService } from "@/core/mobility/services/DriverService";
export { mobilityService } from "@/core/mobility/services/MobilityRuntimeService";

// Hooks - Rides
export { useActiveRide } from "./hooks/useActiveRide";
export { useRideHistory } from "./hooks/useRideHistory";
export { useDelivery } from "./hooks/useDelivery";
export { useMotoboy } from "./hooks/useMotoboy";
export type { CreateDeliveryData, DeliveryProof } from "./hooks/useDelivery";

// Hooks - Driver
export { useDriverProfile } from "./hooks/useDriverProfile";

// Hooks - Chat
export { useRideChat } from "@/core/mobility/hooks/useRideChat";

// Pages
export { default as MobilidadeLandingPage } from "./pages/MobilidadeLandingPage";
export { default as PassageiroPage } from "./pages/PassageiroPage";
export { default as DriverProfilePage } from "./pages/DriverProfilePage";
export { default as HistoricoPage } from "./pages/HistoricoPage";
export { default as TrackRidePage } from "./pages/TrackRidePage";

// Types
export type { RideRequest } from "@/core/mobility/services/RideService";

export type {
  DriverProfile,
  DriverStats,
  WeeklyEarning,
} from "@/core/mobility/services/DriverService";

export type { RideDispatchContextRow as DriverLocation } from "@/core/mobility/services/mobility.queries";

export type RideStats = {
  totalRides: number;
  completedRides: number;
  cancelledRides: number;
  averageRating: number;
};

export type {
  ChatMessage,
  Conversation,
  CreateMessageData,
} from "@/core/mobility/services/ChatService";

// Schemas
export * from "@/core/mobility/schemas/mobilitySchemas";
