/**
 * AdminVerificationsPage - Painel administrativo de verificacoes.
 */
import { CheckCircle, Clock, ShieldOff, Users } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { VerificationCard } from "@/core/verification/components/VerificationCard";
import {
  formatVerificationCount,
  resolveVerificationTabState,
} from "@/core/verification/pages/adminVerificationsListState";
import { useVerifications } from "@/core/verification/hooks/useVerifications";
import type { VerificationReviewItem } from "@/core/verification/types";

type ReviewMode = "approve" | "reject" | "revoke";

const INITIAL_CHECKLIST = {
  profileConsistent: false,
  evidenceReviewed: false,
  territoryMatch: false,
  antiFraudReviewed: false,
};


type VerificationSection = ReturnType<
  typeof useVerifications
>["sections"]["pending"];

function VerificationSectionContent({
  section,
  emptyMessage,
  renderCard,
}: {
  section: VerificationSection;
  emptyMessage: string;
  renderCard: (verification: VerificationReviewItem) => ReactNode;
}) {
  if (section.state === "loading") {
    return (
      <div className="text-center py-12 text-muted-foreground">Carregando...</div>
    );
  }
  if (section.state === "error") {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-4">
          <p className="text-muted-foreground">
            Nao foi possivel ler esta fila de verificacoes.
          </p>
          <Button type="button" variant="outline" onClick={() => void section.refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (section.state === "empty") {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          {emptyMessage}
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="grid gap-4">
      {section.state === "stale" ? (
        <Card>
          <CardContent className="py-4 flex items-center justify-between gap-4">
            <span className="text-sm text-muted-foreground">
              Lista pode estar desatualizada: a atualizacao falhou.
            </span>
            <Button type="button" variant="outline" onClick={() => void section.refetch()}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {section.items.map(renderCard)}
      {section.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          disabled={section.isFetchingNextPage}
          onClick={() => void section.fetchNextPage()}
        >
          {section.isFetchingNextPage
            ? "Carregando..."
            : `Carregar mais (${section.items.length} de ${section.total ?? section.items.length})`}
        </Button>
      ) : null}
    </div>
  );
}

export default function AdminVerificationsPage() {
  const {
    sections,
    stats,
    statsState,
    refetchStats,
    isApproving,
    isRejecting,
    isRevoking,
    approve,
    reject,
    revoke,
  } = useVerifications();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewMode, setReviewMode] = useState<ReviewMode>("approve");
  const [target, setTarget] = useState<VerificationReviewItem | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [checklist, setChecklist] = useState(INITIAL_CHECKLIST);

  const allChecklistDone = useMemo(
    () => Object.values(checklist).every(Boolean),
    [checklist],
  );

  function openReview(verification: VerificationReviewItem, mode: ReviewMode) {
    setTarget(verification);
    setReviewMode(mode);
    setDecisionReason("");
    setChecklist(INITIAL_CHECKLIST);
    setReviewOpen(true);
  }

  function closeReview() {
    setReviewOpen(false);
    setTarget(null);
    setDecisionReason("");
    setChecklist(INITIAL_CHECKLIST);
  }

  const isDeciding = isApproving || isRejecting || isRevoking;

  function handleDecision() {
    if (!target || isDeciding) return;

    if (!allChecklistDone) return;

    // O diálogo só fecha com o ack da decisão: fechar ao disparar a
    // mutação destruía motivo/checklist quando o servidor recusava,
    // obrigando o admin a refazer a revisão do zero.
    if (reviewMode === "approve") {
      approve(target.id, { onSuccess: closeReview });
      return;
    }

    const normalizedReason = decisionReason.trim();
    if (normalizedReason.length < 10) return;

    if (reviewMode === "reject") {
      reject(
        { verificationId: target.id, reason: normalizedReason },
        { onSuccess: closeReview },
      );
    } else {
      revoke(
        { verificationId: target.id, reason: normalizedReason },
        { onSuccess: closeReview },
      );
    }
  }


  return (
    <div className="container mx-auto p-6 max-w-6xl">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">Verificacoes de Perfil</h1>
        <p className="text-muted-foreground">
          Aprove ou rejeite solicitacoes pendentes de verificacao.
        </p>
      </div>

      {statsState === "error" || statsState === "stale" ? (
        <Card className="mb-6">
          <CardContent className="py-4 flex items-center justify-between gap-4">
            <span className="text-sm text-muted-foreground">
              {statsState === "error"
                ? "Nao foi possivel ler as estatisticas de verificacao."
                : "Estatisticas podem estar desatualizadas: a atualizacao falhou."}
            </span>
            <Button type="button" variant="outline" onClick={() => void refetchStats()}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pendentes</CardTitle>
            <Clock className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats ? stats.pending : "—"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Revogados</CardTitle>
            <ShieldOff className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats ? stats.revoked : "—"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Verificados</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats ? stats.approved : "—"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Rejeitados</CardTitle>
            <Users className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats ? stats.rejected : "—"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total</CardTitle>
            <Users className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats ? stats.total : "—"}</div>
          </CardContent>
        </Card>
      </div>

      {statsState === "error" ? (
        <div className="mb-6 flex items-center gap-3 text-sm">
          <p className="text-destructive">
            Nao foi possivel carregar os totais de verificacoes.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void refetchStats()}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <Tabs defaultValue="pending" className="space-y-4">
        <TabsList>
          <TabsTrigger value="pending" className="gap-2">
            <Clock className="h-4 w-4" />
            Pendentes ({sections.pending.total ?? "—"})
          </TabsTrigger>
          <TabsTrigger value="approved" className="gap-2">
            <CheckCircle className="h-4 w-4" />
            Aprovados ({sections.approved.total ?? "—"})
          </TabsTrigger>
          <TabsTrigger value="rejected" className="gap-2">
            <Users className="h-4 w-4" />
            Rejeitados ({sections.rejected.total ?? "—"})
          </TabsTrigger>
          <TabsTrigger value="revoked" className="gap-2">
            <ShieldOff className="h-4 w-4" />
            Revogados ({sections.revoked.total ?? "—"})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="space-y-4">
          <VerificationSectionContent
            section={sections.pending}
            emptyMessage="Nenhuma verificacao pendente no momento."
            renderCard={(verification) => (
              <VerificationCard
                key={verification.id}
                verification={verification}
                onApprove={() => openReview(verification, "approve")}
                onReject={() => openReview(verification, "reject")}
                isApproving={isApproving}
                isRejecting={isRejecting}
              />
            )}
          />
        </TabsContent>

        <TabsContent value="approved" className="space-y-4">
          <VerificationSectionContent
            section={sections.approved}
            emptyMessage="Nenhum perfil verificado ainda."
            renderCard={(verification) => (
              <VerificationCard
                key={verification.id}
                verification={verification}
                onRevoke={() => openReview(verification, "revoke")}
                isRevoking={isRevoking}
                showActions={false}
              />
            )}
          />
        </TabsContent>

        <TabsContent value="rejected" className="space-y-4">
          <VerificationSectionContent
            section={sections.rejected}
            emptyMessage="Nenhum perfil rejeitado."
            renderCard={(verification) => (
              <VerificationCard
                key={verification.id}
                verification={verification}
                showActions={false}
              />
            )}
          />
        </TabsContent>

        <TabsContent value="revoked" className="space-y-4">
          <VerificationSectionContent
            section={sections.revoked}
            emptyMessage="Nenhuma verificacao revogada."
            renderCard={(verification) => (
              <VerificationCard
                key={verification.id}
                verification={verification}
                showActions={false}
              />
            )}
          />
        </TabsContent>
      </Tabs>

      <Dialog
        open={reviewOpen}
        onOpenChange={(open) => {
          // Durante a decisão, fechar (Esc/X) perderia motivo/checklist
          // antes do ack; só o onSuccess fecha.
          if (!open && !isDeciding) closeReview();
          else if (open) setReviewOpen(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {reviewMode === "approve"
                ? "Aprovar verificacao"
                : reviewMode === "reject"
                  ? "Rejeitar verificacao"
                  : "Revogar verificacao"}
            </DialogTitle>
            <DialogDescription>
              Revise o checklist operacional antes de concluir a decisao.
            </DialogDescription>
          </DialogHeader>

          {target ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="font-semibold">{target.display_name}</p>
                <p className="text-muted-foreground">
                  Perfil: {target.profile_id}
                </p>
              </div>

              <div className="space-y-3 rounded-lg border border-border p-3">
                <p className="text-sm font-semibold">
                  Checklist de revisao obrigatoria
                </p>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="profileConsistent"
                    checked={checklist.profileConsistent}
                    onCheckedChange={(checked) =>
                      setChecklist((prev) => ({
                        ...prev,
                        profileConsistent: Boolean(checked),
                      }))
                    }
                  />
                  <Label htmlFor="profileConsistent">
                    Dados do perfil conferem com a solicitacao
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="evidenceReviewed"
                    checked={checklist.evidenceReviewed}
                    onCheckedChange={(checked) =>
                      setChecklist((prev) => ({
                        ...prev,
                        evidenceReviewed: Boolean(checked),
                      }))
                    }
                  />
                  <Label htmlFor="evidenceReviewed">
                    Comprovantes/documentos foram revisados
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="territoryMatch"
                    checked={checklist.territoryMatch}
                    onCheckedChange={(checked) =>
                      setChecklist((prev) => ({
                        ...prev,
                        territoryMatch: Boolean(checked),
                      }))
                    }
                  />
                  <Label htmlFor="territoryMatch">
                    Territorio do perfil esta coerente com a comunidade
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="antiFraudReviewed"
                    checked={checklist.antiFraudReviewed}
                    onCheckedChange={(checked) =>
                      setChecklist((prev) => ({
                        ...prev,
                        antiFraudReviewed: Boolean(checked),
                      }))
                    }
                  />
                  <Label htmlFor="antiFraudReviewed">
                    Validacao anti-fraude foi aplicada
                  </Label>
                </div>
              </div>

              {reviewMode !== "approve" && (
                <div className="space-y-2">
                  <Label htmlFor="decisionReason">
                    Motivo da{" "}
                    {reviewMode === "reject" ? "rejeicao" : "revogacao"}{" "}
                    (obrigatorio)
                  </Label>
                  <Textarea
                    id="decisionReason"
                    value={decisionReason}
                    onChange={(event) => setDecisionReason(event.target.value)}
                    placeholder={`Descreva objetivamente o motivo da ${reviewMode === "reject" ? "rejeicao" : "revogacao"}.`}
                    rows={4}
                  />
                  <p className="text-xs text-muted-foreground">
                    Minimo de 10 caracteres para auditoria e retorno ao
                    solicitante.
                  </p>
                </div>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isDeciding}
              onClick={closeReview}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant={reviewMode === "approve" ? "default" : "destructive"}
              disabled={
                !allChecklistDone ||
                isDeciding ||
                (reviewMode !== "approve" && decisionReason.trim().length < 10)
              }
              onClick={handleDecision}
            >
              {reviewMode === "approve"
                ? "Confirmar aprovacao"
                : reviewMode === "reject"
                  ? "Confirmar rejeicao"
                  : "Confirmar revogacao"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
