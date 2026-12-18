/**
 * AdminIdentidadeTableSection Component
 *
 * Tabela de perfis. Erro de atualização preserva a fila confirmada;
 * sem leitura, página fora do intervalo e vazio provado são estados
 * distintos — nenhum vira "nenhum perfil" por engano.
 */

import { UserCog } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import {
  AdminDataState,
  AdminErrorState,
  AdminPagination,
  AdminSectionCard,
  AdminTable,
} from "@/core/admin/components";
import type { AdminIdentidadeTableSectionProps } from "./types";
import {
  deriveIdentityTableState,
  identityCount,
  identityText,
  uniqueStrings,
} from "./AdminIdentidade.model";
import { StatusBadge, PlanBadge, IssueBadge } from "../components/badges";
import { label } from "../utils";

function countLabel(value: number): string {
  const count = identityCount(value);
  return count === null ? "—" : String(count);
}

export function AdminIdentidadeTableSection({
  profiles,
  loading,
  error,
  page,
  totalPages,
  totalItems,
  onPageChange,
  onSelectProfile,
  onRetry,
}: AdminIdentidadeTableSectionProps) {
  const state = deriveIdentityTableState({
    profiles,
    loading,
    error,
    page,
    totalPages,
    totalItems,
  });

  return (
    <AdminSectionCard
      title="Fila de identidade"
      description="Leitura administrativa canonica do dominio `profile`, cobrindo exposicao publica, governanca da conta e riscos estruturais."
      icon={UserCog}
    >
      {state.kind === "error" ? (
        <AdminErrorState
          title="Falha ao carregar a fila de identidade"
          description="A leitura canonica de perfis nao ficou disponivel para o admin nesta tentativa."
          onRetry={onRetry}
        />
      ) : state.kind === "no-reading" ? (
        <AdminErrorState
          title="Fila de identidade sem leitura confirmada"
          description="Ainda nao ha uma leitura valida de perfis para exibir; isto nao significa fila vazia."
          onRetry={onRetry}
        />
      ) : state.kind === "out-of-range" ? (
        <div className="space-y-3 rounded-lg border border-dashed p-6 text-sm">
          <p>
            Esta pagina nao tem perfis, mas a leitura confirmada registra{" "}
            {state.totalItems} perfil(is) nos filtros atuais.
          </p>
          <Button size="sm" variant="outline" onClick={() => onPageChange(1)}>
            Voltar para a primeira pagina
          </Button>
        </div>
      ) : (
        <>
          {state.kind === "ready" && state.stale ? (
            <div
              role="alert"
              className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-sm"
            >
              <span>
                Falha ao atualizar: exibindo a ultima fila confirmada.
              </span>
              <Button size="sm" variant="outline" onClick={onRetry}>
                Tentar novamente
              </Button>
            </div>
          ) : null}
          <AdminDataState
            loading={state.kind === "loading"}
            isEmpty={state.kind === "empty"}
            emptyTitle="Nenhum perfil encontrado"
            emptyDescription="Nenhum perfil corresponde aos filtros atuais."
          >
            {state.kind === "ready" ? (
              <AdminTable
                footer={
                  state.pagination ? (
                    <AdminPagination
                      currentPage={state.pagination.currentPage}
                      totalPages={state.pagination.totalPages}
                      totalItems={state.pagination.totalItems}
                      itemsPerPage={20}
                      onPageChange={onPageChange}
                    />
                  ) : null
                }
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>Perfil</TableHead>
                    <TableHead>Governanca</TableHead>
                    <TableHead>Riscos</TableHead>
                    <TableHead className="text-right">Detalhe</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {state.profiles.map((profile) => {
                    const issues = uniqueStrings(profile.issues);
                    return (
                      <TableRow key={profile.id}>
                        <TableCell className="min-w-[260px]">
                          <div className="space-y-1">
                            <div className="font-medium">
                              {identityText(profile.name, "Sem nome")}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {profile.profileType?.trim()
                                ? label(profile.profileType.trim())
                                : "Tipo desconhecido"}
                              {profile.username?.trim()
                                ? ` - @${profile.username.trim()}`
                                : " - sem username"}
                            </div>
                            <div>
                              <StatusBadge profile={profile} />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="min-w-[220px]">
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-2">
                              <PlanBadge plan={profile.activePlan} />
                              {uniqueStrings(profile.roles).map((role) => (
                                <Badge key={role} variant="outline">
                                  {role}
                                </Badge>
                              ))}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {countLabel(profile.accountProfileCount)} perfil(is) -{" "}
                              {countLabel(profile.linkedEntityCount)} vinculo(s) -{" "}
                              {countLabel(profile.usernameHistoryCount)} mudanca(s)
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="min-w-[220px]">
                          <div className="flex flex-wrap gap-2">
                            {issues.length ? (
                              issues.map((issue) => (
                                <IssueBadge key={issue} issue={issue} />
                              ))
                            ) : (
                              <Badge variant="outline">Sem riscos</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onSelectProfile(profile.id)}
                          >
                            Ver detalhes
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </AdminTable>
            ) : null}
          </AdminDataState>
        </>
      )}
    </AdminSectionCard>
  );
}
