/**
 * CreateDeliveryModal - modal de solicitacao de motoboy.
 *
 * Regras SSOT:
 * - Enderecos precisam ser reconciliados com location_id valido.
 * - Sem location_id reconciliado nao envia solicitacao.
 * - Preco comercial nao e calculado nem editado neste modal; a quote oficial
 *   e emitida pelo servidor no submit.
 */

import { mobilityScopeProps } from "@/modules/mobility/components/identity";
import {
  useQuoteConfirmation,
  type ConfirmQuote,
} from "@/modules/mobility/hooks/useQuoteConfirmation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Package,
  User,
  Phone,
  FileText,
  Loader2,
  X,
  Navigation,
  Banknote,
  CreditCard,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { toast } from "sonner";
import { AddressService } from "@/core/address/services/AddressService";
import { geocodingService } from "@/core/maps/services/MapGeocodingAdapter";
import { logger } from "@/shared/utils/logger";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import type { CreateDeliveryData } from "../hooks/useDelivery";
import { useDelivery } from "../hooks/useDelivery";
import { useLocationContext } from "@/core/location";
import type { SourceType, PackageSize } from "@/core/mobility/constants";
import { MotoboySourceResolverService } from "@/core/mobility/services/MotoboySourceResolverService";
import { GEOLOCATION_RUNTIME } from "@/shared/config/geolocation";
import { GeolocationService } from "@/shared/services/GeolocationService";

interface PickupPoint {
  addressId?: string;
  locationId: string;
  lat: number;
  lng: number;
  label: string;
}

interface CreateDeliveryModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSubmit?: (
    data: CreateDeliveryData,
    confirmQuote?: ConfirmQuote,
  ) => Promise<{ success: boolean; error?: string }>;
  defaultPickup?: PickupPoint;
  isSubmitting?: boolean;
  businessName?: string;
  sourceType: SourceType;
  sourceId?: string;
}

const packageSizeOptions: { value: PackageSize; label: string; desc: string }[] = [
  { value: "small", label: "Pequeno", desc: "Envelope, documento" },
  { value: "medium", label: "Medio", desc: "Sacola, caixa pequena" },
  { value: "large", label: "Grande", desc: "Caixa grande" },
];

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    // Number("") === 0 e Number("0x10") === 16 inventariam coordenada a
    // partir de metadata em branco/hex: so decimal explicito vale.
    const trimmed = value.trim();
    // Decimal explícito sem regex aninhada (security/detect-unsafe-regex).
    const unsigned = trimmed.startsWith("-") ? trimmed.slice(1) : trimmed;
    const [integerPart, fractionPart, ...extraParts] = unsigned.split(".");
    const isDigits = (part: string | undefined): boolean =>
      part !== undefined &&
      part.length > 0 &&
      [...part].every((char) => char >= "0" && char <= "9");
    if (
      extraParts.length > 0 ||
      !isDigits(integerPart) ||
      (fractionPart !== undefined && !isDigits(fractionPart))
    ) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

// Coordenada so vale provada: finita, dentro do WGS84 e nunca 0,0
// (sentinela de "sem posicao", nao um ponto de coleta/entrega real).
function isValidCoords(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function isValidPickup(point: PickupPoint | null | undefined): point is PickupPoint {
  return (
    !!point &&
    typeof point.locationId === "string" &&
    point.locationId.trim().length > 0 &&
    typeof point.label === "string" &&
    point.label.trim().length > 0 &&
    isValidCoords(point.lat, point.lng)
  );
}

function extractCoordsFromMetadata(metadata: Record<string, unknown> | null | undefined): {
  lat: number | null;
  lng: number | null;
} {
  if (!metadata) return { lat: null, lng: null };

  const lat =
    toNumber(metadata.center_latitude) ??
    toNumber(metadata.center_lat) ??
    toNumber(metadata.latitude) ??
    toNumber(metadata.canonical_lat);

  const lng =
    toNumber(metadata.center_longitude) ??
    toNumber(metadata.center_lng) ??
    toNumber(metadata.longitude) ??
    toNumber(metadata.canonical_lng);

  return { lat, lng };
}

export function CreateDeliveryModal({
  open,
  onOpenChange,
  onSubmit,
  defaultPickup,
  isSubmitting = false,
  businessName,
  sourceType,
  sourceId,
}: CreateDeliveryModalProps) {
  const addressService = useMemo(() => new AddressService(), []);
  const { activeLocation } = useLocationContext();
  const { createDelivery: fallbackCreateDelivery, isSubmitting: fallbackSubmitting } = useDelivery(
    sourceType,
    sourceId,
  );

  const modalOpen = Boolean(open);
  const closeModal = useCallback(() => onOpenChange?.(false), [onOpenChange]);
  const setModalOpen = useCallback(
    (nextOpen: boolean) => onOpenChange?.(nextOpen),
    [onOpenChange],
  );
  const submitDelivery = onSubmit ?? fallbackCreateDelivery;
  const { confirmQuote, quoteDialog } = useQuoteConfirmation("entrega");

  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [dropoffText, setDropoffText] = useState("");
  const [dropoffCoords, setDropoffCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [dropoffLocationId, setDropoffLocationId] = useState("");
  const [loadingDropoffGps, setLoadingDropoffGps] = useState(false);
  const [geocodingDropoff, setGeocodingDropoff] = useState(false);
  const [packageSize, setPackageSize] = useState<PackageSize>("small");
  const [packageDescription, setPackageDescription] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "dinheiro">("pix");
  const [submitting, setSubmitting] = useState(false);
  const [resolvingPickup, setResolvingPickup] = useState(false);
  // Coleta resolvida amarrada a fonte (sourceType|sourceId): trocar de
  // perfil/empresa nao pode reaproveitar o ponto da fonte anterior, e
  // fechar o modal descarta a resolucao (reabrir resolve de novo, com
  // GPS fresco no passageiro, em vez de coleta velha em silencio).
  const pickupKey = `${sourceType}|${sourceId ?? ""}`;
  const [resolvedPickup, setResolvedPickup] = useState<{
    key: string;
    point: PickupPoint;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Guarda sincrona: o estado `submitting` so desabilita apos o render;
  // duplo clique/Enter no mesmo tick duplicaria enderecos e entrega.
  const submittingRef = useRef(false);
  // Tokens de corrida: so a resolucao mais recente de coleta/destino
  // pode escrever estado; resultado tardio nao sobrescreve escolha nova.
  const pickupRequestRef = useRef(0);
  const dropoffRequestRef = useRef(0);

  const effectivePickup = defaultPickup
    ? isValidPickup(defaultPickup)
      ? defaultPickup
      : null
    : resolvedPickup?.key === pickupKey && isValidPickup(resolvedPickup.point)
      ? resolvedPickup.point
      : null;

  const resolvePassengerPickup = useCallback(async (): Promise<PickupPoint | null> => {
    const geolocation = await GeolocationService.getCurrentLocation({
      useCache: false,
      forcePrompt: true,
      allowIpFallback: false,
      gpsMode: "precise",
      timeout: GEOLOCATION_RUNTIME.requestTimeoutMs,
      maxRetries: 1,
    });

    const lat = geolocation.coords.latitude;
    const lng = geolocation.coords.longitude;
    if (!isValidCoords(lat, lng)) return null;
    const reverse = await geocodingService.reverseGeocode(lat, lng);
    if (!reverse) return null;

    const locationId = geocodingService.extractLocationInfo(reverse).locationId;
    if (!locationId) return null;

    return {
      locationId,
      lat,
      lng,
      label: geocodingService.formatCompactAddress(reverse),
    };
  }, []);

  const resolvePickupPoint = useCallback(async () => {
    if (defaultPickup) {
      setResolvedPickup(
        isValidPickup(defaultPickup)
          ? { key: pickupKey, point: defaultPickup }
          : null,
      );
      return;
    }

    const requestId = ++pickupRequestRef.current;
    const isCurrent = () => pickupRequestRef.current === requestId;
    const applyPickup = (point: PickupPoint | null) => {
      if (!isCurrent()) return;
      setResolvedPickup(
        point && isValidPickup(point) ? { key: pickupKey, point } : null,
      );
    };

    setResolvingPickup(true);

    try {
      if (sourceType === "passenger" && !sourceId) {
        const passengerPickup = await resolvePassengerPickup();
        applyPickup(passengerPickup);
        if (!passengerPickup && isCurrent()) {
          toast.error(
            "Nao foi possivel reconciliar sua localizacao atual com um territorio atendido.",
          );
        }
        return;
      }

      let locationId: string | null = activeLocation?.id ?? null;
      let pickupLabel = businessName?.trim() || "";

      if (sourceId) {
        const sourceProfile = await MotoboySourceResolverService.getProfileSummaryById(sourceId);

        if (sourceProfile) {
          locationId = sourceProfile.location_id ?? locationId;
          if (!pickupLabel) {
            pickupLabel = [
              sourceProfile.name,
              sourceProfile.neighborhood,
              sourceProfile.city,
            ]
              .filter(Boolean)
              .join(" - ");
          }
        } else {
          const sourceBusiness = await MotoboySourceResolverService.getBusinessDataFromSource(sourceId);
          if (sourceBusiness) {
            locationId = sourceBusiness.location_id ?? locationId;
            if (!pickupLabel) {
              pickupLabel = [
                sourceBusiness.business_name,
                sourceBusiness.business_city,
              ]
                .filter(Boolean)
                .join(" - ");
            }
          }
        }
      }

      if (!locationId) {
        applyPickup(null);
        return;
      }

      // Erro de leitura territorial lanca no servico (erro != location
      // ausente); aqui degrada explicitamente p/ os fallbacks abaixo
      // (activeLocation/geocode) em vez de zerar o pickup no catch
      // externo -- o locationId ja e conhecido neste ponto.
      let locationData: Awaited<
        ReturnType<typeof MotoboySourceResolverService.getLocationSummaryById>
      > = null;
      try {
        locationData =
          await MotoboySourceResolverService.getLocationSummaryById(locationId);
      } catch (error) {
        logger.warn("CreateDeliveryModal.resolvePickupPoint.locationSummary", error);
      }
      let lat: number | null = null;
      let lng: number | null = null;

      if (locationData?.metadata) {
        const extracted = extractCoordsFromMetadata(
          locationData.metadata as Record<string, unknown>,
        );
        lat = extracted.lat;
        lng = extracted.lng;
      }

      if ((lat === null || lng === null) && activeLocation?.id === locationId) {
        const extractedActive = extractCoordsFromMetadata(
          (activeLocation.metadata || {}) as Record<string, unknown>,
        );
        lat = extractedActive.lat;
        lng = extractedActive.lng;
      }

      if (lat === null || lng === null) {
        const geocodeTarget = locationData?.full_name || locationData?.name || pickupLabel;
        if (geocodeTarget) {
          const geocoded = await geocodingService.geocode(geocodeTarget);
          if (geocoded.length > 0) {
            lat = geocoded[0].latitude;
            lng = geocoded[0].longitude;
          }
        }
      }

      if (lat === null || lng === null || !isValidCoords(lat, lng)) {
        applyPickup(null);
        return;
      }

      applyPickup({
        locationId,
        lat,
        lng,
        label: pickupLabel || locationData?.name || "Ponto de coleta",
      });
    } catch (error) {
      logger.error("CreateDeliveryModal.resolvePickupPoint", error as Error);
      applyPickup(null);
    } finally {
      if (isCurrent()) setResolvingPickup(false);
    }
  }, [
    activeLocation,
    businessName,
    defaultPickup,
    pickupKey,
    resolvePassengerPickup,
    sourceId,
    sourceType,
  ]);

  useEffect(() => {
    if (!modalOpen) {
      // Fechar descarta coleta resolvida e invalida resolucoes em voo:
      // reabrir (talvez em outro lugar/fonte) resolve do zero.
      pickupRequestRef.current += 1;
      dropoffRequestRef.current += 1;
      if (!defaultPickup && resolvedPickup !== null) setResolvedPickup(null);
      return;
    }
    if (defaultPickup) {
      // Guarda de identidade: sem ela o efeito (dep resolvedPickup)
      // setaria objeto novo a cada render, em loop.
      if (isValidPickup(defaultPickup)) {
        if (
          resolvedPickup?.key !== pickupKey ||
          resolvedPickup.point !== defaultPickup
        ) {
          setResolvedPickup({ key: pickupKey, point: defaultPickup });
        }
      } else if (resolvedPickup !== null) {
        setResolvedPickup(null);
      }
      return;
    }
    if (resolvedPickup?.key === pickupKey) return;
    void resolvePickupPoint();
  }, [defaultPickup, modalOpen, pickupKey, resolvePickupPoint, resolvedPickup]);

  const resolveDropoffByText = async (text: string) => {
    if (!text.trim()) return;

    const requestId = ++dropoffRequestRef.current;
    const isCurrent = () => dropoffRequestRef.current === requestId;
    setGeocodingDropoff(true);
    try {
      const results = await geocodingService.geocode(text);
      if (!isCurrent()) return;
      if (!results || results.length === 0) {
        toast.error("Endereco nao encontrado. Tente ser mais especifico.");
        return;
      }

      const bestMatch = results.find((result) => result.locationId) ?? results[0];
      if (!isValidCoords(bestMatch.latitude, bestMatch.longitude)) {
        setDropoffCoords(null);
        setDropoffLocationId("");
        toast.error("Endereco sem localizacao valida. Tente ser mais especifico.");
        return;
      }
      setDropoffText(bestMatch.displayName);
      setDropoffCoords({ latitude: bestMatch.latitude, longitude: bestMatch.longitude });

      const locationId =
        geocodingService.extractLocationInfo(bestMatch).locationId?.trim() ?? "";
      setDropoffLocationId(locationId);

      if (!locationId) {
        toast.error("Endereco fora da cobertura territorial atendida.");
      }
    } catch (error) {
      if (!isCurrent()) return;
      logger.warn("CreateDeliveryModal.resolveDropoffByText", error);
      toast.error("Falha ao validar endereco de entrega.");
    } finally {
      if (isCurrent()) setGeocodingDropoff(false);
    }
  };

  const captureDropoffGps = async () => {
    const requestId = ++dropoffRequestRef.current;
    const isCurrent = () => dropoffRequestRef.current === requestId;
    setLoadingDropoffGps(true);
    try {
      const geolocation = await GeolocationService.getCurrentLocation({
        useCache: false,
        forcePrompt: true,
        allowIpFallback: false,
        gpsMode: "precise",
        timeout: GEOLOCATION_RUNTIME.requestTimeoutMs,
        maxRetries: 1,
      });

      const latitude = geolocation.coords.latitude;
      const longitude = geolocation.coords.longitude;
      if (!isCurrent()) return;
      if (!isValidCoords(latitude, longitude)) {
        setDropoffCoords(null);
        setDropoffLocationId("");
        toast.error("Nao foi possivel obter uma localizacao valida.");
        return;
      }
      setDropoffCoords({ latitude, longitude });

      const result = await geocodingService.reverseGeocode(latitude, longitude);
      if (!isCurrent()) return;
      if (!result) {
        toast.error("Nao foi possivel resolver endereco para a localizacao atual.");
        setDropoffCoords(null);
        setDropoffLocationId("");
        return;
      }

      setDropoffText(geocodingService.formatCompactAddress(result));
      const locationId =
        geocodingService.extractLocationInfo(result).locationId?.trim() ?? "";
      setDropoffLocationId(locationId);
      if (!locationId) {
        setDropoffCoords(null);
        toast.error("Localizacao fora da cobertura territorial atendida.");
      }
    } catch (error) {
      if (!isCurrent()) return;
      logger.debug("CreateDeliveryModal.captureDropoffGps", error);
      toast.error("Nao foi possivel obter sua localizacao.");
      setDropoffCoords(null);
      setDropoffLocationId("");
    } finally {
      if (isCurrent()) setLoadingDropoffGps(false);
    }
  };

  const resetForm = useCallback(() => {
    setRecipientName("");
    setRecipientPhone("");
    setDropoffText("");
    setDropoffCoords(null);
    setDropoffLocationId("");
    setPackageSize("small");
    setPackageDescription("");
    setDeliveryNotes("");
    setPaymentMethod("pix");
    setSubmitError(null);
    if (!defaultPickup) setResolvedPickup(null);
  }, [defaultPickup]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;

    if (!effectivePickup) {
      toast.error(
        "Nao foi possivel resolver o endereco de coleta. Verifique o perfil e o territorio ativo.",
      );
      return;
    }
    if (!recipientName.trim()) {
      toast.error("Nome do destinatario e obrigatorio.");
      return;
    }
    if (!dropoffCoords) {
      toast.error("Geocodifique o endereco de entrega antes de continuar.");
      return;
    }
    if (!dropoffLocationId) {
      toast.error("Esse endereco ainda nao foi reconciliado com o territorio atendido.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      let pickupAddressId = effectivePickup.addressId;

      if (!pickupAddressId) {
        const pickupAddr = await addressService.createAddress({
          location_id: effectivePickup.locationId,
          street: effectivePickup.label,
          address_type: "approximate",
          latitude: effectivePickup.lat,
          longitude: effectivePickup.lng,
          geocoding_source: sourceType === "passenger" ? "gps" : "manual",
        });
        pickupAddressId = pickupAddr.id;
      }
      if (!pickupAddressId?.trim()) {
        throw new Error("Endereco de coleta nao foi registrado.");
      }

      const dropoffAddr = await addressService.createAddress({
        location_id: dropoffLocationId,
        street: dropoffText.trim() || null,
        address_type: "approximate",
        latitude: dropoffCoords.latitude,
        longitude: dropoffCoords.longitude,
        geocoding_source: "manual",
      });

      const data: CreateDeliveryData = {
        pickupAddressId,
        dropoffAddressId: dropoffAddr.id,
        pickupLocationId: effectivePickup.locationId,
        dropoffLocationId,
        originLat: effectivePickup.lat,
        originLng: effectivePickup.lng,
        destinationLat: dropoffCoords.latitude,
        destinationLng: dropoffCoords.longitude,
        origin: effectivePickup.label,
        destination: dropoffText.trim() || undefined,
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim() || undefined,
        packageSize,
        packageDescription: packageDescription.trim() || undefined,
        deliveryNotes: deliveryNotes.trim() || undefined,
        sourceType,
        sourceId,
        paymentMethod,
      };

      if (!dropoffAddr.id?.trim()) {
        throw new Error("Endereco de entrega nao foi registrado.");
      }

      const result = await submitDelivery(data, confirmQuote);
      // Sucesso so provado: "false"/truthy fora do contrato nao fecha o
      // modal nem apaga o formulario; falha aparece (erro != silencio)
      // e o que foi digitado fica para corrigir e reenviar.
      if (result?.success === true) {
        setModalOpen(false);
        resetForm();
      } else {
        setSubmitError(
          typeof result?.error === "string" && result.error.trim()
            ? result.error.trim()
            : "Nao foi possivel solicitar a entrega. Tente novamente.",
        );
      }
    } catch (error) {
      logger.error("CreateDeliveryModal.handleSubmit", error);
      const message = getFriendlyErrorMessage(
        error,
        "Erro ao solicitar entrega. Tente novamente.",
      );
      setSubmitError(message);
      toast.error(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const busy = isSubmitting || fallbackSubmitting || submitting || resolvingPickup;
  const isValid =
    !!effectivePickup &&
    recipientName.trim().length > 0 &&
    !!dropoffCoords &&
    !!dropoffLocationId;

  return (
    <>
    <Dialog open={modalOpen} onOpenChange={setModalOpen}>
      <DialogContent
        {...mobilityScopeProps(
          "entrega",
          "bottom-0 top-auto max-h-[92dvh] max-w-lg translate-y-0 overflow-y-auto rounded-t-3xl bg-card sm:bottom-auto sm:top-[50%] sm:translate-y-[-50%] sm:rounded-3xl",
        )}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-primary" />
            Pedir entrega
          </DialogTitle>
          <DialogDescription>
            Você vê o valor antes de pedir. Depois, avisamos os entregadores por perto.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-2">
          {effectivePickup ? (
            <div className="p-3 rounded-xl bg-muted/50 border border-border">
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                Coleta
              </div>
              <p className="text-sm font-medium text-foreground">{effectivePickup.label}</p>
              <p className="text-[0.65rem] text-muted-foreground">
                {effectivePickup.lat.toFixed(5)}, {effectivePickup.lng.toFixed(5)}
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive space-y-2">
              <div className="text-xs font-medium">Coleta nao configurada.</div>
              <div className="text-xs">
                Nao foi possivel resolver automaticamente o ponto de coleta para esse perfil.
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void resolvePickupPoint()}
                disabled={resolvingPickup}
                className="h-7 text-xs"
              >
                {resolvingPickup ? (
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3 mr-1" />
                )}
                Tentar novamente
              </Button>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <User className="h-4 w-4" /> Destinatario
            </h3>
            <div>
              <Label htmlFor="recipientName">Nome *</Label>
              <Input
                id="recipientName"
                value={recipientName}
                onChange={(event) => setRecipientName(event.target.value)}
                placeholder="Nome de quem vai receber"
                required
              />
            </div>
            <div>
              <Label htmlFor="recipientPhone" className="flex items-center gap-1">
                <Phone className="h-3 w-3" /> Telefone
              </Label>
              <Input
                id="recipientPhone"
                value={recipientPhone}
                onChange={(event) => setRecipientPhone(event.target.value)}
                placeholder="(00) 00000-0000"
                type="tel"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-red-500" />
              Endereco de entrega *
            </Label>
            <div className="relative">
              <Input
                value={dropoffText}
                onChange={(event) => {
                  // Editar invalida geocode/GPS em voo: a ultima escolha
                  // do usuario vence, nao o resultado tardio.
                  dropoffRequestRef.current += 1;
                  setGeocodingDropoff(false);
                  setLoadingDropoffGps(false);
                  setDropoffText(event.target.value);
                  setDropoffCoords(null);
                  setDropoffLocationId("");
                }}
                onBlur={() => {
                  if (dropoffText.trim() && !dropoffCoords && !geocodingDropoff) {
                    void resolveDropoffByText(dropoffText);
                  }
                }}
                placeholder="Rua, numero, bairro"
                className="pr-24"
                required
                disabled={geocodingDropoff}
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {(geocodingDropoff || loadingDropoffGps) && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                )}
                {dropoffCoords && dropoffLocationId && !geocodingDropoff && (
                  <span className="text-[0.6rem] font-medium text-emerald-600 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                    GPS ok
                  </span>
                )}
                {dropoffText && (
                  <button
                    type="button"
                    onClick={() => {
                      dropoffRequestRef.current += 1;
                      setGeocodingDropoff(false);
                      setLoadingDropoffGps(false);
                      setDropoffText("");
                      setDropoffCoords(null);
                      setDropoffLocationId("");
                    }}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label="Limpar endereco de entrega"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={captureDropoffGps}
                  disabled={loadingDropoffGps}
                  className="text-[0.6rem] font-medium text-primary bg-primary/10 hover:bg-primary/20 px-1.5 py-0.5 rounded flex items-center gap-0.5"
                  title="Usar minha localizacao atual como destino"
                >
                  <Navigation className="h-3 w-3" />
                  GPS
                </button>
              </div>
            </div>
            {dropoffText && !dropoffCoords && !geocodingDropoff && (
              <button
                type="button"
                onClick={() => void resolveDropoffByText(dropoffText)}
                className="text-xs text-primary underline"
              >
                Buscar endereco
              </button>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Package className="h-4 w-4" /> Pacote
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {packageSizeOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setPackageSize(option.value)}
                  className={cn(
                    "p-3 rounded-xl border text-left transition-all",
                    packageSize === option.value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:border-primary/50",
                  )}
                >
                  <p className="text-xs font-semibold">{option.label}</p>
                  <p className="text-[0.6rem] opacity-70 mt-0.5">{option.desc}</p>
                </button>
              ))}
            </div>
            <Input
              value={packageDescription}
              onChange={(event) => setPackageDescription(event.target.value)}
              placeholder="Descricao: pizza, remedio, documento..."
            />
          </div>

          <div>
            <Label htmlFor="deliveryNotes" className="flex items-center gap-1">
              <FileText className="h-3.5 w-3.5" /> Observacoes para o motoboy
            </Label>
            <Textarea
              id="deliveryNotes"
              value={deliveryNotes}
              onChange={(event) => setDeliveryNotes(event.target.value)}
              placeholder="Portao azul, deixar com porteiro, ligar antes..."
              rows={2}
            />
          </div>

          <div>
            <Label>Pagamento</Label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <button
                type="button"
                onClick={() => setPaymentMethod("pix")}
                className={cn(
                  "flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 text-xs font-medium transition-all",
                  paymentMethod === "pix"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground",
                )}
              >
                <CreditCard className="h-3.5 w-3.5" /> PIX
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("dinheiro")}
                className={cn(
                  "flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 text-xs font-medium transition-all",
                  paymentMethod === "dinheiro"
                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-600"
                    : "border-border text-muted-foreground",
                )}
              >
                <Banknote className="h-3.5 w-3.5" /> Dinheiro
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs text-muted-foreground">
            Não enviamos dinheiro, remédio controlado, arma, bebida para menor nem
            botijão ou combustível.
          </div>

          {submitError ? (
            <div
              role="alert"
              className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs"
            >
              {submitError}
            </div>
          ) : null}

          <div className="flex gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={closeModal}
              disabled={busy}
            >
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={!isValid || busy}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Calculando...
                </>
              ) : (
                "Ver o valor"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {quoteDialog}
    </>
  );
}
