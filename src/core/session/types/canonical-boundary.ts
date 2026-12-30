export type UserIdContext =
  | "authentication"
  | "global-settings"
  | "technical-operations"
  | "audit-logs"
  | "user-profile-relationship";

export type ProfileIdContext =
  | "posts"
  | "comments"
  | "messages"
  | "business-creation"
  | "social-interactions"
  | "domain-actions"
  | "contextual-moderation";

// Ambiguous names that must never appear as identifiers or field names:
// they do not say whether the id is an auth user or a profile. The
// qualified replacement for each one is in QualifiedIdentifier below and
// is enforced by tools/architecture/validate-session-context.ts, which
// verifies its suggestion map against these two unions.
export type ProhibitedIdentifier =
  | "author_id"
  | "authorId"
  | "owner_id"
  | "ownerId"
  | "creator_id"
  | "creatorId"
  | "driver_id"
  | "driverId"
  | "sender_id"
  | "senderId"
  | "recipient_id"
  | "recipientId"
  | "moderator_id"
  | "moderatorId"
  | "reviewer_id"
  | "reviewerId";

export type QualifiedIdentifier =
  | "author_profile_id"
  | "authorProfileId"
  | "owner_profile_id"
  | "ownerProfileId"
  | "creator_profile_id"
  | "creatorProfileId"
  | "driver_profile_id"
  | "driverProfileId"
  | "sender_profile_id"
  | "senderProfileId"
  | "recipient_profile_id"
  | "recipientProfileId"
  | "moderator_profile_id"
  | "moderatorProfileId"
  | "reviewer_profile_id"
  | "reviewerProfileId";
