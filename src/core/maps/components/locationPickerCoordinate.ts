import { isValidCoordinates } from "@/core/maps/types/core";

/**
 * Ponto comprovado: par completo, finito, dentro da faixa geográfica e fora
 * do placeholder (0,0). Coordenada parcial/inválida nunca vira pin — o mapa
 * abre na referência do território e confirmar exige ajuste explícito.
 * Fora do .tsx do componente para o lint react-refresh (max-warnings 0 do
 * gate de maps) nao reprovar export nao-componente.
 */
export function isProvenPickerCoordinate(
  lat?: number | null,
  lng?: number | null,
): lat is number {
  return (
    lat != null &&
    lng != null &&
    isValidCoordinates({ latitude: lat, longitude: lng }) &&
    !(Math.abs(lat) < 0.000001 && Math.abs(lng) < 0.000001)
  );
}
