import React, { useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Edit, Power, PowerOff } from "lucide-react";
import { PricingRuleDialog } from "./PricingRuleDialog";
import { pricingService } from "@/core/pricing/instance";
import { PricingError } from "@/core/pricing/types";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { logger } from "@/shared/utils/logger";
import { formatBrl } from "@/shared/utils/currency";
import { toast } from "sonner";
import type { PricingRule } from "@/core/pricing/types";
import { getFriendlyErrorMessage, getErrorDetails } from "@/shared/utils/friendlyError";

interface PricingRulesListProps {
  rules: PricingRule[];
  loading: boolean;
  // Erro da leitura (usePricingRules): erro nunca vira "nenhuma regra".
  error?: string | null;
  onRefetch: () => void;
}

function commercialStatusLabel(rule: PricingRule): string {
  return rule.metadata?.commercial_status === "approved"
    ? "Aprovada para produção"
    : "Provisória";
}

export function PricingRulesList({
  rules,
  loading,
  error = null,
  onRefetch,
}: PricingRulesListProps) {
  const { activeProfile, user } = useSessionContext();
  const [editingRule, setEditingRule] = useState<PricingRule | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const handleToggleActive = async (rule: PricingRule) => {
    const userId = activeProfile?.id ?? user?.id ?? null;
    if (!userId) {
      toast.error("Sessao administrativa indisponivel");
      return;
    }

    setActionLoading(rule.id);
    try {
      await pricingService.updateRule(
        rule.id,
        { isActive: !rule.isActive },
        userId,
      );
      toast.success(
        rule.isActive ? "Regra desativada" : "Regra ativada",
      );
      onRefetch();
    } catch (err: unknown) {
      const errorMessage = getFriendlyErrorMessage(err, "Não foi possível concluir agora. Tente novamente.");
      logger.error("Error toggling rule:", errorMessage);

      if (err instanceof PricingError && err.isConflict()) {
        toast.error("Conflito: já existe regra ativa para este modo");
      } else if (errorMessage.includes("Conflito") || errorMessage.includes("conflito")) {
        toast.error("Não é possível desativar a única regra ativa desta modalidade");
      } else if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        getErrorDetails(err).code === "23514"
      ) {
        toast.error("Não é possível desativar a única regra ativa desta modalidade");
      } else {
        toast.error(errorMessage || "Erro ao alterar regra");
      }
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (error && rules.length === 0) {
    return (
      <div className="text-center py-12 border rounded-lg bg-card space-y-3" role="alert">
        <p className="text-destructive font-medium">
          Não foi possível carregar as regras de precificação.
        </p>
        <p className="text-sm text-muted-foreground">
          {error} — isso não significa que não existam regras cadastradas.
        </p>
        <Button variant="outline" size="sm" onClick={onRefetch}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (rules.length === 0) {
    return (
      <div className="text-center py-12 border rounded-lg bg-card">
        <p className="text-muted-foreground">Nenhuma regra cadastrada</p>
      </div>
    );
  }

  const rulesByMode = rules.reduce((acc, rule) => {
    if (!acc[rule.mode]) acc[rule.mode] = [];
    acc[rule.mode].push(rule);
    return acc;
  }, {} as Record<string, PricingRule[]>);

  return (
    <>
      {error && (
        <div className="border border-destructive/50 rounded-lg bg-card p-4 mb-4 space-y-2" role="alert">
          <p className="text-sm text-destructive font-medium">
            A atualização das regras falhou: {error}
          </p>
          <p className="text-sm text-muted-foreground">
            A lista abaixo pode estar desatualizada.
          </p>
          <Button variant="outline" size="sm" onClick={onRefetch}>
            Tentar novamente
          </Button>
        </div>
      )}
      <div className="space-y-4">
        {Object.entries(rulesByMode).map(([mode, modeRules]) => (
          <div key={mode} className="border rounded-lg bg-card">
            <div className="p-4 border-b bg-muted/50">
              <h3 className="font-semibold text-foreground capitalize">
                {mode === "ride" && "Corrida"}
                {mode === "delivery" && "Entrega"}
                {mode === "mototaxi" && "Mototáxi"}
                {mode === "motoboy" && "Motoboy"}
                {!["ride", "delivery", "mototaxi", "motoboy"].includes(mode) && mode}
              </h3>
            </div>
            <div className="divide-y">
              {modeRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-4 flex items-center justify-between hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-foreground">
                        {rule.name}
                      </span>
                      <Badge variant={rule.isActive ? "default" : "secondary"}>
                        {rule.isActive ? "Ativa" : "Inativa"}
                      </Badge>
                      <Badge
                        variant={
                          rule.metadata?.commercial_status === "approved"
                            ? "default"
                            : "outline"
                        }
                      >
                        {commercialStatusLabel(rule)}
                      </Badge>
                      {rule.peakHourMultipliers &&
                        Object.keys(rule.peakHourMultipliers).length > 0 && (
                          <Badge variant="outline">
                            {Object.keys(rule.peakHourMultipliers).length}{" "}
                            multiplicadores
                          </Badge>
                        )}
                      {rule.additionalFees && rule.additionalFees.length > 0 && (
                        <Badge variant="outline">
                          {rule.additionalFees.length} taxas
                        </Badge>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground space-y-1">
                      <div className="flex gap-4 flex-wrap">
                        <span>Base: {formatBrl(rule.baseFare)}</span>
                        <span>Por km: {formatBrl(rule.pricePerKm)}</span>
                        <span>Por min: {formatBrl(rule.pricePerMinute)}</span>
                      </div>
                      <div className="flex gap-4 flex-wrap">
                        <span>Mínimo: {formatBrl(rule.minimumFare)}</span>
                        {rule.maximumFare && (
                          <span>Máximo: {formatBrl(rule.maximumFare)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingRule(rule)}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleActive(rule)}
                      disabled={actionLoading === rule.id}
                    >
                      {rule.isActive ? (
                        <PowerOff className="h-4 w-4 text-destructive" />
                      ) : (
                        <Power className="h-4 w-4 text-success" />
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {editingRule && (
        <PricingRuleDialog
          open={!!editingRule}
          onOpenChange={(open) => !open && setEditingRule(null)}
          rule={editingRule}
          onSuccess={() => {
            setEditingRule(null);
            onRefetch();
          }}
        />
      )}
    </>
  );
}
