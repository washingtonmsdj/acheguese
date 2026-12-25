import type {
  MessagingInboxMessage,
  MessagingInboxThread,
} from "@/core/messaging";

/** Newest conversation first; provider/thread break timestamp ties stably. */
export function sortThreads(
  threads: readonly MessagingInboxThread[],
): MessagingInboxThread[] {
  return [...threads].sort((a, b) => {
    const byTime =
      new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
    if (byTime !== 0) return byTime;
    return `${a.providerId}:${a.threadId}`.localeCompare(
      `${b.providerId}:${b.threadId}`,
    );
  });
}

/**
 * Append an older inbox page fetched by cursor. Rows already on screen win
 * over the fetched copy (they may carry fresher realtime/unread state), so a
 * thread shifted across the page boundary is never duplicated or rewound.
 */
export function mergeThreadPage(
  current: readonly MessagingInboxThread[],
  incoming: readonly MessagingInboxThread[],
): MessagingInboxThread[] {
  const seen = new Set(
    current.map((thread) => `${thread.providerId}:${thread.threadId}`),
  );
  const appended = incoming.filter((thread) => {
    const key = `${thread.providerId}:${thread.threadId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return sortThreads([...current, ...appended]);
}

/**
 * Prepend an older message page fetched by cursor, keeping chronological
 * order. Messages already on screen win over the fetched copy.
 */
export function mergeOlderMessagePage(
  current: readonly MessagingInboxMessage[],
  older: readonly MessagingInboxMessage[],
): MessagingInboxMessage[] {
  const seen = new Set(current.map((message) => message.id));
  const prepended = older.filter((message) => {
    if (seen.has(message.id)) return false;
    seen.add(message.id);
    return true;
  });
  return [...prepended, ...current].sort((a, b) => {
    const byTime =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });
}
