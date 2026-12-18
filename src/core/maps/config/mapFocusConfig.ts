/**
 * Limites do foco de mapa vindo de URL (SSOT de config).
 * Zoom fora da faixa é clampado, nunca aplicado cru.
 */
export const MAP_FOCUS_DEFAULT_ZOOM = 16;
export const MAP_FOCUS_MIN_ZOOM = 10;
export const MAP_FOCUS_MAX_ZOOM = 20;
export const MAP_FOCUS_MAX_NAME_LENGTH = 120;
/** Mesmo limiar dos centros territoriais: (0,0) é placeholder, não lugar. */
export const MAP_FOCUS_PLACEHOLDER_EPSILON = 0.000001;
