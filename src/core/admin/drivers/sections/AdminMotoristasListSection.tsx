/**
 * AdminMotoristasListSection
 *
 * Lista de motoristas (admin). Cada card carrega ações de moderação
 * (revisar/suspender/reativar), então identidade é pré-condição: linha sem
 * id string não-vazio não monta card, e id duplicado (após trim) monta uma
 * única vez — duplicar o card duplicaria a superfície de ação sobre o mesmo
 * motorista. Registro descartado nunca é silencioso: alerta honesto avisa.
 * Lista fora do contrato é erro (role="alert"), não vazio; vazio provado
 * continua vazio (quem decide o estado vazio é a página).
 */

import { TooltipProvider } from "@/shared/components/ui/tooltip";
import type {
  AdminMotoristasListSectionProps,
  DriverRequest,
} from "./types";
import { DriverCard } from "../components/cards";

function provenDrivers(drivers: unknown): {
  rows: DriverRequest[];
  dropped: number;
  invalid: boolean;
} {
  if (!Array.isArray(drivers)) return { rows: [], dropped: 0, invalid: true };
  const seen = new Set<string>();
  const rows: DriverRequest[] = [];
  let dropped = 0;
  for (const driver of drivers as unknown[]) {
    const id =
      driver && typeof driver === "object"
        ? (driver as Record<string, unknown>).id
        : null;
    const key = typeof id === "string" ? id.trim() : "";
    if (!key || seen.has(key)) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    rows.push(driver as DriverRequest);
  }
  return { rows, dropped, invalid: false };
}

export function AdminMotoristasListSection({
  drivers,
  actions,
}: AdminMotoristasListSectionProps) {
  const { rows, dropped, invalid } = provenDrivers(drivers);

  return (
    <TooltipProvider>
      <div className="grid gap-4">
        {invalid || dropped > 0 ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {invalid
              ? "Lista de motoristas indisponível: os registros recebidos estão fora do formato esperado."
              : "Alguns registros de motoristas estavam duplicados ou sem identificação e não foram exibidos."}
          </p>
        ) : null}
        {rows.map((driver) => (
          <DriverCard key={driver.id.trim()} driver={driver} actions={actions} />
        ))}
      </div>
    </TooltipProvider>
  );
}
