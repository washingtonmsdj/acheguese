import { format } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import { CheckCircle, Trash2, XCircle } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { getAlertCategoryLabel } from "@/core/community/alerts";
import { getAlertStatusBadge } from "./AdminCommunityAlertBadges";
import type { AlertAdminItem } from "./AdminCommunityAlerts.types";
import {
  alertCreatedAt,
  alertDescriptionLabel,
  alertLocationLabel,
  alertReportCount,
  deriveAlertsPagination,
  deriveAlertsTableState,
  type AlertsPageData,
} from "./AdminCommunityAlertsTable.model";

interface AdminCommunityAlertsTableProps {
  alertsData?: AlertsPageData;
  isLoading: boolean;
  page: number;
  isModerationPending: boolean;
  onPageChange: (page: number) => void;
  onClearReview: (alertId: string) => void;
  onEndAlert: (alertId: string) => void;
  onOpenRemoveDialog: (alert: AlertAdminItem) => void;
}

export function AdminCommunityAlertsTable({
  alertsData,
  isLoading,
  page,
  isModerationPending,
  onPageChange,
  onClearReview,
  onEndAlert,
  onOpenRemoveDialog,
}: AdminCommunityAlertsTableProps) {
  const state = deriveAlertsTableState(alertsData, isLoading);
  const pagination = deriveAlertsPagination(alertsData, page);

  return (
    <Card>
      <CardContent className="pt-6">
        {state.kind === "loading" ? (
          <div className="py-8 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
          </div>
        ) : state.kind === "no-reading" ? (
          <p role="alert" className="py-8 text-center text-sm text-destructive">
            Não foi possível carregar os alertas. Isso não significa que não
            existam alertas — tente recarregar a leitura.
          </p>
        ) : state.kind === "empty" ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhum alerta encontrado nesta leitura.
          </p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Localizacao</TableHead>
                  <TableHead>Descricao</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reports</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead className="text-right">Acoes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {state.rows.map((alert) => {
                  const category = getAlertCategoryLabel(alert.category);
                  const location = alertLocationLabel(alert);
                  const description = alertDescriptionLabel(alert);
                  const reportCount = alertReportCount(alert.report_count);
                  const createdAt = alertCreatedAt(alert.created_at);
                  return (
                    <TableRow key={alert.id}>
                      <TableCell className="font-medium">{category}</TableCell>
                      <TableCell>
                        <div className="text-sm">
                          <div>{location.primary}</div>
                          {location.secondary && (
                            <div className="text-muted-foreground">
                              {location.secondary}
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {description}
                      </TableCell>
                      <TableCell>
                        {getAlertStatusBadge(alert.status)}
                        {alert.under_review && (
                          <Badge variant="outline" className="ml-2">
                            Em Revisao
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {reportCount === null ? (
                          <span className="text-muted-foreground">—</span>
                        ) : reportCount > 0 ? (
                          <Badge variant="destructive">{reportCount}</Badge>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {createdAt
                          ? format(createdAt, "dd/MM/yyyy HH:mm", {
                              locale: ptBR,
                            })
                          : "Data desconhecida"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {alert.under_review && alert.status === "ativo" && (
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Aprovar alerta de ${category}: ${description}`}
                              title="Aprovar alerta"
                              onClick={() => onClearReview(alert.id)}
                              disabled={isModerationPending}
                            >
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                          )}

                          {alert.status === "ativo" && (
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Encerrar alerta de ${category}: ${description}`}
                              title="Encerrar alerta"
                              onClick={() => onEndAlert(alert.id)}
                              disabled={isModerationPending}
                            >
                              <XCircle className="h-4 w-4" />
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant="destructive"
                            aria-label={`Remover alerta de ${category}: ${description}`}
                            title="Remover alerta"
                            onClick={() => onOpenRemoveDialog(alert)}
                            disabled={isModerationPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {pagination && (
              <div className="mt-4 flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  Pagina {pagination.currentPage} de {pagination.totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!pagination.canPrevious}
                    onClick={() =>
                      onPageChange(pagination.currentPage - 1)
                    }
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!pagination.canNext}
                    onClick={() => onPageChange(pagination.currentPage + 1)}
                  >
                    Proxima
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
