import { Mail } from "lucide-react";
import {
  deliveryAuditStatusPresentation,
  formatDeliveryAuditDate,
  resolveDeliveryAuditView,
} from "./AdminNotificationsDeliveryAudit.model";
import type { AdminEmailDeliveryAuditResult } from "@/core/admin/services/AdminNotificationsService";
import {
  AdminDataState,
  AdminErrorState,
  AdminSectionCard,
  AdminTable,
} from "@/core/admin/components";
import { Badge } from "@/shared/components/ui/badge";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

interface AdminNotificationsDeliveryAuditProps {
  deliveryAudit?: AdminEmailDeliveryAuditResult;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

export function AdminNotificationsDeliveryAudit({
  deliveryAudit,
  isLoading,
  isError,
  onRetry,
}: AdminNotificationsDeliveryAuditProps) {
  const view = resolveDeliveryAuditView({
    isError,
    isLoading,
    rowCount: deliveryAudit?.data.length,
  });
  return (
    <AdminSectionCard
      title="Auditoria de entrega (e-mail)"
      description="Eventos recentes de `email_logs` para governanca de envio, entrega e falhas."
      icon={Mail}
    >
      {view === "error" ? (
        <AdminErrorState
          title="Falha ao carregar auditoria de entrega"
          description="A leitura canonica de `email_logs` nao ficou disponivel."
          onRetry={onRetry}
        />
      ) : (
        <>
          {view === "error-with-data" ? (
            <AdminErrorState
              className="mb-4"
              title="Falha ao atualizar auditoria de entrega"
              description="Exibindo a ultima leitura confirmada de `email_logs`."
              onRetry={onRetry}
            />
          ) : null}
          <AdminDataState
            loading={view === "loading"}
            isEmpty={view === "empty"}
            emptyTitle="Sem eventos de entrega"
            emptyDescription="Nao foram encontrados registros recentes em `email_logs`."
          >
          <AdminTable>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Template</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Assunto</TableHead>
                <TableHead>Data</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deliveryAudit?.data.map((item, index) => {
                const status = deliveryAuditStatusPresentation(item.status);
                return (
                <TableRow key={`${item.id}-${index}`}>
                  <TableCell className="font-medium">{item.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{item.template}</Badge>
                  </TableCell>
                  <TableCell>
                    {status.kind === "failure" ? (
                      <Badge variant="destructive">{status.label}</Badge>
                    ) : status.kind === "success" ? (
                      <Badge className="bg-emerald-600 hover:bg-emerald-600">
                        {status.label}
                      </Badge>
                    ) : (
                      <Badge variant="outline">{status.label}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[280px] truncate">{item.subject}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDeliveryAuditDate(item.createdAt)}
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
            </AdminTable>
          </AdminDataState>
        </>
      )}
    </AdminSectionCard>
  );
}
