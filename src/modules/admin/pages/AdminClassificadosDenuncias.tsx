import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { useToast } from "@/shared/hooks/use-toast";
import { TrustEventsQueue } from "@/core/admin/components/TrustEventsQueue";
import {
  CLASSIFIED_REPORT_REASON_OPTIONS,
  classifiedReportService,
  type ClassifiedReport,
  type ClassifiedReportModerationStatus,
} from "@/core/classifieds/services";
import { REPORT_STATUS } from "@/shared/types/constants";

/**
 * Onda 280 — fecha o circuito da denuncia de anuncio.
 * createReport grava em classified_reports e o badge contava
 * pendentes, mas esta pagina so mostrava trust_events de
 * comentarios (travada): a denuncia do anuncio nao aparecia em
 * fila nenhuma e updateReportStatus nao tinha chamador. Agora a
 * fila de anuncios e a primeira secao (ancora #denuncias-anuncios,
 * destino do link federado) e a de comentarios segue abaixo
 * (#denuncias-comentarios, destino do card de trust).
 */

type StatusFilter = ClassifiedReport["status"] | "all";

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: REPORT_STATUS.PENDING, label: "Pendentes" },
  { value: REPORT_STATUS.REVIEWED, label: "Em análise" },
  { value: REPORT_STATUS.RESOLVED, label: "Resolvidas" },
  { value: REPORT_STATUS.DISMISSED, label: "Descartadas" },
  { value: "all", label: "Todas" },
];

const STATUS_LABELS: Record<ClassifiedReport["status"], string> = {
  [REPORT_STATUS.PENDING]: "Pendente",
  [REPORT_STATUS.REVIEWED]: "Em análise",
  [REPORT_STATUS.RESOLVED]: "Resolvida",
  [REPORT_STATUS.DISMISSED]: "Descartada",
};

const ACTIONS: Array<{
  status: ClassifiedReportModerationStatus;
  label: string;
}> = [
  { status: REPORT_STATUS.REVIEWED, label: "Marcar em análise" },
  { status: REPORT_STATUS.RESOLVED, label: "Resolver" },
  { status: REPORT_STATUS.DISMISSED, label: "Descartar" },
];

function reasonLabel(reason: ClassifiedReport["reason"]): string {
  return (
    CLASSIFIED_REPORT_REASON_OPTIONS.find((option) => option.id === reason)
      ?.label ?? reason
  );
}

function ClassifiedReportsQueue() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>(REPORT_STATUS.PENDING);

  const query = useQuery({
    queryKey: ["admin-classified-reports", status],
    queryFn: () =>
      classifiedReportService.listReports(
        status === "all" ? undefined : status,
      ),
  });

  const moderate = useMutation({
    mutationFn: (input: {
      reportId: string;
      status: ClassifiedReportModerationStatus;
    }) => classifiedReportService.updateReportStatus(input.reportId, input.status),
    onSuccess: async () => {
      toast({ title: "Denúncia atualizada" });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["admin-classified-reports"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["admin-pending-reports-count"],
        }),
      ]);
    },
    onError: () => {
      toast({
        title: "Erro ao moderar denúncia",
        description: "A denúncia continua como estava. Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const reports = query.data ?? [];

  return (
    <Card id="denuncias-anuncios">
      <CardHeader>
        <CardTitle className="text-2xl font-bold font-display">
          Denuncias de anuncios
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por status">
          {STATUS_OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={status === option.value ? "default" : "outline"}
              onClick={() => setStatus(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>

        {query.isLoading ? (
          <p className="text-sm text-muted-foreground">
            Carregando denuncias de anuncios...
          </p>
        ) : query.isError ? (
          <div role="alert" className="text-sm">
            <p className="font-semibold">
              Não foi possível carregar as denúncias de anúncios
            </p>
            <p className="text-muted-foreground mb-3">
              Algo falhou ao buscar a fila. Isso não significa fila vazia.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void query.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma denuncia de anuncio neste filtro.
          </p>
        ) : (
          <ul className="divide-y">
            {reports.map((report) => (
              <li key={report.id} className="py-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">{reasonLabel(report.reason)}</span>
                  <span className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
                    {STATUS_LABELS[report.status]}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(report.created_at).toLocaleString("pt-BR")} ·
                    anuncio {report.classified_id.slice(0, 8)} · denunciante{" "}
                    {report.reporter_id.slice(0, 8)}
                  </span>
                </div>
                {report.description ? (
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                    {report.description}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" asChild>
                    <a href="/admin/classificados" target="_blank" rel="noreferrer">
                      Abrir catalogo admin
                    </a>
                  </Button>
                  {ACTIONS.filter((action) => action.status !== report.status).map(
                    (action) => (
                      <Button
                        key={action.status}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={moderate.isPending}
                        onClick={() =>
                          moderate.mutate({
                            reportId: report.id,
                            status: action.status,
                          })
                        }
                      >
                        {action.label}
                      </Button>
                    ),
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminClassificadosDenuncias() {
  return (
    <div className="space-y-6">
      <ClassifiedReportsQueue />

      <div id="denuncias-comentarios" className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl font-bold font-display">
              Denuncias de comentarios de classificados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Esta secao usa a trilha canonica de confianca (`trust_events`) para moderacao de
              comentarios/perguntas de anuncios, sem fila paralela.
            </p>
          </CardContent>
        </Card>

        <TrustEventsQueue
          initialContextFilter="classified"
          lockContextFilter
          initialOnlyOpenEvents
          lockOnlyOpenEvents
          initialOnlyClassifiedCommentReports
          lockOnlyClassifiedCommentReports
          hideScoreSummary
        />
      </div>
    </div>
  );
}
