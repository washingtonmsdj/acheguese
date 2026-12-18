import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { CommunityReportContentDialog } from "@/core/community/moderation";
import { useAppUrls } from "@/core/routing/hooks"; // ✅ SSOT URLs
import { useBusinessNavigation } from "@/core/business";
import { ProfessionalUrlService } from "@/core/professional/services/ProfessionalUrlService";
import { professionalPublicRoutes } from "@/core/professional/routes/professionalPublicRoutes";
import { useRecomendacaoDetail } from "@/core/community-recommendations/hooks/useRecomendacaoDetail";
import { QuestionCard } from "@/shared/components/recomendacoes/QuestionCard";
import { AnswersList } from "@/shared/components/recomendacoes/AnswersList";
import { AnswerForm } from "@/shared/components/recomendacoes/AnswerForm";

interface NavigableBusiness {
  id?: string | null;
  slug?: string | null;
}

export default function RecomendacaoDetailPage() {
  const navigate = useNavigate();
  const appUrls = useAppUrls(); // ✅ SSOT URLs
  const { navigateToBusiness } = useBusinessNavigation();

  const {
    // Data
    question,
    answers,
    answersHasMore,
    loading,
    notFound,
    loadError,
    answersError,
    retryLoad,
    retryAnswers,

    // Answer form
    answerText,
    setAnswerText,
    submitting,

    // Mentions
    mentionSearch,
    mentionResults,
    mentionError,
    mentionSearching,
    mentionSearchError,
    selectedPro,
    selectedBiz,
    showMention,
    setShowMention,

    // Computed
    isAuthor,

    // Actions
    submitAnswer,
    toggleLike,
    markBestAnswer,
    searchMentions,
    selectMention,
    clearMention,
    handleGoBack,
  } = useRecomendacaoDetail();

  // Report state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    id: string;
    type: "question" | "answer";
  } | null>(null);

  const handleReport = (id: string, type: "question" | "answer") => {
    setReportTarget({ id, type });
    setReportOpen(true);
  };

  const handleNavigateToProfessional = async (professionalId: string) => {
    const ctx =
      await ProfessionalUrlService.resolveByProfessionalDataId(professionalId);
    navigate(
      ctx
        ? ProfessionalUrlService.getCanonicalUrl(ctx)
        : professionalPublicRoutes.home(),
    );
  };

  const handleNavigateToBusiness = (business: NavigableBusiness) => {
    navigateToBusiness({
      id: business.id || "",
      slug: business.slug || "",
      is_premium: false,
    });
  };

  if (loading) {
    return (
      <div className="px-4 pt-16 space-y-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="p-4 text-center" role="alert">
        <p>Não foi possível carregar esta pergunta.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" onClick={retryLoad}>
            Tentar novamente
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(appUrls.community.recommendations)}
          >
            Voltar
          </Button>
        </div>
      </div>
    );
  }

  if (notFound || !question) {
    return (
      <div className="p-4 text-center">
        <p>Pergunta não encontrada.</p>
        <Button
          variant="outline"
          onClick={() => navigate(appUrls.community.recommendations)} // ✅ SSOT
          className="mt-4"
        >
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col pb-24">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b sticky top-0 bg-background z-10">
        <button
          onClick={handleGoBack}
          className="h-9 w-9 rounded-full bg-secondary flex items-center justify-center hover:bg-secondary/80 transition-colors"
          aria-label="Voltar"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold font-display">Pergunta</h1>
      </div>

      {/* Question */}
      <div className="relative">
        <QuestionCard
          question={question}
          onReport={() => handleReport(question.id, "question")}
        />
      </div>

      {/* Answers */}
      {answersError && (
        <div className="px-4 py-3 text-center" role="alert">
          <p className="text-sm text-muted-foreground">
            {answers.length > 0
              ? "Não foi possível atualizar as respostas; exibindo as já carregadas."
              : "Não foi possível carregar as respostas."}
          </p>
          <Button variant="outline" onClick={() => void retryAnswers()} className="mt-2">
            Tentar novamente
          </Button>
        </div>
      )}
      {!(answersError && answers.length === 0) && (
      <AnswersList
        answers={answers}
        hasMore={answersHasMore}
        isAuthor={isAuthor}
        onToggleLike={toggleLike}
        onMarkBest={markBestAnswer}
        onReport={(answerId) => handleReport(answerId, "answer")}
        onNavigateToProfessional={handleNavigateToProfessional}
        onNavigateToBusiness={handleNavigateToBusiness}
      />
      )}

      {mentionError && (
        <p className="px-4 py-2 text-sm text-muted-foreground" role="alert">
          Não foi possível buscar menções agora. Continue escrevendo ou tente de novo.
        </p>
      )}

      {/* Answer form */}
      <AnswerForm
        answerText={answerText}
        submitting={submitting}
        showMention={showMention}
        mentionSearch={mentionSearch}
        mentionResults={mentionResults}
        mentionError={mentionError}
        mentionSearching={mentionSearching}
        mentionSearchError={mentionSearchError}
        onRetryMentionSearch={() => void searchMentions(mentionSearch)}
        selectedPro={selectedPro}
        selectedBiz={selectedBiz}
        onAnswerTextChange={setAnswerText}
        onToggleMention={() => setShowMention(!showMention)}
        onMentionSearchChange={searchMentions}
        onSelectMention={selectMention}
        onClearMention={clearMention}
        onSubmit={submitAnswer}
      />

      {/* Report dialog */}
      {reportTarget && (
        <CommunityReportContentDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          targetType={reportTarget.type}
          targetId={reportTarget.id}
        />
      )}
    </div>
  );
}
