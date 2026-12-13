import { useCallback, useState } from "react";
import {
  GeolocationService,
  getGeolocationErrorCode,
  isGeolocationPermissionDeniedError,
} from "@/shared/services/GeolocationService";
import type { GeoPoint } from "./foodCatalog";

/** Localização do visitante: fica só no aparelho (estado do React), não vai para a URL. */
export type GeoState =
  | { status: "idle" | "asking" | "denied" | "unavailable" | "error"; origin: null }
  | { status: "ok"; origin: GeoPoint };

export function useVisitorLocation() {
  const [geo, setGeo] = useState<GeoState>({ status: "idle", origin: null });
  const locate = useCallback((onOk?: () => void) => {
    setGeo({ status: "asking", origin: null });
    // SSOT de geolocalizacao: quem toca a API de posicao do navegador e o
    // GeolocationService (trava de arquitetura em
    // tests/architecture/geolocation-ssot-boundary.test.ts). Sem fallback
    // por IP: a origem ordena "perto de mim" e precisa ser do aparelho.
    GeolocationService.getCurrentLocation({
      timeout: 12000,
      allowIpFallback: false,
    })
      .then((result) => {
        setGeo({
          status: "ok",
          origin: { lat: result.coords.latitude, lng: result.coords.longitude },
        });
        onOk?.();
      })
      .catch((error: unknown) => {
        if (getGeolocationErrorCode(error) === "NOT_SUPPORTED") {
          setGeo({ status: "unavailable", origin: null });
        } else if (isGeolocationPermissionDeniedError(error)) {
          setGeo({ status: "denied", origin: null });
        } else {
          setGeo({ status: "error", origin: null });
        }
      });
  }, []);
  const clear = useCallback(() => setGeo({ status: "idle", origin: null }), []);
  return { geo, locate, clear };
}
