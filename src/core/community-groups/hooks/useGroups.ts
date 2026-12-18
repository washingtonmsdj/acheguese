import { useState, useEffect, useCallback, useRef } from "react";
import { useSessionContext } from "@/core/session";
import { logger } from "@/shared/utils/logger";
import {
  GroupService,
  type Group,
  type GroupMemberDetail,
} from "@/core/social/services/GroupService";

export type { Group };

// Onda 290B — honestidade de erro no detalhe do grupo: falha de leitura
// nunca vira "grupo não encontrado" nem "0 membros". O hook expõe
// `error` (falha, com retry via refetch) separado de `notFound`
// (inexistente legítimo), sinaliza `isStale` quando um refetch falha e
// os dados exibidos são os da carga anterior, e descarta respostas fora
// de ordem (guarda de corrida por sequência).
export function useGroupDetail(groupId: string | undefined) {
  const { activeProfile } = useSessionContext();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMemberDetail[]>([]);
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
      const enrichedMembers = await GroupService.getGroupMembers(groupId);
      if (seq !== requestSeqRef.current) return;
      const membership = activeProfile
        ? enrichedMembers.find(
            (m) => m.member_profile_id === activeProfile.id,
          )
        : undefined;
      displayedRef.current = { groupId, group: data };
      setGroup(data);
      setMembers(enrichedMembers);
      setIsMember(!!membership);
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

  useEffect(() => {
    loadGroup();
  }, [loadGroup]);

  return {
    group,
    members,
    isMember,
    userRole,
    loading,
    error,
    notFound,
    isStale,
    refetch: loadGroup,
  };
}
