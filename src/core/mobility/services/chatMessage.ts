import type { ChatMessage, RideChat } from "./chat.types";

/**
 * Ride chat realtime message normalization (fail-closed).
 *
 * `ChatService.subscribeToMessages` delivered the raw realtime row to the
 * UI with one integral cast — `onMessage(row as unknown as ChatMessage)`.
 * The realtime payload is an untyped record (`RealtimeRow`), so no field
 * was ever proven before the row became an official chat message:
 *
 * - a non-string `id` became the dedupe key of `mergeMessages` in
 *   `useRideChat` (a `Map` keyed by `message.id`) and the React key —
 *   distinct messages could collide into one, or one message split;
 * - an unproven `sender_profile_id` silently decided the own-message side
 *   (`message.sender_profile_id === activeProfile?.id` in both chat
 *   surfaces);
 * - a non-string `message` (object, number, null) was rendered verbatim
 *   (`{message.message}`) — an object crashes the React render, null
 *   renders an empty bubble;
 * - a non-boolean `is_system_message` (the string "false" is truthy)
 *   rendered a normal message as a centered system message, or the
 *   reverse;
 * - a dirty `created_at` made the merge sort compare `NaN` timestamps
 *   (undefined order) and made `formatDistanceToNow` throw on the invalid
 *   date, taking the chat screen down;
 * - a dirty non-null `read_at` was truthy in both surfaces and showed a
 *   false "read" receipt.
 *
 * A row only resolves when every field matches the stored contract of
 * `ride_chat_messages` (migration 20260909152243): `id`, `chat_id` and
 * `sender_profile_id` are non-empty strings; `message` is a string whose
 * trimmed length is between 1 and 2000 (the table CHECK); `is_system_message`
 * is an actual boolean; `created_at` is a non-empty string that parses as
 * a date (consumers sort by it and format it). `read_at` is the only
 * nullable field: null stays null, a parseable date string stays, and
 * anything else becomes null (absence) — never a coerced value, exactly
 * like the optional fields of the other fail-closed read barriers of this
 * module. Anything else does not enter the chat surface at all (null).
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseableDateString(value: unknown): string | null {
  const text = nonEmptyString(value);
  if (!text) return null;
  return Number.isNaN(Date.parse(text)) ? null : text;
}

function nullableDateString(value: unknown): string | null {
  if (value === null) return null;
  return parseableDateString(value);
}

export const MAX_CHAT_MESSAGE_LENGTH = 2000;

export function resolveChatMessageRow(row: unknown): ChatMessage | null {
  if (!isRecord(row)) return null;

  const id = nonEmptyString(row.id);
  const chatId = nonEmptyString(row.chat_id);
  const senderProfileId = nonEmptyString(row.sender_profile_id);
  const createdAt = parseableDateString(row.created_at);
  if (!id || !chatId || !senderProfileId || !createdAt) return null;

  if (typeof row.message !== "string") return null;
  const trimmedLength = row.message.trim().length;
  if (trimmedLength < 1 || trimmedLength > MAX_CHAT_MESSAGE_LENGTH) return null;

  if (typeof row.is_system_message !== "boolean") return null;

  return {
    id,
    chat_id: chatId,
    sender_profile_id: senderProfileId,
    message: row.message,
    is_system_message: row.is_system_message,
    read_at: nullableDateString(row.read_at),
    created_at: createdAt,
  };
}

/**
 * Ride chat row normalization (fail-closed) — the chat itself.
 *
 * The message barrier above closes the realtime path; the chat row had
 * the same class of hole on the query/mutation paths (onda38):
 * `getChatByRideId` returned the PostgREST row typed only by the local
 * client generic, and `createChat` returned the `ensure_ride_chat` RPC
 * payload (jsonb) typed only by the RPC generic — no field was ever
 * proven before the row became the official `RideChat` whose `id` keys
 * the message subscription and the message query in `useRideChat`.
 *
 * A row only resolves when every field matches the stored contract of
 * `ride_chats` (migration 20260909152243): `id` and `ride_id` are
 * non-empty strings and `created_at`/`updated_at` are non-empty strings
 * that parse as dates (all four columns are NOT NULL; the RPC builds
 * exactly these four keys). Anything else does not become a chat (null);
 * each surface decides what null means there — absence on the read,
 * an honest error on the mutation.
 */
export function resolveRideChatRow(row: unknown): RideChat | null {
  if (!isRecord(row)) return null;

  const id = nonEmptyString(row.id);
  const rideId = nonEmptyString(row.ride_id);
  const createdAt = parseableDateString(row.created_at);
  const updatedAt = parseableDateString(row.updated_at);
  if (!id || !rideId || !createdAt || !updatedAt) return null;

  return {
    id,
    ride_id: rideId,
    created_at: createdAt,
    updated_at: updatedAt,
  };
}
