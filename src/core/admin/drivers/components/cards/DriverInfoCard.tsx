/**
 * DriverInfoCard
 *
 * Card com informações do motorista (usado em dialogs)
 */

import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { MapPin, CarFront, FileText } from "lucide-react";
import type { DriverInfoCardProps } from "../../sections/types";
import { getDriverInitials } from "../../utils";
import { resolveDriverLicenseExpiryState } from "@/core/mobility/utils/driverRegistration";

/**
 * Validade da CNH na revisão: o estado vem da SSOT operacional
 * (resolveDriverLicenseExpiryState) — vencida/ausente/ilegível nunca
 * aparece como data comum. Data-only é lida no fuso local, sem o
 * deslocamento de um dia do parse UTC de `new Date("YYYY-MM-DD")`.
 */
function formatLicenseExpiry(value: string | null | undefined): {
  label: string;
  blocked: boolean;
} {
  const state = resolveDriverLicenseExpiryState(value);
  if (state === "missing") return { label: "Não informada", blocked: true };
  if (state === "invalid") return { label: "Data inválida", blocked: true };

  const [year, month, day] = (value as string).trim().split("-");
  const formatted = `${day}/${month}/${year}`;
  return state === "expired"
    ? { label: `Vencida em ${formatted}`, blocked: true }
    : { label: formatted, blocked: false };
}

function present(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function DriverInfoCard({ driver }: DriverInfoCardProps) {
  const licenseExpiry = formatLicenseExpiry(driver.license_expiry);
  return (
    <div className="space-y-5">
      {/* Driver Info */}
      <div className="flex items-center gap-4 p-4 rounded-lg bg-secondary/50">
        <Avatar className="h-16 w-16">
          <AvatarImage src={driver.avatar_url ?? undefined} />
          <AvatarFallback className="text-xl">
            {getDriverInitials(driver.name)}
          </AvatarFallback>
        </Avatar>
        <div>
          <h3 className="font-semibold text-lg">{driver.name}</h3>
          <p className="text-sm text-muted-foreground flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" />
            {present(driver.neighborhood) ?? "N/A"}, {present(driver.city) ?? "N/A"}
          </p>
        </div>
      </div>

      {/* Vehicle Details */}
      <div>
        <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <CarFront className="h-4 w-4" /> Veículo
        </h4>
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Modelo</p>
            <p className="font-medium">
              {present(driver.vehicle_model) ?? "Modelo não informado"}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Placa</p>
            <p className="font-medium">{present(driver.vehicle_plate) ?? "N/A"}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Ano</p>
            <p className="font-medium">{driver.vehicle_year ?? "N/A"}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Presença</p>
            <p className="font-medium">
              {driver.is_online ? "Online" : "Offline"}
            </p>
          </div>
        </div>
      </div>

      {/* CNH */}
      <div>
        <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <FileText className="h-4 w-4" /> CNH
        </h4>
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Número</p>
            <p className="font-medium">{present(driver.license_number) ?? "Não informado"}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Categoria</p>
            <p className="font-medium">{present(driver.license_category) ?? "Não informada"}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">UF</p>
            <p className="font-medium">{present(driver.license_state) ?? "Não informada"}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50">
            <p className="text-xs text-muted-foreground">Validade</p>
            <p
              className={
                licenseExpiry.blocked
                  ? "font-medium text-destructive"
                  : "font-medium"
              }
            >
              {licenseExpiry.label}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
