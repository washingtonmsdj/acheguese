import { useState, useEffect, useCallback, useRef } from "react";
import { useSessionContext } from "@/core/session";
import { logger } from "@/shared/utils/logger";
import {
  GroupService,
  type Group,
  type GroupMemberDetail,
} from "@/core/social/services/GroupService";
import { SocialGroupInteractionsService } from "@/core/social/services/SocialGroupInteractionsService";

export type { Group };

// Onda 290B — honestidade de erro no detalhe do grupo: falha de leitura
// nunca vira "grupo não encontrado" nem "0 membros". O hook expõe
// `error` (falha, com retry via refetch) separado de `notFound`
// (inexistente legítimo), sinaliza `isStale` quando um refetch falha e
// os dados exibidos são os da carga anterior, e descarta respostas fora
// de ordem (guarda de corrida por sequência).
export const GROUP_MEMBERS_PAGE_SIZE = 50;

export function useGroupDetail(groupId: string | undefined) {
  const { activeProfile } = useSessionContext();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMemberDetail[]>([]);
  const [hasMoreMembers, setHasMoreMembers] = useState(false);
  const [loadingMoreMembers, setLoadingMoreMembers] = useState(false);
  const [isMember, setIsMember] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isStale, setIsStale] = useState(false);
  const requestSeqRef = useRef(0);
  // Grupo já exibido (e de qual id) para decidir stale sem depender de
  // estado no callback: só é stale se a falha é do mesmo grupo exibido.
  const displayedRef = useRef<{ groupId: string; group: Group } | null>(null);
  const membersOffsetRef = useRef(0);

  const loadGroup = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    if (!groupId) {
      // Sem id não há o que carregar: encerra o loading em vez de
      // girar para sempre; a página trata como não encontrado.
      displayedRef.current = null;
      setGroup(null);
      setMembers([]);
      setIsMember(false);
      setUserRole(null);
      setError(null);
      setNotFound(true);
      setIsStale(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await GroupService.getGroupById(groupId);
      if (seq !== requestSeqRef.current) return;
      if (!data) {
        displayedRef.current = null;
        setGroup(null);
        setMembers([]);
        setIsMember(false);
        setUserRole(null);
        setError(null);
        setNotFound(true);
        setIsStale(false);
        return;
      }
      // Grupo e membros só são confirmados juntos: se os membros
      // falharem, nada parcial é exibido como verdade (nem "0 membros",
      // nem isMember/userRole apagados).
      // Página + 1 (335B): item extra só prova que há página seguinte.
      const firstPage = await GroupService.getGroupMembers(
        groupId,
        GROUP_MEMBERS_PAGE_SIZE + 1,
        0,
      );
      const enrichedMembers = firstPage.slice(0, GROUP_MEMBERS_PAGE_SIZE);
      if (seq !== requestSeqRef.current) return;
      // Onda 314B: membership/papel vêm da linha própria, nunca da
      // página de membros (50 primeiros) — membro além dela não é
      // "não-membro". Buscada antes de confirmar grupo/membros juntos:
      // erro aqui cai no catch, sem apagar o papel nem exibir parcial.
      const membership = activeProfile
        ? await SocialGroupInteractionsService.getOwnGroupMembership(groupId)
        : null;
      if (seq !== requestSeqRef.current) return;
      displayedRef.current = { groupId, group: data };
      setGroup(data);
      setMembers(enrichedMembers);
      setHasMoreMembers(firstPage.length > GROUP_MEMBERS_PAGE_SIZE);
      membersOffsetRef.current = enrichedMembers.length;
      setIsMember(Boolean(membership));
      setUserRole(membership?.role || null);
      setError(null);
      setNotFound(false);
      setIsStale(false);
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      logger.error("Error loading group:", err);
      setError(err instanceof Error ? err : new Error(String(err)));
      setNotFound(false);
      // Falha com grupo do mesmo id já na tela: mantém os dados, mas
      // sinalizados como possivelmente desatualizados. Sem grupo (ou de
      // outro id), nada é afirmado — a página mostra alerta + retry.
      const sameGroupDisplayed = displayedRef.current?.groupId === groupId;
      setIsStale(sameGroupDisplayed);
      if (!sameGroupDisplayed) {
        displayedRef.current = null;
        setGroup(null);
        setMembers([]);
        setIsMember(false);
        setUserRole(null);
      }
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [groupId, activeProfile]);

  const loadMoreMembers = useCallback(async () => {
    if (!groupId || loadingMoreMembers || !hasMoreMembers) return;
    setLoadingMoreMembers(true);
    try {
      const offset = membersOffsetRef.current;
      const nextPage = await GroupService.getGroupMembers(
        groupId,
        GROUP_MEMBERS_PAGE_SIZE + 1,
        offset,
      );
      const pageMembers = nextPage.slice(0, GROUP_MEMBERS_PAGE_SIZE);
      setMembers((previous) => {
        const known = new Set(previous.map((m) => m.member_profile_id));
        return [
          ...previous,
          ...pageMembers.filter((m) => !known.has(m.member_profile_id)),
        ];
      });
      setHasMoreMembers(nextPage.length > GROUP_MEMBERS_PAGE_SIZE);
      membersOffsetRef.current = offset + pageMembers.length;
    } catch (err: unknown) {
      logger.error("Error loading more group members:", err);
    } finally {
      setLoadingMoreMembers(false);
    }
  }, [groupId, hasMoreMembers, loadingMoreMembers]);

  useEffect(() => {
    loadGroup();
  }, [loadGroup]);

  return {
    group,
    members,
    hasMoreMembers,
    loadingMoreMembers,
    loadMoreMembers,
    isMember,
    userRole,
    loading,
    error,
    notFound,
    isStale,
    refetch: loadGroup,
  };
}
