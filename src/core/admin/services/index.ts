// ✅ SSOT Admin Services Exports
export { adminMobilityService } from "./AdminMobilityService";
export type {
  AdminDriverData,
  AdminRideData,
  AdminRideStats,
  AdminMobilityOperationalFilter,
  AdminMobilityOperationalItem,
  AdminMobilityOperationalSnapshot,
} from "./AdminMobilityService";
export { adminBusinessService } from "./AdminBusinessService";
export type {
  AdminBusinessData,
  GrantBusinessInstitutionScopeInput,
  BusinessInstitutionScopeAdminModel,
} from "./AdminBusinessService";
export { adminCommunityService } from "./AdminCommunityService";
export { adminStatsService } from "./AdminStatsService";
export type { 
  PremiumStats, 
  TableStats, 
  ActivityData, 
  RecentActivity 
} from "./AdminStatsService";
export { adminPickupPointsService } from "./AdminPickupPointsService";
export type {
  PickupPoint,
  CreatePickupPointInput,
} from "./AdminPickupPointsService";

// Additional services exports
export { adminClassifiedsService } from "./AdminClassifiedsService";
export type {
  AdminClassifiedData,
  ClassifiedCategoryCoverageItem,
  ClassifiedCategoryCoverageResult,
  ClassifiedSellerCoverageItem,
  ClassifiedSellerCoverageResult,
  ClassifiedPolicySummary,
} from "./AdminClassifiedsService";
export { adminCommunityAlertsService } from "./AdminCommunityAlertsService";
export { adminCommunityIssuesService } from "./AdminCommunityIssuesService";
export { adminCommunityInterestService } from "./AdminCommunityInterestService";
export type {
  CommunityInterestRegistration,
  CommunityInterestRole,
  CommunityInterestAdminStatus,
  AdminCommunityInterestFilters,
  AdminCommunityInterestListParams,
  AdminCommunityInterestListResult,
  AdminCommunityInterestStats,
  UpdateRegistrationInput,
} from "./AdminCommunityInterestService";
export { adminPrivacyRequestsService } from "./AdminPrivacyRequestsService";
export type {
  AdminPrivacyRequestDetail,
  AdminPrivacyRequestHistoryEvent,
  AdminPrivacyRequestListInput,
  AdminPrivacyRequestListResult,
  AdminPrivacyRequestSummary,
  AdminPrivacyTransitionResult,
  PrivacyRequestEventType,
  PrivacyRequestStatus,
  PrivacyRequestType,
} from "./AdminPrivacyRequestsService";
export { adminCouponsService } from "./AdminCouponsService";
export type { CouponData } from "./AdminCouponsService";
export { adminEventsService } from "./AdminEventsService";
export type { AdminEventData, AdminEventStatus } from "./AdminEventsService";
export { adminGastronomyService } from "./AdminGastronomyService";
export { adminMessagingService } from "./AdminMessagingService";
export type { AdminConversationData } from "./AdminMessagingService";
export { adminNotificationsService } from "./AdminNotificationsService";
export type { AdminNotificationRecord } from "./AdminNotificationsService";
export { adminPromotionsService } from "./AdminPromotionsService";
export { adminRolesService, ROLE_EXPIRING_WINDOW_DAYS } from "./AdminRolesService";
export { adminSubscriptionsService } from "./AdminSubscriptionsService";
export { adminVagasService } from "./AdminVagasService";
export { adminProfileGovernanceService } from "./AdminProfileGovernanceService";
export type {
  AdminProfileIdentityRecord,
  AdminProfileIdentityListResult,
  AdminProfileIdentityStats,
  AdminProfileIdentityFilters,
  AdminProfileIdentityDetail,
  AdminProfileFamilySummary,
  AdminProfilePreferenceScopeSummary,
  AdminProfilePreferenceFieldSummary,
  AdminProfileReputationSourceSummary,
  AdminProfileResidenceSummary,
  AdminProfileCapabilityPreviewSummary,
  AdminProfileIdentityIssue,
} from "./AdminProfileGovernanceService";
export { adminMapGovernanceService } from "./AdminMapGovernanceService";
export { AdminMotoboyOperationsService } from "./AdminMotoboyOperationsService";
export { AdminDriverModerationService } from "./AdminDriverModerationService";
export { AdminUserDetailService } from "./AdminUserDetailService";
export type {
  AdminMapGovernanceIssue,
  AdminMapGovernanceStats,
  AdminMapProviderSummary,
  AdminMapLayerSummary,
  AdminMapCoverageSummary,
  AdminMapTouristPointCategorySummary,
  AdminMapGovernanceHotspot,
  AdminMapGovernanceSnapshot,
  AdminMapHotspotResolutionResult,
} from "./AdminMapGovernanceService";
