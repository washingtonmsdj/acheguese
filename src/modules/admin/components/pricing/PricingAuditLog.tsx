import React from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import { usePricingAuditLog } from "../../hooks/usePricingAuditLog";
import type { ComponentProps } from "react";

export function PricingAuditLog() {
  const { logs, loading, error, refetch } = usePricingAuditLog(20);
  const typedLogs = logs as Array<{ id: string; action: string; created_at: string; new_values?: Record<string, unknown> }>;
  type BadgeVariant = ComponentProps<typeof Badge>["variant"];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error && typedLogs.length === 0) {
    return (
      <div className="text-center py-8 space-y-3" role="alert">
        <p className="text-sm text-destructive font-medium">
          Não foi possível carregar a auditoria de precificação.
        </p>
        <p className="text-sm text-muted-foreground">
          {error} — isso não significa que não haja registros de auditoria.
        </p>
        <Button variant="outline" size="sm" onClick={refetch}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (typedLogs.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted-foreground">
          Nenhum registro de auditoria
        </p>
      </div>
    );
  }

  const getActionLabel = (action: string) => {
    const labels: Record<string, string> = {
      rule_created: "Criada",
      rule_updated: "Atualizada",
      rule_activated: "Ativada",
      rule_deactivated: "Desativada",
    };
    return Object.entries(labels).find(([key]) => key === action)?.[1] ?? action;
  };

  const getActionColor = (action: string): BadgeVariant => {
    if (action === "rule_created") return "default";
    if (action === "rule_activated") return "default";
    if (action === "rule_deactivated") return "destructive";
    return "secondary";
  };

  return (
    <div className="space-y-3">
      {error && (
        <div className="border border-destructive/50 rounded-lg p-3 space-y-2" role="alert">
          <p className="text-sm text-destructive font-medium">
            A atualização da auditoria falhou: {error}
          </p>
          <p className="text-sm text-muted-foreground">
            Os registros abaixo podem estar desatualizados.
          </p>
          <Button variant="outline" size="sm" onClick={refetch}>
            Tentar novamente
          </Button>
        </div>
      )}
      <h3 className="font-semibold text-sm text-foreground">
        Histórico de Alterações
      </h3>
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {typedLogs.map((log) => (
          <div
            key={log.id}
            className="p-3 rounded-lg border bg-card text-sm space-y-1"
          >
            <div className="flex items-center justify-between">
              <Badge variant={getActionColor(log.action)}>
                {getActionLabel(log.action)}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(log.created_at), {
                  addSuffix: true,
                  locale: ptBR,
                })}
              </span>
            </div>
            {log.new_values?.name && (
              <p className="text-foreground font-medium">
                {String(log.new_values.name)}
              </p>
            )}
            {log.new_values?.mode && (
              <p className="text-xs text-muted-foreground capitalize">
                Modo: {String(log.new_values.mode)}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}



