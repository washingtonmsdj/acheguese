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
  getCurrentDayOfWeek,
  isOpenNow,
  resolveOpenNow,
  getTodaySchedule,
  formatSchedule,
  getOpeningStatus,
  isClosedToday,
  getNextOpeningTime,
  hasOpeningHours as hasOpeningHoursSchedule,
  getScheduledDays,
  isOpen24Hours,
  isOpenEveryDay,
  getOpeningHoursSummary,
} from './openingHoursHelpers';

export { getPhysicalBusinessCoordinates } from "./physicalBusinessCoordinates";
