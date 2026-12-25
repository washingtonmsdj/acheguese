import React from "react";
import { Button } from "@/shared/components/ui/button";
import { usePollVote } from "@/core/community-feed/hooks/usePollVote";
import { Poll } from "@/shared/types/poll";
import {
  INLINE_STYLES,
  SPACING,
} from "@/core/community-feed/styles/communityDesignSystem";
import { Check, Clock } from "lucide-react";
import { cn } from "@/shared/utils/cn";
/**
 * Componente profissional de enquete
 * Exibe opções, permite votação e mostra resultados em tempo real
 *
 * Features:
 * - Votação com otimistic updates
 * - Barras de progresso animadas
 * - Indicador de tempo restante
 * - Estados: pode votar, já votou, encerrada
 * - Acessibilidade completa
 */

interface PollCardProps {
  pollId: string;
  poll: Poll;
  className?: string;
}

export function PollCard({ pollId, poll, className }: PollCardProps) {
  const {
    poll: currentPoll,
    isVoting,
    hasVoted,
    selectedOptionIds,
    allowMultipleChoice,
    isExpired,
    timeRemaining,
    vote,
  } = usePollVote({ pollId, initialPoll: poll });

  const showResults = hasVoted || isExpired;
  // Múltipla escolha: opções ainda não votadas seguem votáveis após o
  // primeiro voto; escolha única fecha tudo no primeiro voto.
  const canVoteOption = (optionId: string) =>
    !isExpired &&
    !isVoting &&
    !selectedOptionIds.includes(optionId) &&
    (allowMultipleChoice || !hasVoted);

  return (
    <div
      className={cn("community-subject space-y-3", className)}
      data-subject="enquete"
    >
      {/* Cabeçalho da enquete */}
      <div className="flex items-start justify-between gap-3">
        <h3
          className="text-base font-semibold leading-snug flex-1"
          style={INLINE_STYLES.textPrimary}
        >
          {currentPoll.question}
        </h3>

        {/* Indicador de tempo */}
        <div
          className="flex items-center gap-1.5 text-sm flex-shrink-0"
          style={isExpired ? INLINE_STYLES.textMuted : INLINE_STYLES.textCyan}
        >
          <Clock className="h-3.5 w-3.5" />
          <span className="font-medium">{timeRemaining}</span>
        </div>
      </div>

      {/* Opções da enquete */}
      <div className={SPACING.itemGapCompact}>
        {currentPoll.options.map((option) => {
          const isSelected = selectedOptionIds.includes(option.id);
          const isWinning =
            showResults &&
            option.votes ===
              Math.max(...currentPoll.options.map((o) => o.votes));

          return (
            <div key={option.id} className="relative">
              {/* Botão de opção (quando pode votar) */}
              {canVoteOption(option.id) ? (
                <Button
                  onClick={() => vote(option.id)}
                  disabled={isVoting}
                  className="w-full h-auto py-3 px-4 text-left justify-start min-h-12 text-base font-medium rounded-xl border bg-card text-foreground whitespace-normal hover:border-primary/40 hover:bg-accent"
                  variant="outline"
                >
                  <span className="flex w-full items-center justify-between gap-3">
                    <span className="truncate">{option.text}</span>
                    {showResults ? (
                      <span className="flex-shrink-0 text-xs font-bold">
                        {option.percentage}% ({option.votes})
                      </span>
                    ) : null}
                  </span>
                </Button>
              ) : (
                /* Resultado da opção (quando já votou ou encerrou) */
                <div
                  className="relative w-full py-3 px-4 rounded-lg border overflow-hidden"
                  style={{
                    borderColor: isSelected
                      ? "hsl(var(--primary) / 0.5)"
                      : "hsl(var(--border))",
                  }}
                >
                  {/* Barra de progresso */}
                  <div
                    className="absolute inset-0 transition-all duration-500 ease-out"
                    style={{
                      width: `${option.percentage}%`,
                      backgroundColor: isSelected
                        ? "hsl(var(--primary) / 0.16)"
                        : isWinning
                          ? "hsl(var(--primary) / 0.08)"
                          : "hsl(var(--muted))",
                    }}
                  />

                  {/* Conteúdo da opção */}
                  <div className="relative flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      {isSelected && (
                        <Check
                          className="h-4 w-4 flex-shrink-0"
                          style={INLINE_STYLES.textCyan}
                        />
                      )}
                      <span
                        className="break-words text-base font-medium"
                        style={INLINE_STYLES.textPrimary}
                      >
                        {option.text}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span
                        className="text-sm font-bold"
                        style={
                          isSelected
                            ? INLINE_STYLES.textCyan
                            : INLINE_STYLES.textPrimary
                        }
                      >
                        {option.percentage}%
                      </span>
                      <span className="text-sm" style={INLINE_STYLES.textMuted}>
                        ({option.votes})
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Rodapé com total de votos */}
      <div
        className="flex items-center justify-between text-sm pt-1"
        style={INLINE_STYLES.textSecondary}
      >
        <span>
          {currentPoll.total_votes} voto
          {currentPoll.total_votes !== 1 ? "s" : ""}
        </span>

        {allowMultipleChoice && !isExpired ? (
          <span style={INLINE_STYLES.textCyan}>
            Múltipla escolha: você pode votar em mais de uma opção
          </span>
        ) : hasVoted && !isExpired ? (
          <span className="inline-flex items-center gap-1" style={INLINE_STYLES.textCyan}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {allowMultipleChoice
              ? "Você votou — pode votar em outras opções"
              : "Você votou"}
          </span>
        ) : null}

        {isExpired && (
          <span style={INLINE_STYLES.textMuted}>Enquete encerrada</span>
        )}
      </div>
    </div>
  );
}
