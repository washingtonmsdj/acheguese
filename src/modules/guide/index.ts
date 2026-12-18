/**
 * Guide Module — Public API
 *
 * Vertical: tourism
 * Exporta apenas o que é necessário para consumo externo.
 */

// Types
export type {
  TouristPoint,
  TouristPointMedia,
  CreateTouristPointInput,
  UpdateTouristPointInput,
  TouristPointQueryFilters,
  PriceType,
  TouristPointStatus,
} from './types';
export {
  PRICE_TYPE,
  PRICE_TYPE_LABELS,
  TOURIST_POINT_STATUS,
  TOURIST_POINT_STATUS_LABELS,
  generateSlug,
} from './types';

// Services
export { TouristPointQueryService } from '@/core/guide/tourist-points/services/TouristPointQueryService';
export { TouristPointService } from '@/core/guide/tourist-points/services/TouristPointService';

