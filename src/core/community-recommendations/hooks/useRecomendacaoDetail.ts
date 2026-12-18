/* eslint-disable react-hooks/exhaustive-deps */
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
  const [selectedPro, setSelectedPro] = useState<string | null>(null);
  const [selectedBiz, setSelectedBiz] = useState<string | null>(null);
  const [showMention, setShowMention] = useState(false);
  // Portão anti-obsoleto do autocomplete de menções (onda 12): a busca
  // dispara a cada tecla, sem debounce — resposta lenta de um termo
  // anterior não pode sobrescrever as sugestões do termo atual, nem
  // repovoar a lista depois de selecionar/limpar/desmontar.
  const mentionGateRef = useRef(createSearchRequestGate());

  useEffect(() => () => {
    mentionGateRef.current.invalidate();
  }, []);

  const loadQuestion = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(false);
    setNotFound(false);
    try {
      const questionData = await CommunityQAService.getQuestionById(id);
      if (!questionData) {
        setNotFound(true);
        return;
      }
      setQuestion(questionData);
      await loadAnswers();
    } catch (error) {
      logger.error("Error loading question:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadQuestion();
  }, [loadQuestion]);

  const loadAnswers = async () => {
    if (!id) return;
    try {
      const answersData = await CommunityQAService.getAnswersByQuestionId(id, user?.id);
      setAnswers(answersData);
      setAnswersError(false);
    } catch (error) {
      // Preserva as respostas já exibidas; a UI sinaliza stale/erro em
      // vez de afirmar "0 respostas". Não relança: quem acabou de
      // responder não recebe "erro ao responder" por falha de releitura.
      logger.error("Error loading answers:", error);
      setAnswersError(true);
    }
  };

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

    setSubmitting(true);
    try {
      const newAnswer = await CommunityQAService.createAnswer({
        question_id: id!,
        texto: answerText.trim(),
        professional_id: selectedPro || null,
        business_id: selectedBiz || null,
      });
      if (!newAnswer) throw new Error("Failed to create answer");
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
      return;
    }
    const token = mentionGateRef.current.begin();
    try {
      const { results, partialError } =
        await CommunityQAService.searchMentions(query);
      if (mentionGateRef.current.isCurrent(token)) {
        setMentionResults(results);
        setMentionError(partialError ? "parcial" : null);
      }
    } catch {
      if (mentionGateRef.current.isCurrent(token)) {
        setMentionResults([]);
        setMentionError("erro");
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
  };

  const clearMention = () => { setSelectedPro(null); setSelectedBiz(null); };
  const handleGoBack = () => navigate(-1);
  const isAuthor = activeProfile?.id === question?.autor_id;

  return {
    question, answers, loading, notFound, loadError, answersError,
    retryLoad: loadQuestion, retryAnswers: loadAnswers, user,
    answerText, setAnswerText, submitting,
    mentionSearch, mentionResults, mentionError, selectedPro, selectedBiz, showMention, setShowMention,
    isAuthor,
    submitAnswer, toggleLike, markBestAnswer, searchMentions, selectMention, clearMention, handleGoBack,
  };
}

