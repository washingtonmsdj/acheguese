import type { MobilityRide } from "@/core/mobility/types/ride";
import { getDriverRideActionAvailability } from "@/core/mobility/core/DriverRideActionPolicy";
import { isPreAcceptRideStatus } from "@/core/mobility/core/RideLifecycleStatus";
import { DriverPassengerRideProgression } from "./DriverPassengerRideProgression";
import { DriverRidesList } from "./DriverRidesList";

interface CanonicalDriverRidesListProps {
  rides: MobilityRide[];
  type: "available" | "accepted" | "history";
  onAccept?: (id: string) => void;
  onStartPickupRoute?: (id: string) => Promise<boolean> | boolean | void;
  onConfirmBoarding?: (
    id: string,
    pin?: string,
  ) => Promise<boolean> | boolean | void;
  onStart?: (id: string) => void;
  onComplete?: (id: string, ride?: MobilityRide) => void;
  onCancel?: (id: string) => void;
  loading: boolean;
  isSuspended?: boolean;
}

function hasProvenId(ride: MobilityRide): boolean {
  return typeof ride?.id === "string" && ride.id.trim() !== "";
}

/**
 * Lifecycle-safe adapter around the existing DriverRidesList presentation.
 *
 * DriverRidesList predates the canonical RideStateMachine and still contains
 * presentation-level compatibility checks. This adapter is the action
 * authority: callbacks are only exposed when the canonical lifecycle permits
 * the transition. One ride is rendered at a time so policy is evaluated per
 * row without changing the existing card layout.
 *
 * Accept is an action like any other (onda335b): it is only exposed for a
 * proven pre-accept offer (`isPreAcceptRideStatus`, the SSOT in
 * RideLifecycleStatus) with a proven id, and never while the driver is
 * suspended. Before, the whole "available"/"history" list was delegated with
 * the raw callbacks, so a completed/cancelled/in-progress row — or any row
 * shown to a suspended driver — still rendered "Aceitar Corrida", and
 * history/loading rows carried start/complete/cancel callbacks.
 *
 * Passenger progression controls live here rather than inside the legacy card:
 * driver_accepted -> driver_arriving -> passenger_boarded -> in_progress.
 */
export function CanonicalDriverRidesList({
  rides,
  type,
  onAccept,
  onStartPickupRoute,
  onConfirmBoarding,
  onStart,
  onComplete,
  onCancel,
  loading,
  isSuspended,
}: CanonicalDriverRidesListProps) {
  if (loading || rides.length === 0) {
    return (
      <DriverRidesList
        rides={rides}
        type={type}
        loading={loading}
        isSuspended={isSuspended}
      />
    );
  }

  // Uma corrida, um card: id duplicado (realtime + refetch) não pode gerar
  // dois botões de ação para a mesma corrida.
  const seen = new Set<string>();
  const uniqueRides = rides.filter((ride) => {
    if (!hasProvenId(ride)) return true;
    if (seen.has(ride.id)) return false;
    seen.add(ride.id);
    return true;
  });

  return (
    <div className="space-y-2">
      {uniqueRides.map((ride, index) => {
        const provenId = hasProvenId(ride);
        const actions = getDriverRideActionAvailability(ride?.status);
        const canAccept =
          type === "available" &&
          provenId &&
          !isSuspended &&
          isPreAcceptRideStatus(ride.status);
        const canActOnAccepted = type === "accepted" && provenId;

        return (
          <div key={provenId ? ride.id : `sem-id-${index}`}>
            {type === "accepted" && (
              <DriverPassengerRideProgression
                rideId={ride.id}
                status={ride.status}
                onStartPickupRoute={
                  canActOnAccepted && actions.canStartPickupRoute
                    ? onStartPickupRoute
                    : undefined
                }
                onConfirmBoarding={
                  canActOnAccepted && actions.canConfirmBoarding
                    ? onConfirmBoarding
                    : undefined
                }
              />
            )}
            <DriverRidesList
              rides={[ride]}
              type={type}
              onAccept={canAccept ? onAccept : undefined}
              onStart={
                canActOnAccepted && actions.canStart ? onStart : undefined
              }
              onComplete={
                canActOnAccepted && actions.canComplete ? onComplete : undefined
              }
              onCancel={
                canActOnAccepted && actions.canCancel ? onCancel : undefined
              }
              loading={false}
              isSuspended={isSuspended}
            />
          </div>
        );
      })}
    </div>
  );
}
