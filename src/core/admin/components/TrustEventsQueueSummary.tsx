import { TrendingDown } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { TrustPolicyDecision } from "@/core/trust";
import {
  getRiskVariant,
  renderProfileShortId,
} from "./TrustEventsQueue.constants";
import {
  actionLabel,
  cleanReasons,
  deriveAttentionState,
  formatAverageRating,
  formatCount,
  formatScore,
  riskLabel,
} from "./TrustEventsQueueSummary.model";

interface TrustEventsQueueSummaryProps {
  /** Total de perfis em atenção (não-confiáveis), antes do corte de exibição. */
  attentionTotal: number;
  attentionQueue: TrustPolicyDecision[];
}

export function TrustEventsQueueSummary({
  attentionTotal,
  attentionQueue,
}: TrustEventsQueueSummaryProps) {
  const state = deriveAttentionState(attentionTotal, attentionQueue.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingDown className="h-5 w-5 text-amber-600" />
          Score e reincidencia operacional
          {state.total !== null ? ` (${state.total})` : ""}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {state.kind === "inconsistent" && (
          <p role="alert" className="pb-4 text-sm text-muted-foreground">
            Leitura da fila de atenção inconsistente: o total não confere com
            os perfis exibidos. Recarregue para conferir.
          </p>
        )}
        {state.kind === "ready" && state.hidden > 0 && (
          <p className="pb-4 text-sm text-muted-foreground">
            Mostrando {attentionQueue.length} de {state.total} —{" "}
            {state.hidden}{" "}
            {state.hidden === 1
              ? "perfil em atenção não exibido"
              : "perfis em atenção não exibidos"}{" "}
            neste resumo.
          </p>
        )}
        {state.kind === "empty" ? (
          <p className="py-6 text-center text-muted-foreground">
            Nenhum perfil com risco operacional relevante nos eventos carregados.
          </p>
        ) : attentionQueue.length === 0 ? null : (
          <div className="grid gap-3 lg:grid-cols-2">
            {attentionQueue.map((decision, index) => {
              const reasons = cleanReasons(decision.reasons);
              return (
                <div
                  key={`${decision.profile_id}:${decision.role}:${index}`}
                  className="rounded-lg border p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={getRiskVariant(decision.risk_level)}>
                          {riskLabel(decision.risk_level)}
                        </Badge>
                        <Badge variant="outline">
                          {decision.role?.trim() || "papel desconhecido"}
                        </Badge>
                      </div>
                      <p className="mt-2 text-sm font-medium">
                        Perfil #
                        {decision.profile_id?.trim()
                          ? renderProfileShortId(decision.profile_id)
                          : "desconhecido"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Politica de despacho:{" "}
                        {decision.dispatch_policy?.trim() || "desconhecida"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-semibold">
                        {formatScore(decision.summary.reliability_score)}
                      </p>
                      <p className="text-xs text-muted-foreground">score</p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-md bg-muted p-2">
                      <p className="font-semibold">
                        {formatCount(decision.recurrence_30d)}
                      </p>
                      <p className="text-muted-foreground">30 dias</p>
                    </div>
                    <div className="rounded-md bg-muted p-2">
                      <p className="font-semibold">
                        {formatCount(decision.recurrence_90d)}
                      </p>
                      <p className="text-muted-foreground">90 dias</p>
                    </div>
                    <div className="rounded-md bg-muted p-2">
                      <p className="font-semibold">
                        {formatAverageRating(decision.summary.average_rating)}
                      </p>
                      <p className="text-muted-foreground">media</p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm">
                    Acao recomendada:{" "}
                    <span className="font-medium">
                      {actionLabel(decision.recommended_action)}
                    </span>
                  </p>
                  {reasons.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Motivos: {reasons.join(", ")}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
