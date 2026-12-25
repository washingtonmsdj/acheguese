/**
 * SuspensionHistoryDialog
 *
 * Dialog com histórico de suspensões.
 *
 * Fail-closed (onda318b): o histórico chega de leitura administrativa e pode
 * vir fora do contrato (ação nova/desconhecida do servidor, data ilegível,
 * autor vazio, registro duplicado ou lista não-array). Nada disso pode
 * quebrar o painel nem virar fato: ação só vira rótulo se for literal exato
 * conhecido, data só aparece se for parseável, autor ausente é "não
 * informado" (nunca inventado), duplicado por id não dobra a suspensão, e
 * lista ilegível é "indisponível" — nunca "nenhum histórico".
 */

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  History,
  Loader2,
  CheckCircle,
  XCircle,
  ShieldCheck,
  ShieldX,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { SuspensionHistoryDialogProps } from "../../sections/types";
import { formatDateTime } from "../../utils";

type HistoryAction = SuspensionHistoryDialogProps["history"][number]["action"];

const ACTION_META: Record<
  HistoryAction,
  { label: string; icon: typeof CheckCircle; cardClass: string }
> = {
  approved: {
    label: "Cadastro aprovado",
    icon: ShieldCheck,
    cardClass: "bg-emerald-500/5 border-emerald-500",
  },
  rejected: {
    label: "Cadastro rejeitado",
    icon: ShieldX,
    cardClass: "bg-rose-500/5 border-rose-500",
  },
  suspended: {
    label: "Suspenso",
    icon: XCircle,
    cardClass: "bg-red-500/5 border-red-500",
  },
  reactivated: {
    label: "Reativado",
    icon: CheckCircle,
    cardClass: "bg-green-500/5 border-green-500",
  },
  set_online: {
    label: "Marcado online",
    icon: ToggleRight,
    cardClass: "bg-cyan-500/5 border-cyan-500",
  },
  set_offline: {
    label: "Marcado offline",
    icon: ToggleLeft,
    cardClass: "bg-zinc-500/5 border-zinc-500",
  },
};

interface ProvenEntry {
  id: string;
  action: HistoryAction;
  adminName: string | null;
  reason: string | null;
  createdAt: string;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseEntry(value: unknown): ProvenEntry | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;

  const id = nonEmptyString(entry.id);
  // hasOwnProperty: "constructor"/"__proto__" vindos do servidor não podem
  // resolver para membro do protótipo e quebrar a renderização.
  const action =
    typeof entry.action === "string" &&
    Object.prototype.hasOwnProperty.call(ACTION_META, entry.action)
      ? (entry.action as HistoryAction)
      : null;
  const createdAt = nonEmptyString(entry.created_at);
  if (!id || !action || !createdAt) return null;
  if (Number.isNaN(new Date(createdAt).getTime())) return null;

  return {
    id,
    action,
    adminName: nonEmptyString(entry.admin_name),
    reason: nonEmptyString(entry.reason),
    createdAt,
  };
}

export function SuspensionHistoryDialog({
  open,
  onOpenChange,
  history,
  loading,
}: SuspensionHistoryDialogProps) {
  const isLoading = loading === true;
  const historyProven = Array.isArray(history);

  const entries: ProvenEntry[] = [];
  let dropped = 0;
  if (historyProven) {
    const seenIds = new Set<string>();
    for (const raw of history) {
      const entry = parseEntry(raw);
      if (!entry || seenIds.has(entry.id)) {
        dropped += 1;
        continue;
      }
      seenIds.add(entry.id);
      entries.push(entry);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-blue-500" />
            Histórico de Suspensões
          </DialogTitle>
          <DialogDescription>
            Suspensões e reativações registradas para este motorista
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : !historyProven || (entries.length === 0 && dropped > 0) ? (
          <div className="flex flex-col items-center justify-center py-12">
            <History className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground">
              Histórico de suspensão indisponível
            </p>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <History className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground">
              Nenhum histórico de suspensão encontrado
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[400px] overflow-y-auto">
            {dropped > 0 ? (
              <p className="text-sm text-muted-foreground">
                Alguns registros do histórico não puderam ser exibidos.
              </p>
            ) : null}
            {entries.map((entry) => {
              const meta = ACTION_META[entry.action];
              const Icon = meta.icon;
              return (
                <div
                  key={entry.id}
                  className={cn("p-4 rounded-lg border-l-4", meta.cardClass)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <Icon className="h-4 w-4 text-foreground" />
                        <span className="font-semibold">{meta.label}</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Por: {entry.adminName ?? "não informado"}
                      </p>
                      {entry.reason ? (
                        <p className="text-sm mt-2 p-2 rounded bg-secondary/50">
                          <span className="font-medium">Motivo:</span>{" "}
                          {entry.reason}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      {formatDateTime(entry.createdAt)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
