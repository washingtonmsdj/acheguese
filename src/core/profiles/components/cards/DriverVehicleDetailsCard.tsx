import { MobilityDetailRow } from "./MobilityDetailRow";
import { MIN_VEHICLE_YEAR } from "@/shared/constants/vehicle";

interface DriverDataRecord {
  vehicle_model: string | null;
  vehicle_plate: string | null;
  vehicle_year: number | null;
  vehicle_color: string | null;
}

interface DriverVehicleDetailsCardProps {
  readonly driverSnapshot: DriverDataRecord | null | undefined;
}

const NOT_INFORMED = "Não informado";

// Mesmo contrato de `DriverProfileSchema` (mobilitySchemas): ano inteiro
// entre 1990 e o ano seguinte. Fora disso é dado não provado, não fato —
// o snapshot chega ao cartão com cast (`snapshot as never` no layout) e
// `driverDataRecord` só prova finitude, então NaN/fracionário/negativo/
// ano absurdo chegariam à tela como se fossem o veículo registrado.

function formatOptionalText(value: unknown): string {
  if (typeof value !== "string") return NOT_INFORMED;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : NOT_INFORMED;
}

function formatVehicleYear(value: unknown): string {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return NOT_INFORMED;
  }
  const maxVehicleYear = new Date().getFullYear() + 1;
  if (value < MIN_VEHICLE_YEAR || value > maxVehicleYear) {
    return NOT_INFORMED;
  }
  return String(value);
}

export function DriverVehicleDetailsCard({
  driverSnapshot,
}: DriverVehicleDetailsCardProps) {
  if (
    driverSnapshot === null ||
    driverSnapshot === undefined ||
    typeof driverSnapshot !== "object"
  ) {
    return (
      <div className="rounded-2xl border border-border bg-background p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Veiculo registrado
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Dados do veículo indisponíveis.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-background p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        Veiculo registrado
      </p>
      <div className="mt-3 space-y-2">
        <MobilityDetailRow
          label="Modelo"
          value={formatOptionalText(driverSnapshot.vehicle_model)}
        />
        <MobilityDetailRow
          label="Placa"
          value={formatOptionalText(driverSnapshot.vehicle_plate)}
        />
        <MobilityDetailRow
          label="Ano"
          value={formatVehicleYear(driverSnapshot.vehicle_year)}
        />
        <MobilityDetailRow
          label="Cor"
          value={formatOptionalText(driverSnapshot.vehicle_color)}
        />
      </div>
    </div>
  );
}
