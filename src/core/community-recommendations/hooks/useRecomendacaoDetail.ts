/**
 * useRecomendacaoDetail — Hook para detalhes de perguntas e respostas Q&A
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useToast } from "@/shared/hooks/use-toast";
import { useSessionContext } from "@/core/session";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { logger } from "@/shared/utils/logger";
import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";
import { createSearchRequestGate } from "@/shared/utils/searchRequestGate";
import type {
  CommunityQuestion,
  CommunityAnswer,
  MentionResult,
} from "@/core/community-recommendations/qa-types";

export type Question = CommunityQuestion;
export type Answer = CommunityAnswer;

export function useRecomendacaoDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, activeProfile } = useSessionContext();
  const appUrls = useAppUrls();

  const [question, setQuestion] = useState<CommunityQuestion | null>(null);
  const [answers, setAnswers] = useState<CommunityAnswer[]>([]);
  const [answersHasMore, setAnswersHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // Erro de carga != pergunta inexistente / zero respostas (onda 286B).
  const [loadError, setLoadError] = useState(false);
  const [answersError, setAnswersError] = useState(false);

  const [answerText, setAnswerText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [mentionSearch, setMentionSearch] = useState("");
  const [mentionResults, setMentionResults] = useState<MentionResult[]>([]);
  // Erro visivel das mencoes (onda 21): "erro" = busca falhou,
  // "parcial" = uma fonte falhou e a lista pode estar incompleta.
  const [mentionError, setMentionError] = useState<"erro" | "parcial" | null>(null);
  // Erro de busca ≠ "nenhuma indicação" (onda 317B): estados próprios
  // para a tela distinguir buscando / erro / vazio de verdade.
  const [mentionSearching, setMentionSearching] = useState(false);
  const [mentionSearchError, setMentionSearchError] = useState(false);
  const [selectedPro, setSelectedPro] = useState<string | null>(null);
  const [selectedBiz, setSelectedBiz] = useState<string | null>(null);
  const [showMention, setShowMention] = useState(false);
  // Portão anti-obsoleto do autocomplete de menções (onda 12): a busca
  // dispara a cada tecla, sem debounce — resposta lenta de um termo
  // anterior não pode sobrescrever as sugestões do termo atual, nem
  // repovoar a lista depois de selecionar/limpar/desmontar.
  const mentionGateRef = useRef(createSearchRequestGate());
  // Portão anti-obsoleto da leitura do detalhe (onda 319B): trocar de
  // pergunta sem desmontar o hook não pode deixar a leitura lenta da
  // anterior sobrescrever pergunta/respostas da atual — o usuário
  // responderia mirando o id novo com a tela da pergunta errada.
  const detailGateRef = useRef(createSearchRequestGate());
  const currentIdRef = useRef(id);

  useEffect(() => () => {
    mentionGateRef.current.invalidate();
    detailGateRef.current.invalidate();
  }, []);

  const loadAnswers = useCallback(
    async (token?: number) => {
      if (!id) return;
      const requestToken = token ?? detailGateRef.current.begin();
      try {
        const answersPage = await CommunityQAService.getAnswersByQuestionId(id, user?.id);
        if (!detailGateRef.current.isCurrent(requestToken)) return;
        setAnswers(answersPage.items);
        setAnswersHasMore(answersPage.hasMore);
        setAnswersError(false);
      } catch (error) {
        if (!detailGateRef.current.isCurrent(requestToken)) return;
        // Preserva as respostas já exibidas; a UI sinaliza stale/erro em
        // vez de afirmar "0 respostas". Não relança: quem acabou de
        // responder não recebe "erro ao responder" por falha de releitura.
        logger.error("Error loading answers:", error);
        setAnswersError(true);
      }
    },
    [id, user?.id],
  );

  const loadQuestion = useCallback(async () => {
    if (!id) return;
    const token = detailGateRef.current.begin();
    setLoading(true);
    setLoadError(false);
    setNotFound(false);
    try {
      const questionData = await CommunityQAService.getQuestionById(id);
      if (!detailGateRef.current.isCurrent(token)) return;
      if (!questionData) {
        setNotFound(true);
        return;
      }
      setQuestion(questionData);
      await loadAnswers(token);
    } catch (error) {
      if (!detailGateRef.current.isCurrent(token)) return;
      logger.error("Error loading question:", error);
      setLoadError(true);
    } finally {
      if (detailGateRef.current.isCurrent(token)) setLoading(false);
    }
  }, [id, loadAnswers]);

  const previousIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    currentIdRef.current = id;
    if (previousIdRef.current !== id) {
      previousIdRef.current = id;
      // Nada da pergunta anterior atravessa a troca: nem a tela, nem o
      // rascunho/menção que iriam para a resposta da outra pergunta.
      // (Só na troca de id — revalidação da mesma pergunta não apaga
      // rascunho.)
      detailGateRef.current.invalidate();
      mentionGateRef.current.invalidate();
      setQuestion(null);
      setAnswers([]);
      setAnswersHasMore(false);
      setNotFound(false);
      setLoadError(false);
      setAnswersError(false);
      setMentionError(null);
      setMentionSearching(false);
      setMentionSearchError(false);
      setLoading(true);
      setAnswerText("");
      setSubmitting(false);
      setMentionSearch("");
      setMentionResults([]);
      setSelectedPro(null);
      setSelectedBiz(null);
      setShowMention(false);
    }
    loadQuestion();
  }, [id, loadQuestion]);

  const submitAnswer = async (): Promise<boolean> => {
    if (!user) {
      toast({ title: "Faça login para responder", variant: "destructive" });
      navigate(appUrls.auth.login);
      return false;
    }
    if (!activeProfile) {
      toast({ title: "Selecione um perfil ativo para responder", variant: "destructive" });
      return false;
    }
    if (!answerText.trim()) return false;

    const submittedForId = id;
    setSubmitting(true);
    try {
      const newAnswer = await CommunityQAService.createAnswer({
        question_id: id!,
        texto: answerText.trim(),
        professional_id: selectedPro || null,
        business_id: selectedBiz || null,
      });
      if (!newAnswer) throw new Error("Failed to create answer");
      // Trocou de pergunta durante o envio: a resposta gravou na
      // pergunta certa, mas não pode limpar rascunho nem recarregar
      // respostas na tela da pergunta nova.
      if (currentIdRef.current !== submittedForId) return true;
      setAnswerText("");
      setSelectedPro(null);
      setSelectedBiz(null);
      setShowMention(false);
      toast({ title: "Resposta enviada!" });
      await loadAnswers();
      return true;
    } catch (error) {
      logger.error("Error submitting answer:", error);
      toast({ title: "Erro ao responder", variant: "destructive" });
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const toggleLike = async (answerId: string) => {
    if (!user || !activeProfile) {
      toast({
        title: user ? "Selecione um perfil ativo para curtir" : "Faça login para curtir",
        variant: "destructive",
      });
      return;
    }
    try {
      const result = await CommunityQAService.toggleAnswerLike(answerId);
      setAnswers((prev) =>
        prev.map((a) =>
          a.id === answerId
            ? { ...a, liked: result.liked, curtidas: result.newCount }
            : a,
        ),
      );
    } catch (error) {
      logger.error("Error toggling answer like:", error);
      toast({ title: "Erro ao curtir. Tente novamente.", variant: "destructive" });
    }
  };

  const markBestAnswer = async (answerId: string) => {
    if (!user || question?.autor_id !== activeProfile?.id) return;
    try {
      await CommunityQAService.markBestAnswer(id!, answerId);
      toast({ title: "Melhor resposta marcada!" });
      loadQuestion();
    } catch (error) {
      logger.error("Error marking best answer:", error);
      toast({
        title: "Erro ao marcar melhor resposta. Tente novamente.",
        variant: "destructive",
      });
    }
  };

  const searchMentions = async (query: string) => {
    setMentionSearch(query);
    if (query.length < 2) {
      mentionGateRef.current.invalidate();
      setMentionResults([]);
      setMentionError(null);
      setMentionSearching(false);
      setMentionSearchError(false);
      return;
    }
    const token = mentionGateRef.current.begin();
    setMentionSearching(true);
    setMentionSearchError(false);
    try {
      const { results, partialError } =
        await CommunityQAService.searchMentions(query);
      if (mentionGateRef.current.isCurrent(token)) {
        setMentionResults(results);
        setMentionError(partialError ? "parcial" : null);
        setMentionSearching(false);
      }
    } catch (error) {
      if (mentionGateRef.current.isCurrent(token)) {
        logger.error("Error searching mentions:", error);
        setMentionResults([]);
        setMentionError("erro");
        setMentionSearching(false);
        setMentionSearchError(true);
      }
    }
  };

  const selectMention = (result: MentionResult) => {
    mentionGateRef.current.invalidate();
    if (result.type === "professional") {
      setSelectedPro(result.id);
      setSelectedBiz(null);
    } else {
      setSelectedBiz(result.id);
      setSelectedPro(null);
    }
    setShowMention(false);
    setMentionSearch("");
    setMentionResults([]);
    setMentionError(null);
    setMentionSearching(false);
    setMentionSearchError(false);
  };

  const clearMention = () => { setSelectedPro(null); setSelectedBiz(null); };
  const handleGoBack = () => navigate(-1);
  const isAuthor = activeProfile?.id === question?.autor_id;

  return {
    question, answers, answersHasMore, loading, notFound, loadError, answersError,
    retryLoad: loadQuestion, retryAnswers: loadAnswers, user,
    answerText, setAnswerText, submitting,
    mentionSearch, mentionResults, mentionError, mentionSearching, mentionSearchError, selectedPro, selectedBiz, showMention, setShowMention,
    isAuthor,
    submitAnswer, toggleLike, markBestAnswer, searchMentions, selectMention, clearMention, handleGoBack,
  };
}

