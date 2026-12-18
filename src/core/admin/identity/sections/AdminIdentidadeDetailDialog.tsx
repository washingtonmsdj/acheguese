/**
 * AdminIdentidadeDetailDialog Component
 * 
 * Dialog de detalhe do perfil com 8 cards
 */

import { Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { AdminErrorState } from "@/core/admin/components";
import type { AdminIdentidadeDetailDialogProps } from "./types";
import { deriveIdentityDetailState } from "./AdminIdentidade.model";
import {
  IdentityCard,
  GovernanceCard,
  LinkedEntitiesCard,
  UsernameHistoryCard,
  SecondaryEntitiesCard,
  ReputationSourcesCard,
  PreferenceScopesCard,
  CapabilityPreviewCard,
} from "../components/cards";

export function AdminIdentidadeDetailDialog({
  open,
  profileId,
  detail,
  loading,
  error,
  onOpenChange,
  onRetry,
}: AdminIdentidadeDetailDialogProps) {
  const state = deriveIdentityDetailState({ detail, profileId, loading, error });

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onOpenChange(false);
        }
      }}
    >
      <DialogContent className="max-w-6xl">
        <DialogHeader>
          <DialogTitle>Governanca de identidade</DialogTitle>
        </DialogHeader>
        {state.kind === "error" ? (
          <AdminErrorState
            title="Falha ao carregar detalhe da identidade"
            description="O detalhe administrativo deste perfil nao foi retornado pelo dominio `profile`."
            onRetry={onRetry}
          />
        ) : state.kind === "loading" ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : state.kind === "not-found" ? (
          <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            Perfil nao encontrado na leitura administrativa atual.
          </div>
        ) : state.kind === "mismatch" ? (
          <AdminErrorState
            title="Detalhe de outro perfil"
            description="A leitura retornada nao corresponde ao perfil selecionado e nao sera exibida como se fosse ele."
            onRetry={onRetry}
          />
        ) : state.kind === "no-reading" ? (
          <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            Ainda nao ha leitura confirmada do detalhe desta identidade.
          </div>
        ) : (
          <>
            {state.stale ? (
              <div
                role="alert"
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-sm"
              >
                <span>Falha ao atualizar: exibindo o ultimo detalhe confirmado.</span>
                <Button size="sm" variant="outline" onClick={onRetry}>
                  Tentar novamente
                </Button>
              </div>
            ) : null}
            <div className="grid max-h-[75vh] gap-4 overflow-y-auto pr-1 lg:grid-cols-2">
              <IdentityCard detail={state.detail} />
              <GovernanceCard detail={state.detail} />
              <LinkedEntitiesCard entities={state.detail.linkedEntities} />
              <UsernameHistoryCard history={state.detail.usernameHistory} />
              <SecondaryEntitiesCard residence={state.detail.residence} family={state.detail.family} />
              <ReputationSourcesCard sources={state.detail.reputationSources} />
              <PreferenceScopesCard scopes={state.detail.preferenceScopes} />
              <CapabilityPreviewCard capabilityPreview={state.detail.capabilityPreview} />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
