import { useEffect, useRef, useState } from "react";
import { useToast } from "@/shared/hooks/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PostsFacade } from "@/core/posts/services"; // ✅ SSOT v2.0
import { Poll, PollOption } from "@/shared/types/poll";
import { profileService } from "@/core/profiles/services/ProfileService";
import { communityFeedQueryKeys } from "@/core/feed";
import {
  resolvePollExpiry,
  resolvePollResults,
  resolvePollVoteGate,
  sanitizeVoteCount,
} from "@/shared/utils/pollMath";
/**
 * Hook para gerenciar votação em enquetes
 *
 * Implementa otimistic updates e rollback em caso de erro.
 */

interface UsePollVoteProps {
  pollId: string;
  initialPoll: Poll;
}

interface PollState {
  poll: Poll;
  isVoting: boolean;
  hasVoted: boolean;
  /** Opções já votadas por este perfil (múltipla escolha: várias). */
  selectedOptionIds: string[];
}

interface VoteMutationResult {
  options: PollOption[];
  total_votes: number;
  optionId: string;
}

export function usePollVote({ pollId, initialPoll }: UsePollVoteProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Percentuais sempre derivados dos votos saneados (nunca do valor cru):
  // NaN/negativo/fracionário viram 0 e o total efetivo é max(total, soma).
  const normalizePoll = (poll: Poll): Poll => {
    const results = resolvePollResults(poll.options, poll.total_votes);
    return {
      ...poll,
      total_votes: results.totalVotes,
      options: results.options.map(({ option, votes, percentage }) => ({
        ...option,
        votes,
        percentage,
      })),
    };
  };

  const [state, setState] = useState<PollState>({
    poll: normalizePoll(initialPoll),
    isVoting: false,
    hasVoted: initialPoll.user_voted,
    selectedOptionIds: initialPoll.user_vote_option_id
      ? [initialPoll.user_vote_option_id]
      : [],
  });

  // O PollCard é reutilizado sem `key` (detalhe do post): sem sincronizar,
  // abrir outro post mostrava a enquete anterior (pergunta/votos/"já votou")
  // e o voto miraria o pollId novo com a tela velha; refetch da mesma
  // enquete também nunca refletia. Sincroniza a prop nova, mas nunca
  // desfaz voto local confirmado com prop atrasada (user_voted=false ou
  // total menor) nem atropela voto em voo.
  const propSignature = JSON.stringify([
    pollId,
    initialPoll.question,
    initialPoll.total_votes,
    initialPoll.expires_at,
    initialPoll.ends_at ?? null,
    initialPoll.user_voted,
    initialPoll.user_vote_option_id ?? null,
    initialPoll.options.map((o) => [o.id, o.text, o.votes]),
  ]);
  const syncedSignatureRef = useRef(propSignature);
  const syncedPollIdRef = useRef(pollId);

  useEffect(() => {
    if (syncedSignatureRef.current === propSignature) return;
    if (state.isVoting && syncedPollIdRef.current === pollId) return;
    syncedSignatureRef.current = propSignature;
    const samePoll = syncedPollIdRef.current === pollId;
    syncedPollIdRef.current = pollId;
    setState((prev) => {
      if (
        samePoll
        && prev.hasVoted
        && (!initialPoll.user_voted
          || normalizePoll(initialPoll).total_votes < prev.poll.total_votes)
      ) {
        return prev;
      }
      return {
        poll: normalizePoll(initialPoll),
        isVoting: false,
        hasVoted: initialPoll.user_voted,
        selectedOptionIds: samePoll
          ? prev.selectedOptionIds
          : initialPoll.user_vote_option_id
            ? [initialPoll.user_vote_option_id]
            : [],
      };
    });
    // normalizePoll/initialPoll são derivados da assinatura acima.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propSignature, pollId, state.isVoting]);

  /**
   * Mutation para registrar voto (apenas uma vez)
   */
  const voteMutation = useMutation<
    VoteMutationResult,
    Error,
    string,
    { previousState: PollState }
  >({
    mutationFn: async (optionId: string) => {
      // ✅ FASE 2: Usar ProfileService.getRequiredActiveProfile() para contexto social
      const activeProfile = await profileService.getRequiredActiveProfile();

      // ✅ MIGRADO - Registrar voto usando PostsFacade.polls (SSOT v2.0)
      const result = await PostsFacade.polls.votePoll(
        pollId,
        optionId,
        activeProfile.id,
      );

      return {
        options: result.options.map((opt) => ({
          id: opt.id,
          text: opt.text,
          votes: sanitizeVoteCount(opt.votes),
          percentage: 0,
        })),
        total_votes: sanitizeVoteCount(result.total_votes),
        optionId,
      };
    },
    onMutate: async (optionId: string) => {
      // Salvar state anterior para rollback
      const previousState = { ...state };

      // Otimistic update (votos saneados antes de somar o voto novo)
      const updatedOptions = state.poll.options.map((opt) =>
        opt.id === optionId
          ? { ...opt, votes: sanitizeVoteCount(opt.votes) + 1 }
          : { ...opt, votes: sanitizeVoteCount(opt.votes) },
      );

      const results = resolvePollResults(
        updatedOptions,
        sanitizeVoteCount(state.poll.total_votes) + 1,
      );

      setState({
        poll: {
          ...state.poll,
          options: results.options.map(({ option, votes, percentage }) => ({
            ...option,
            votes,
            percentage,
          })),
          total_votes: results.totalVotes,
          user_voted: true,
          user_vote_option_id: state.selectedOptionIds[0] ?? optionId,
        },
        isVoting: true,
        hasVoted: true,
        selectedOptionIds: state.selectedOptionIds.includes(optionId)
          ? state.selectedOptionIds
          : [...state.selectedOptionIds, optionId],
      });

      return { previousState };
    },
    onSuccess: (data) => {
      // Atualizar com dados reais do servidor, saneados na mesma barreira
      const results = resolvePollResults(data.options, data.total_votes);

      setState((prev) => ({
        ...prev,
        poll: {
          ...prev.poll,
          options: results.options.map(({ option, votes, percentage }) => ({
            ...option,
            votes,
            percentage,
          })),
          total_votes: results.totalVotes,
          user_voted: true,
          user_vote_option_id: prev.selectedOptionIds[0] ?? data.optionId,
        },
        isVoting: false,
        selectedOptionIds: prev.selectedOptionIds.includes(data.optionId)
          ? prev.selectedOptionIds
          : [...prev.selectedOptionIds, data.optionId],
      }));

      // Invalidate cache do feed
      queryClient.invalidateQueries({ queryKey: communityFeedQueryKeys.root });
      queryClient.invalidateQueries({ queryKey: ["community-post"] });

      toast({
        title: "Voto registrado",
        description: "Seu voto foi computado com sucesso!",
      });
    },
    onError: (error: Error, _, context) => {
      // Rollback em caso de erro
      if (context?.previousState) {
        setState(context.previousState);
      }

      toast({
        title: "Erro ao votar",
        description:
          error.message ||
          "Não foi possível registrar seu voto. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  /**
   * Registra voto em uma opção (apenas uma vez)
   */
  const expiry = resolvePollExpiry(state.poll.expires_at, state.poll.ends_at);

  const vote = async (optionId: string) => {
    // Gate único (pollMath): múltipla escolha libera opções distintas,
    // escolha única mantém um voto por perfil, encerrada é fail-closed —
    // mesmo se algum consumidor chamar vote() fora do PollCard.
    const gate = resolvePollVoteGate({
      allowMultipleChoice: state.poll.allow_multiple_choice,
      selectedOptionIds: state.selectedOptionIds,
      optionId,
      expired: expiry.expired,
      isVoting: state.isVoting,
    });
    if (!gate.allowed) {
      if (gate.reason === "expired") {
        toast({
          title: "Enquete encerrada",
          description: "O prazo de votação desta enquete já terminou.",
          variant: "destructive",
        });
      } else if (gate.reason === "already_voted_option") {
        toast({
          title: "Você já votou nesta opção",
          description: state.poll.allow_multiple_choice
            ? "Escolha outra opção para votar também nela."
            : "Não é possível votar mais de uma vez na mesma enquete.",
          variant: "destructive",
        });
      } else if (gate.reason === "already_voted_single_choice") {
        toast({
          title: "Você já votou",
          description: "Não é possível votar mais de uma vez na mesma enquete.",
          variant: "destructive",
        });
      }
      return;
    }

    voteMutation.mutate(optionId);
  };

  /**
   * Verifica se a enquete está encerrada
   */
  const isExpired = () => expiry.expired;

  /**
   * Calcula tempo restante em formato legível
   */
  const getTimeRemaining = (): string => {
    if (!expiry.hasDeadline) {
      return "Sem prazo definido";
    }

    // Data declarada inválida: fail-closed, enquete tratada como encerrada
    if (!expiry.endDate) {
      return "Encerrada";
    }

    const endDate = expiry.endDate;
    const now = new Date();

    const diffMs = endDate.getTime() - now.getTime();

    if (diffMs <= 0) {
      return "Encerrada";
    }

    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) {
      return `${diffDays} dia${diffDays > 1 ? "s" : ""} restante${diffDays > 1 ? "s" : ""}`;
    }

    if (diffHours > 0) {
      return `${diffHours} hora${diffHours > 1 ? "s" : ""} restante${diffHours > 1 ? "s" : ""}`;
    }

    const diffMins = Math.floor(diffMs / (1000 * 60));
    return `${diffMins} minuto${diffMins > 1 ? "s" : ""} restante${diffMins > 1 ? "s" : ""}`;
  };

  return {
    poll: state.poll,
    isVoting: state.isVoting,
    hasVoted: state.hasVoted,
    selectedOptionIds: state.selectedOptionIds,
    allowMultipleChoice: state.poll.allow_multiple_choice,
    isExpired: isExpired(),
    timeRemaining: getTimeRemaining(),
    vote,
  };
}
