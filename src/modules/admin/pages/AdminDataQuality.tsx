import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, RefreshCw, SearchCheck, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { AdminPagination } from "@/core/admin/components";
import {
  BUSINESS_PROFILE_CORRECTION_FIELDS,
  BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
  BusinessProfileCorrectionService,
  type BusinessProfileCorrectionQueueItem,
  type BusinessProfileCorrectionStatus,
} from "@/core/business/services/BusinessProfileCorrectionService";
import { BusinessProvenanceService } from "@/core/business/services/BusinessProvenanceService";
import type { MenuReadinessEntry, ProvenanceMethod, ProvenanceVerdict, RecaptureQueueEntry } from "@/core/business/dataProvenance";
import { SafeLink } from "@/shared/components/security/SafeLink";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { useToast } from "@/shared/hooks/use-toast";
import { extractErrorMessage, getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const STATUS_LABELS: Record<BusinessProfileCorrectionStatus, string> = {
  pending: "Pendentes",
  under_review: "Em analise",
  applied: "Aplicadas",
  rejected: "Rejeitadas",
};

const VERDICT_LABELS: Record<ProvenanceVerdict, string> = {
  verificado: "Verificado",
  "fonte-unica": "Fonte unica",
  desatualizado: "Desatualizado",
  "sem-fonte": "Sem fonte",
};

function fieldLabel(item: BusinessProfileCorrectionQueueItem): string {
  return (
    BUSINESS_PROFILE_CORRECTION_FIELDS.find(
      (field) => field.id === item.field_code,
    )?.label ?? item.field_code
  );
}


// Sem "dono-confirmou": confirmacao do dono so o dono do perfil declara
// (gate na RPC); admin registra o que ele mesmo capturou.
const CAPTURE_METHODS: { value: ProvenanceMethod; label: string }[] = [
  { value: "site-oficial", label: "Site oficial" },
  { value: "instagram-oficial", label: "Instagram oficial" },
  { value: "google-maps", label: "Google Maps" },
  { value: "visita-presencial", label: "Visita presencial" },
  { value: "telefone", label: "Telefone" },
  { value: "outro", label: "Outro" },
];

/** Registrar fonte da recaptura sem sair da fila; sucesso recarrega a fila. */
function RecaptureSourceForm({ entry }: { entry: RecaptureQueueEntry }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [method, setMethod] = useState<ProvenanceMethod>("site-oficial");
  const [feedback, setFeedback] = useState<string | null>(null);
  const record = useMutation({
    mutationFn: () =>
      BusinessProvenanceService.recordCaptureSources(entry.id, [
        { url: url.trim(), method, captured_at: new Date().toISOString() },
      ]),
    onSuccess: (result) => {
      setUrl("");
      setFeedback(
        result.verdict === "verificado"
          ? "Fonte registrada: empresa verificada, sai da fila."
          : `Fonte registrada (${result.totalSources} no total); ainda falta fechar a verificacao.`,
      );
      void queryClient.invalidateQueries({
        queryKey: ["admin", "business-provenance-recapture"],
      });
    },
    onError: (error) =>
      setFeedback(
        extractErrorMessage(error, "Nao foi possivel registrar a fonte."),
      ),
  });

  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setFeedback(null);
        record.mutate();
      }}
    >
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-medium">
        URL da fonte (https)
        <input
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://..."
          className="min-h-11 rounded-md border bg-background px-3 text-sm"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        Metodo
        <select
          value={method}
          onChange={(event) => setMethod(event.target.value as ProvenanceMethod)}
          className="min-h-11 rounded-md border bg-background px-3 text-sm"
        >
          {CAPTURE_METHODS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" className="min-h-11" disabled={record.isPending}>
        {record.isPending ? "Registrando..." : "Registrar fonte"}
      </Button>
      {feedback ? (
        <p role="status" className="w-full text-sm text-muted-foreground">
          {feedback}
        </p>
      ) : null}
    </form>
  );
}

function RecaptureQueueSection() {
  const queue = useQuery({
    queryKey: ["admin", "business-provenance-recapture"],
    queryFn: () => BusinessProvenanceService.listRecaptureQueue(100),
  });

  return (
    <section className="space-y-3" aria-label="Fila de recaptura de proveniencia">
      <div>
        <h2 className="text-lg font-semibold">Fila de recaptura</h2>
        <p className="text-sm text-muted-foreground">
          Empresas com selo ou evidencia registrada que ainda nao fecham como
          verificadas (dono confirmou ou 2 fontes independentes recentes),
          da mais urgente pra menos.
        </p>
      </div>

      {queue.isLoading ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Carregando fila de recaptura...
        </p>
      ) : queue.isError ? (
        <div className="rounded-lg border bg-card p-6">
          <p className="text-sm text-destructive">
            {queue.error instanceof Error
              ? queue.error.message
              : "Nao foi possivel carregar a fila de recaptura."}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => void queue.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : (queue.data ?? []).length === 0 ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Nenhuma empresa aguardando recaptura.
        </p>
      ) : (
        (queue.data ?? []).map((entry) => (
          <article
            key={entry.id}
            className="rounded-lg border bg-card p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">
                {entry.name ?? `Empresa ${entry.id.slice(0, 8)}`}
              </h3>
              <Badge variant={entry.priority === 0 ? "destructive" : "secondary"}>
                {VERDICT_LABELS[entry.verdict]}
              </Badge>
              {entry.legacy ? <Badge variant="outline">Selo legado</Badge> : null}
              <Badge variant="outline">Prioridade {entry.priority}</Badge>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{entry.reason}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Business {entry.id.slice(0, 8)}
              {entry.sourceAgeDays !== null
                ? ` · fonte mais recente ha ${entry.sourceAgeDays} dias`
                : " · sem fonte registrada"}
            </p>
            <RecaptureSourceForm entry={entry} />
          </article>
        ))
      )}
    </section>
  );
}


/** Registrar fonte no item sem sair do gate; sucesso recarrega o gate. */
function MenuItemSourceForm({ entry }: { entry: MenuReadinessEntry }) {
  const queryClient = useQueryClient();
  const [itemId, setItemId] = useState(entry.candidateItems[0]?.id ?? "");
  const [url, setUrl] = useState("");
  const [method, setMethod] = useState<ProvenanceMethod>("site-oficial");
  const [feedback, setFeedback] = useState<string | null>(null);
  const record = useMutation({
    mutationFn: () =>
      BusinessProvenanceService.recordMenuItemCaptureSources(itemId, [
        { url: url.trim(), method, captured_at: new Date().toISOString() },
      ]),
    onSuccess: (result) => {
      setUrl("");
      setFeedback(
        result.verdict === "verificado"
          ? "Fonte registrada: preco do item confirmado, cardapio real fecha o gate."
          : `Fonte registrada (${result.totalSources} no item); ainda falta a segunda fonte independente ou o dono.`,
      );
      void queryClient.invalidateQueries({
        queryKey: ["admin", "menu-readiness"],
      });
    },
    onError: (error) =>
      setFeedback(
        extractErrorMessage(error, "Nao foi possivel registrar a fonte."),
      ),
  });

  if (entry.candidateItems.length === 0) return null;
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setFeedback(null);
        record.mutate();
      }}
    >
      <label className="flex min-w-48 flex-col gap-1 text-xs font-medium">
        Item (mais perto de fechar primeiro)
        <select
          value={itemId}
          onChange={(event) => setItemId(event.target.value)}
          className="min-h-11 rounded-md border bg-background px-3 text-sm"
        >
          {entry.candidateItems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name ?? `Item ${item.id.slice(0, 8)}`} — {VERDICT_LABELS[item.verdict]}
              {item.sourceCount > 0 ? ` (${item.sourceCount} fonte${item.sourceCount > 1 ? "s" : ""})` : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-medium">
        URL da fonte do preco (https)
        <input
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://..."
          className="min-h-11 rounded-md border bg-background px-3 text-sm"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        Metodo
        <select
          value={method}
          onChange={(event) => setMethod(event.target.value as ProvenanceMethod)}
          className="min-h-11 rounded-md border bg-background px-3 text-sm"
        >
          {CAPTURE_METHODS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" className="min-h-11" disabled={record.isPending || !itemId}>
        {record.isPending ? "Registrando..." : "Registrar fonte no item"}
      </Button>
      {feedback ? (
        <p role="status" className="w-full text-sm text-muted-foreground">
          {feedback}
        </p>
      ) : null}
    </form>
  );
}

/** Gate do primeiro cardapio real por restaurante: cacar quem fecha primeiro. */
function MenuReadinessSection() {
  const readiness = useQuery({
    queryKey: ["admin", "menu-readiness"],
    queryFn: () => BusinessProvenanceService.listMenuReadiness(100),
  });
  const entries = readiness.data?.entries ?? [];
  const total = readiness.data?.total ?? 0;
  const readyCount = readiness.data?.readyCount ?? 0;

  return (
    <section className="space-y-3" aria-label="Gate do primeiro cardapio real">
      <div>
        <h2 className="text-lg font-semibold">Primeiro cardapio real</h2>
        <p className="text-sm text-muted-foreground">
          Restaurante pronto = pelo menos 1 item disponivel com preco
          confirmado (dono confirmou ou 2 fontes independentes recentes).
          Demo e item sem fonte nao contam.
          {total > 0 && !readiness.isError
            ? ` ${readyCount} de ${total} com cardapio ativo ja fecham o gate.`
            : ""}
          {entries.length < total && !readiness.isError
            ? ` Mostrando ${entries.length} de ${total} (prontos primeiro).`
            : ""}
        </p>
      </div>

      {readiness.isLoading ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Carregando gate de cardapio...
        </p>
      ) : readiness.isError ? (
        <div className="rounded-lg border bg-card p-6">
          <p className="text-sm text-destructive">
            {readiness.error instanceof Error
              ? readiness.error.message
              : "Nao foi possivel carregar o gate de cardapio."}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => void readiness.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : total === 0 ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Nenhum restaurante com cardapio ativo ainda — o primeiro cardapio
          real nasce de captura com fonte.
        </p>
      ) : (
        entries.map((entry) => (
          <article
            key={entry.businessId}
            className="rounded-lg border bg-card p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">
                {entry.businessName ?? `Empresa ${entry.businessId.slice(0, 8)}`}
              </h3>
              <Badge variant={entry.ready ? "default" : "secondary"}>
                {entry.ready ? "Cardapio real pronto" : "Ainda nao fecha"}
              </Badge>
              <Badge variant="outline">
                {entry.verifiedItems}/{entry.availableItems} itens com preco confirmado
              </Badge>
            </div>
            {entry.blockers.map((blocker) => (
              <p key={blocker} className="mt-2 text-sm text-muted-foreground">
                {blocker}
              </p>
            ))}
            <MenuItemSourceForm entry={entry} />
          </article>
        ))
      )}
    </section>
  );
}

export default function AdminDataQuality() {
  const [status, setStatus] =
    useState<BusinessProfileCorrectionStatus>("pending");
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const query = useQuery({
    queryKey: ["admin", "business-profile-corrections", status, page],
    queryFn: () =>
      BusinessProfileCorrectionService.listQueue(
        status,
        BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
        (page - 1) * BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
      ),
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = query.data?.totalPages ?? 1;

  // Se uma acao esvaziar a ultima pagina, o total novo nao tem mais a
  // pagina atual: volta pra ultima pagina que existe.
  useEffect(() => {
    if (query.data && page > totalPages) {
      setPage(totalPages);
    }
  }, [page, query.data, totalPages]);

  const action = useMutation({
    mutationFn: async (input: {
      item: BusinessProfileCorrectionQueueItem;
      kind: "apply" | "review" | "reject";
    }) => {
      if (input.kind === "apply") {
        return BusinessProfileCorrectionService.apply(input.item.id);
      }
      return BusinessProfileCorrectionService.resolve({
        correctionId: input.item.id,
        status: input.kind === "review" ? "under_review" : "rejected",
        adminNotes:
          input.kind === "review"
            ? "Encaminhada para verificacao manual."
            : "Rejeitada apos revisao administrativa.",
      });
    },
    onSuccess: async (_, variables) => {
      toast({
        title:
          variables.kind === "apply"
            ? "Correcao aplicada"
            : variables.kind === "review"
              ? "Correcao em analise"
              : "Correcao rejeitada",
        description:
          variables.kind === "apply"
            ? "O valor canonico foi atualizado no SSOT."
            : "A fila de qualidade de dados foi atualizada.",
      });
      await queryClient.invalidateQueries({
        queryKey: ["admin", "business-profile-corrections"],
      });
    },
    onError: (error) => {
      toast({
        title: "Falha ao processar correcao",
        description:
          getFriendlyErrorMessage(error, "Tente novamente."),
        variant: "destructive",
      });
    },
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold font-display">
            <SearchCheck className="h-6 w-6 text-primary" />
            Qualidade de dados
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sugestoes factuais ficam separadas de denuncias. Campos seguros
            podem ser aplicados diretamente ao SSOT; os demais exigem revisao
            manual.
          </p>
        </div>

        <div className="flex gap-2">
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value as BusinessProfileCorrectionStatus);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            aria-label="Atualizar fila"
          >
            <RefreshCw
              className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </header>

      {query.isLoading ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Carregando correcoes...
        </p>
      ) : query.isError ? (
        <div className="rounded-lg border bg-card p-6">
          <p className="text-sm text-destructive">
            Nao foi possivel carregar a fila.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : total === 0 ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Nenhuma correcao neste estado.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const canAutoApply =
              BusinessProfileCorrectionService.canAutoApply(item.field_code);
            const open =
              item.status === "pending" || item.status === "under_review";

            return (
              <article
                key={item.id}
                className="rounded-lg border bg-card p-4 shadow-sm"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{item.business_name}</h2>
                      <Badge variant="secondary">{fieldLabel(item)}</Badge>
                      <Badge variant="outline">
                        {STATUS_LABELS[item.status]}
                      </Badge>
                      {canAutoApply ? (
                        <Badge className="bg-emerald-600 text-white">
                          Autoaplicavel
                        </Badge>
                      ) : (
                        <Badge variant="outline">Revisao manual</Badge>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Valor proposto
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm">
                        {item.proposed_value}
                      </p>
                    </div>

                    {item.explanation ? (
                      <p className="text-sm text-muted-foreground">
                        {item.explanation}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span>
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(item.created_at))}
                      </span>
                      <span>Business {item.business_id.slice(0, 8)}</span>
                      <span>Profile {item.profile_id.slice(0, 8)}</span>
                      {item.source_url ? (
                        <SafeLink
                          href={item.source_url}
                          target="_blank"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          Abrir fonte
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </SafeLink>
                      ) : null}
                    </div>
                  </div>

                  {open ? (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {canAutoApply ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            action.mutate({ item, kind: "apply" })
                          }
                          disabled={action.isPending}
                        >
                          <CheckCircle2 className="mr-2 h-4 w-4" />
                          Aplicar ao SSOT
                        </Button>
                      ) : null}

                      {item.status === "pending" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            action.mutate({ item, kind: "review" })
                          }
                          disabled={action.isPending}
                        >
                          Em analise
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          action.mutate({ item, kind: "reject" })
                        }
                        disabled={action.isPending}
                      >
                        <XCircle className="mr-2 h-4 w-4" />
                        Rejeitar
                      </Button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
          <AdminPagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={total}
            itemsPerPage={BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT}
            onPageChange={setPage}
          />
        </div>
      )}

      <MenuReadinessSection />

      <RecaptureQueueSection />
    </div>
  );
}
