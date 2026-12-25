/**
 * Business Utils - Barrel Export
 * 
 * Utilitários reutilizáveis do módulo Business
 */

export * from './addressFormatters';
export * from './businessPublicUrls';
export {
  normalizeBusinessHours,
  isValidOpeningRange,
  isOpeningRangeActiveAt,
  businessHoursRowsToSchedule,
  getCurrentDayOfWeek,
  isOpenNow,
  resolveOpenNow,
  getTodaySchedule,
  formatSchedule,
  getOpeningStatus,
  getOpeningStatusDetail,
  resolveBusinessOpenState,
  filterOpenNow,
  type BusinessOpenState,
  type OpeningStatusDetail,
  isClosedToday,
  getNextOpeningTime,
  hasOpeningHours as hasOpeningHoursSchedule,
  getScheduledDays,
  isOpen24Hours,
  isOpenEveryDay,
  getOpeningHoursSummary,
} from './openingHoursHelpers';
export type { OpeningStatusKind } from './openingHoursHelpers';

export { getPhysicalBusinessCoordinates } from "./physicalBusinessCoordinates";
