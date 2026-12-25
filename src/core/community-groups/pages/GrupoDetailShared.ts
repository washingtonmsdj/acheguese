import { sanitizePostCount } from "@/shared/utils/postCounts";

/**
 * Total de membros exibido no detalhe do grupo.
 *
 * A lista carregada tem teto (50 em GroupService.getGroupMembers), então
 * o tamanho dela nunca é o total: o contador do grupo manda, e a página
 * carregada é só piso quando o contador está defasado. Contador ilegível
 * (NaN/negativo/ausente) cai no piso provado, nunca em NaN exibido.
 */
export function resolveGroupMembersTotal(
  membersCount: unknown,
  loadedMembersCount: number,
): number {
  return Math.max(
    sanitizePostCount(membersCount),
    sanitizePostCount(loadedMembersCount),
  );
}

export const getInitials = (name?: string | null) => {
  if (!name) return "U";
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
};

export interface GroupMessageItem {
  id: string;
  content?: string | null;
  message_type?: "text" | "image" | "audio" | "poll" | "system";
  media_url?: string | null;
  media_mime_type?: string | null;
  audio_duration_seconds?: number | null;
  created_at: string;
  sender_profile_id?: string | null;
  user_id?: string | null;
  profile?: { name?: string | null; avatar_url?: string | null } | null;
  metadata?: {
    reply_to_message_id?: string;
  } | null;
  likes_count?: number;
  is_liked?: boolean;
}

export interface GroupMemberItem {
  member_profile_id: string;
  role: string;
  profile?: { name?: string | null; avatar_url?: string | null } | null;
}
