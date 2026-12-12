import { useCallback, useState } from "react";
import type { GeoPoint } from "./foodCatalog";

/** Localização do visitante: fica só no aparelho (estado do React), não vai para a URL. */
export type GeoState =
  | { status: "idle" | "asking" | "denied" | "unavailable" | "error"; origin: null }
  | { status: "ok"; origin: GeoPoint };

export function useVisitorLocation() {
  const [geo, setGeo] = useState<GeoState>({ status: "idle", origin: null });
  const locate = useCallback((onOk?: () => void) => {
    if (!("geolocation" in navigator)) {
      setGeo({ status: "unavailable", origin: null });
      return;
    }
    setGeo({ status: "asking", origin: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({ status: "ok", origin: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
        onOk?.();
      },
      (err) => setGeo({ status: err.code === err.PERMISSION_DENIED ? "denied" : "error", origin: null }),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
    );
  }, []);
  const clear = useCallback(() => setGeo({ status: "idle", origin: null }), []);
  return { geo, locate, clear };
}
