import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { PassengerTrustBadge } from "@/shared/components/badges/PassengerTrustBadge";
import { Star, Users, Car } from "lucide-react";
import { toast } from "sonner";
import { logger } from "@/shared/utils/logger";
import { profileService } from "@/core/profiles/services/ProfileService"; // ✅ SSOT - Usa instância do ProfileService
import { adminMobilityRuntimeService } from "@/core/admin/services/AdminMobilityRuntimeService";

type TopPassenger = Awaited<ReturnType<typeof profileService.getTopPassengers>>[number];
interface TopDriver {
  id: string;
  name: string | null;
  total_rides: number;
  rating: number | null;
  profile?: { avatar_url?: string | null } | null;
}

function mapTopDriver(value: unknown): TopDriver | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string") return null;
  return {
    id: row.id,
    name: typeof row.name === "string" ? row.name : null,
    total_rides: typeof row.total_rides === "number" ? row.total_rides : 0,
    rating: typeof row.rating === "number" ? row.rating : null,
    profile:
      row.profile && typeof row.profile === "object"
        ? (row.profile as { avatar_url?: string | null })
        : null,
  };
}

export function ReputationRankings() {
  const [topPassengers, setTopPassengers] = useState<TopPassenger[]>([]);
  const [topDrivers, setTopDrivers] = useState<TopDriver[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    loadRankings();
  }, []);

  async function loadRankings() {
    try {
      // ✅ SSOT - Usar profileService (instância) para top passageiros
      const passengers = await profileService.getTopPassengers({
        minRides: 1,
        limit: 10,
      });

      setTopPassengers(passengers || []);

      // ✅ SSOT - Usar MobilityService para top motoristas
      const driversRaw = await adminMobilityRuntimeService.getTopDrivers({
        minRides: 1,
        limit: 10,
      });
      const drivers = (driversRaw ?? [])
        .map(mapTopDriver)
        .filter((driver): driver is TopDriver => Boolean(driver));
      setTopDrivers(drivers);
      setLoadError(false);
    } catch (error) {
      logger.error("Error loading rankings:", error);
      setLoadError(true);
      toast.error("Erro ao carregar rankings");
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <div className="text-center p-8">Carregando...</div>;
  }

  if (loadError) {
    return (
      <div className="text-center p-8 space-y-3">
        <p className="text-sm text-destructive">
          Não foi possível carregar os rankings.
        </p>
        <Button variant="outline" size="sm" onClick={() => void loadRankings()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Top Passageiros */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-500" />
            Top 10 Passageiros
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {topPassengers.map((passenger, index) => (
              <div
                key={passenger.id}
                className="flex items-center gap-3 p-3 rounded-lg hover:bg-secondary/50"
              >
                <div className="text-lg font-bold text-muted-foreground w-6">
                  #{index + 1}
                </div>
                <Avatar>
                  <AvatarImage src={passenger.avatar_url} />
                  <AvatarFallback>{passenger.name?.charAt(0)}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <p className="font-medium">{passenger.name}</p>
                  <PassengerTrustBadge
                    trustLevel={passenger.passenger_trust_level}
                    rating={passenger.passenger_rating}
                    totalRides={passenger.passenger_completed_rides}
                  />
                </div>
                <div className="text-right">
                  <div className="flex items-center gap-1 text-yellow-500">
                    <Star className="h-4 w-4 fill-yellow-500" />
                    <span className="font-bold">
                      {passenger.passenger_rating?.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Top Motoristas */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Car className="h-5 w-5 text-green-500" />
            Top 10 Motoristas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {topDrivers.map((driver, index) => (
              <div
                key={driver.id}
                className="flex items-center gap-3 p-3 rounded-lg hover:bg-secondary/50"
              >
                <div className="text-lg font-bold text-muted-foreground w-6">
                  #{index + 1}
                </div>
                <Avatar>
                  <AvatarImage src={driver.profile?.avatar_url} />
                  <AvatarFallback>{driver.name?.charAt(0)}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <p className="font-medium">{driver.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {driver.total_rides} corridas
                  </p>
                </div>
                <div className="text-right">
                  <div className="flex items-center gap-1 text-yellow-500">
                    <Star className="h-4 w-4 fill-yellow-500" />
                    <span className="font-bold">
                      {driver.rating?.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

