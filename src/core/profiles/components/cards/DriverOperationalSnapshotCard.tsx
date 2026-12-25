import { Badge } from "@/shared/components/ui/badge";
import { MobilityMetricCard } from "./MobilityMetricCard";

interface DriverDataRecord {
  is_online: boolean | null;
  is_available: boolean | null;
  is_verified: boolean | null;
  rating: number | null;
  total_rides: number | null;
  total_rides_completed: number | null;
  total_rides_cancelled: number | null;
  acceptance_rate: number | null;
  cancellation_rate: number | null;
}

interface DriverOperationalSnapshotCardProps {
  readonly driverDisplayName: string;
  readonly driverSnapshot: DriverDataRecord;
}

const UNKNOWN = "Não informado";

function provenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function formatPercent(value: unknown): string {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  ) {
    return UNKNOWN;
  }
  return `${Math.round(value)}%`;
}

function formatRating(value: unknown): string {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 5
  ) {
    return UNKNOWN;
  }
  return value.toFixed(1);
}

export function DriverOperationalSnapshotCard({
  driverDisplayName,
  driverSnapshot,
}: DriverOperationalSnapshotCardProps) {
  if (
    !driverSnapshot ||
    typeof driverSnapshot !== "object" ||
    Array.isArray(driverSnapshot)
  ) {
    return (
      <div className="rounded-2xl border border-border bg-background p-4 text-sm text-muted-foreground">
        Dados operacionais indisponíveis
      </div>
    );
  }

  const displayName =
    typeof driverDisplayName === "string" && driverDisplayName.trim().length > 0
      ? driverDisplayName.trim()
      : "Perfil operacional";

  // Presença/disponibilidade anuláveis: null é desconhecido, não offline.
  // Só o booleano literal afirma; "false" (string truthy) não afirma nada.
  const presenceLabel =
    driverSnapshot.is_online === true
      ? "Online"
      : driverSnapshot.is_online === false
        ? "Offline"
        : "Presença não informada";
  const availabilityLabel =
    driverSnapshot.is_available === true
      ? "Disponível"
      : driverSnapshot.is_available === false
        ? "Indisponível"
        : "Disponibilidade não informada";

  const total = provenCount(driverSnapshot.total_rides);
  const completed = provenCount(driverSnapshot.total_rides_completed);
  const cancelled = provenCount(driverSnapshot.total_rides_cancelled);
  // Concluídas + canceladas não podem passar do total: conjunto
  // inconsistente não afirma nenhuma das três contagens.
  const countsConsistent =
    total === null ||
    ((completed === null || completed <= total) &&
      (cancelled === null || cancelled <= total) &&
      (completed === null || cancelled === null || completed + cancelled <= total));
  const formatCount = (value: number | null): string =>
    countsConsistent && value !== null ? String(value) : UNKNOWN;

  return (
    <div className="rounded-2xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-foreground">{displayName}</h3>
        <Badge
          variant={driverSnapshot.is_online === true ? "default" : "secondary"}
          className="text-[10px]"
        >
          {presenceLabel}
        </Badge>
        <Badge variant="outline" className="text-[10px]">
          {availabilityLabel}
        </Badge>
        {driverSnapshot.is_verified === true ? (
          <Badge variant="outline" className="text-[10px]">
            Verificado
          </Badge>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MobilityMetricCard
          label="Avaliação"
          value={formatRating(driverSnapshot.rating)}
        />
        <MobilityMetricCard
          label="Corridas totais"
          value={formatCount(total)}
        />
        <MobilityMetricCard
          label="Concluídas"
          value={formatCount(completed)}
        />
        <MobilityMetricCard
          label="Canceladas"
          value={formatCount(cancelled)}
        />
        <MobilityMetricCard
          label="Aceitação"
          value={formatPercent(driverSnapshot.acceptance_rate)}
        />
        <MobilityMetricCard
          label="Cancelamento"
          value={formatPercent(driverSnapshot.cancellation_rate)}
        />
      </div>
    </div>
  );
}
