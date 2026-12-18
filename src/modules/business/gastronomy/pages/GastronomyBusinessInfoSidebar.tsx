import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";

import {
  WEEK_DAYS,
  WEEK_DAY_LABELS,
} from "@/core/business/constants/weekDays";
import { getServiceModeLabel } from "@/core/business/constants/serviceModes";
import type { BusinessHours } from "@/core/business/types/Business";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  buildMailtoUrl,
  buildTelUrl,
  buildWhatsAppUrl,
} from "@/shared/utils/contactLinks";
import { cn } from "@/shared/utils/cn";

/**
 * Ponte portal x empresa: nenhum atributo/endereco/horario declarado
 * pela empresa e descartado nesta superficie — perfil gastronomico e
 * campos da empresa (facilidades, especialidades, formas de
 * pagamento, modos de atendimento) aparecem juntos, sem duplicar.
 */
type GastronomyBusinessInfo = {
  phone?: string;
  whatsapp?: string;
  email?: string;
  instagram?: string;
  facebook?: string;
  website?: string;
  fotos?: string[];
  business_address?: string;
  business_city?: string;
  business_state?: string;
  business_zip?: string;
  horario_funcionamento?: BusinessHours;
  facilidades?: string[];
  especialidades?: string[];
  formas_pagamento?: string[];
  modos_atendimento?: string[];
  address?: {
    street?: string | null;
    number?: string | null;
    complement?: string | null;
    postal_code?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  };
  location?: {
    name?: string;
    full_name?: string;
  };
  gastronomy_profile: {
    accepts_reservations: boolean;
    has_parking: boolean;
    has_wifi: boolean;
    has_accessibility: boolean;
    has_kids_area: boolean;
    has_live_music: boolean;
  };
};

type OpeningStatus = {
  isOpen: boolean | null;
  statusText: string;
  dotColor: "green" | "red" | "yellow" | "gray";
};

type BusinessInfoSidebarProps = {
  business: GastronomyBusinessInfo;
  openingStatus: OpeningStatus | null;
  onNavigate: () => void;
};

function normalizeLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function dedupeLabels(labels: Array<string | false | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const label of labels) {
    if (!label) continue;
    const trimmed = label.trim();
    if (!trimmed) continue;
    const key = normalizeLabel(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function GastronomyBusinessInfoSidebar({
  business,
  openingStatus,
  onNavigate,
}: BusinessInfoSidebarProps) {
  const profile = business.gastronomy_profile;
  const hasCoords =
    typeof business.address?.latitude === "number" &&
    typeof business.address?.longitude === "number";
  const hasContact = Boolean(
    business.phone || business.whatsapp || business.email,
  );

  const featureLabels = dedupeLabels([
    profile.accepts_reservations && "Aceita reservas",
    profile.has_parking && "Estacionamento",
    profile.has_wifi && "Wi-Fi",
    profile.has_accessibility && "Acessivel",
    profile.has_kids_area && "Area kids",
    profile.has_live_music && "Musica ao vivo",
    ...(business.facilidades ?? []),
    ...(business.especialidades ?? []),
  ]);
  const paymentLabels = dedupeLabels(business.formas_pagamento ?? []);
  const serviceModeLabels = dedupeLabels(
    (business.modos_atendimento ?? []).map(getServiceModeLabel),
  );

  const streetLine =
    [
      business.address?.street,
      business.address?.number,
      business.address?.complement,
    ]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(", ") || business.business_address?.trim();
  const cityStateLine = [business.business_city, business.business_state]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" - ");
  const postalCode =
    business.address?.postal_code?.trim() || business.business_zip?.trim();
  const locationLine =
    business.location?.full_name?.trim() ||
    business.location?.name?.trim() ||
    cityStateLine;
  const hasAddress = Boolean(streetLine || locationLine || postalCode);

  const scheduleDays = WEEK_DAYS.flatMap((day) => {
    const entry = business.horario_funcionamento?.[day];
    return entry ? [{ day, entry }] : [];
  });

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {hasContact && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 font-semibold text-card-foreground">
            <Phone className="h-4 w-4" />
            Contato
          </h3>

          <div className="space-y-3">
            {business.phone && (
              <a
                href={buildTelUrl(business.phone) ?? undefined}
                className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted/50"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-muted-foreground">Telefone</p>
                  <p className="font-medium text-foreground">{business.phone}</p>
                </div>
              </a>
            )}

            {business.whatsapp && (
              <a
                href={buildWhatsAppUrl(business.whatsapp) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted/50"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success/15">
                  <MessageCircle className="h-4 w-4 text-success" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-muted-foreground">WhatsApp</p>
                  <p className="font-medium text-success">{business.whatsapp}</p>
                </div>
              </a>
            )}

            {business.email && (
              <a
                href={buildMailtoUrl(business.email) ?? undefined}
                className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted/50"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="font-medium text-foreground">{business.email}</p>
                </div>
              </a>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {business.whatsapp && (
              <Button
                asChild
                className="bg-success text-success-foreground hover:bg-success/90"
              >
                <a
                  href={buildWhatsAppUrl(business.whatsapp) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="mr-2 h-4 w-4" />
                  WhatsApp
                </a>
              </Button>
            )}
            {business.phone && (
              <Button variant="outline" asChild>
                <a href={buildTelUrl(business.phone) ?? undefined}>
                  <Phone className="mr-2 h-4 w-4" />
                  Ligar
                </a>
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h3 className="mb-4 flex items-center gap-2 font-semibold text-card-foreground">
          <Clock className="h-4 w-4" />
          Horario de funcionamento
        </h3>

        {openingStatus ? (
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "h-3 w-3 rounded-full",
                openingStatus.isOpen !== null && "animate-pulse",
                openingStatus.dotColor === "green" && "bg-success",
                openingStatus.dotColor === "red" && "bg-destructive",
                openingStatus.dotColor === "yellow" && "bg-warning",
                openingStatus.dotColor === "gray" && "bg-muted-foreground",
              )}
            />
            <span
              className={cn(
                "font-medium",
                openingStatus.isOpen === null ? "text-muted-foreground" : openingStatus.isOpen ? "text-success" : "text-warning",
              )}
            >
              {openingStatus.statusText}
            </span>
          </div>
        ) : scheduleDays.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Horario nao informado
          </p>
        ) : null}

        {scheduleDays.length > 0 && (
          <dl className="mt-4 space-y-1.5 text-sm">
            {scheduleDays.map(({ day, entry }) => (
              <div key={day} className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{WEEK_DAY_LABELS[day]}</dt>
                <dd className="font-medium text-foreground">
                  {entry.closed
                    ? "Fechado"
                    : `${entry.open} - ${entry.close}`}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {(featureLabels.length > 0 ||
        paymentLabels.length > 0 ||
        serviceModeLabels.length > 0) && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="mb-4 font-semibold text-card-foreground">Comodidades</h3>
          {featureLabels.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {featureLabels.map((label) => (
                <Badge key={label} variant="secondary" className="px-2 py-1">
                  {label}
                </Badge>
              ))}
            </div>
          )}
          {serviceModeLabels.length > 0 && (
            <>
              <h4 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Atendimento
              </h4>
              <div className="flex flex-wrap gap-2">
                {serviceModeLabels.map((label) => (
                  <Badge key={label} variant="outline" className="px-2 py-1">
                    {label}
                  </Badge>
                ))}
              </div>
            </>
          )}
          {paymentLabels.length > 0 && (
            <>
              <h4 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Formas de pagamento
              </h4>
              <div className="flex flex-wrap gap-2">
                {paymentLabels.map((label) => (
                  <Badge key={label} variant="outline" className="px-2 py-1">
                    {label}
                  </Badge>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {hasAddress && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 font-semibold text-card-foreground">
            <MapPin className="h-4 w-4" />
            Localizacao
          </h3>
          <address className="mb-3 space-y-1 text-sm not-italic text-muted-foreground">
            {streetLine && <p>{streetLine}</p>}
            {locationLine && <p>{locationLine}</p>}
            {cityStateLine && locationLine !== cityStateLine && (
              <p>{cityStateLine}</p>
            )}
            {postalCode && <p>CEP {postalCode}</p>}
          </address>
          {hasCoords && (
            <Button variant="outline" className="w-full" onClick={onNavigate}>
              <MapPin className="mr-2 h-4 w-4" />
              Como chegar
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
