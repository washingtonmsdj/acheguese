/**
 * AdminRoles - Gestão de roles e permissões
 *
 * SSOT: Usa adminRolesService. O ator administrativo é sempre derivado pelo
 * backend a partir do JWT; a UI nunca fornece granted_by/revoked_by.
 * Erro de leitura nunca vira lista vazia nem zero: cada superfície mostra
 * estado de erro com retry (erro != vazio).
 */

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { adminRolesService, ROLE_EXPIRING_WINDOW_DAYS } from "@/core/admin";
import { AdminErrorState } from "@/core/admin/components";
import {
  AdminUserService,
  type AdminUser,
} from "@/core/admin/services/AdminUserService";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Search,
  Shield,
  UserCog,
  Clock,
  TrendingUp,
  XCircle,
  RefreshCw,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildGrantRoleInput,
  GRANTABLE_ROLES,
} from "./adminRolesGrant";
import { format } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  ADMIN_ROLE_OPTIONS,
  ADMIN_ROLE_STATUS_OPTIONS,
  ALL_ROLES_FILTER,
  ALL_STATUS_FILTER,
  adminRolesEmptyMessage,
  hasActiveAdminRoleFilters,
  roleLabel,
  type AdminRoleFilter,
  type AdminRoleStatusFilter,
} from "./AdminRoles.model";
import {
  ADMIN_ROLE_MAX_EXPIRY_DAYS,
  ADMIN_ROLE_MAX_REASON_LENGTH,
} from "@/core/admin/constants/roleGrantLimits";
import { activeRolesPercent } from "./adminRolesReadState";

import { canCloseRoleMutationDialog } from "./adminRolesMutationState";

type RoleMutationInput = {
  userId: string;
  role: string;
  reason?: string;
  newExpiresAt?: string;
};

type GrantRoleInput = {
  userId: string;
  role: string;
  expiresAt?: string;
  reason?: string;
};

type RoleDataItem = {
  id: string;
  user_id: string;
  role: string;
  granted_at: string;
  expires_at?: string | null;
  is_active: boolean;
  user?: { email?: string | null } | null;
  granter?: { email?: string | null } | null;
};

export default function AdminRoles() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("roles");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<AdminRoleFilter>(ALL_ROLES_FILTER);
  const [statusFilter, setStatusFilter] = useState<AdminRoleStatusFilter>(ALL_STATUS_FILTER);
  const [page, setPage] = useState(1);
  const [roleToRevoke, setRoleToRevoke] = useState<RoleDataItem | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [roleToRenew, setRoleToRenew] = useState<RoleDataItem | null>(null);
  const [renewDays, setRenewDays] = useState("30");
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantSearch, setGrantSearch] = useState("");
  const [grantUser, setGrantUser] = useState<AdminUser | null>(null);
  // "" = nenhum role escolhido ainda (placeholder); itens nunca usam "".
  const [grantRoleValue, setGrantRoleValue] = useState("");
  const [grantDays, setGrantDays] = useState("");
  const [grantReason, setGrantReason] = useState("");

  const statsQuery = useQuery({
    queryKey: ["admin-roles-stats"],
    queryFn: () => adminRolesService.getStats(),
  });
  const stats = statsQuery.data;

  const rolesQuery = useQuery({
    queryKey: ["admin-roles", page, search, roleFilter, statusFilter],
    queryFn: () =>
      adminRolesService.getAllRoles({
        page,
        limit: 20,
        search: search.trim() || undefined,
        role: roleFilter === ALL_ROLES_FILTER ? undefined : roleFilter,
        isActive:
          statusFilter === ALL_STATUS_FILTER ? undefined : statusFilter === "active",
      }),
  });
  const rolesData = rolesQuery.data;

  const filtersActive = hasActiveAdminRoleFilters({
    search, role: roleFilter, status: statusFilter,
  });
  const clearFilters = () => {
    setSearch("");
    setRoleFilter(ALL_ROLES_FILTER);
    setStatusFilter(ALL_STATUS_FILTER);
    setPage(1);
  };

  const expiringQuery = useQuery({
    queryKey: ["admin-roles-expiring"],
    queryFn: () => adminRolesService.getExpiringRoles(ROLE_EXPIRING_WINDOW_DAYS),
    enabled: activeTab === "expiring",
  });
  const expiringRoles = expiringQuery.data;

  const grantSearchTerm = grantSearch.trim();
  const grantUsersQuery = useQuery({
    queryKey: ["admin-roles-grant-users", grantSearchTerm],
    queryFn: () => AdminUserService.listUsers(0, 10, grantSearchTerm),
    enabled: grantOpen && grantSearchTerm.length >= 2,
  });

  const invalidateRoleQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-roles"] });
    queryClient.invalidateQueries({ queryKey: ["admin-roles-stats"] });
    queryClient.invalidateQueries({ queryKey: ["admin-roles-expiring"] });
    queryClient.invalidateQueries({ queryKey: ["admin-roles-grant-users"] });
  };

  const resetGrantDialog = () => {
    setGrantOpen(false);
    setGrantSearch("");
    setGrantUser(null);
    setGrantRoleValue("");
    setGrantDays("");
    setGrantReason("");
  };

  const grantMutation = useMutation({
    mutationFn: async (input: GrantRoleInput) => {
      const success = await adminRolesService.grantRole(input);
      if (!success) {
        throw new Error("O servidor não confirmou a concessão do role");
      }
      return success;
    },
    onSuccess: () => {
      invalidateRoleQueries();
      toast.success("Role concedido com sucesso");
      resetGrantDialog();
    },
    onError: (error: unknown) => {
      toast.error(
        getFriendlyErrorMessage(error, "Erro ao conceder role"),
      );
    },
  });

  const revokeMutation = useMutation({
    mutationFn: ({ userId, role, reason }: RoleMutationInput) =>
      adminRolesService.revokeRole({ userId, role, reason }),
    onSuccess: () => {
      invalidateRoleQueries();
      toast.success("Role revogado com sucesso");
      setRoleToRevoke(null);
      setRevokeReason("");
    },
    onError: (error: unknown) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao revogar role"));
    },
  });

  const renewMutation = useMutation({
    mutationFn: ({ userId, role, newExpiresAt }: RoleMutationInput) =>
      adminRolesService.renewRole({ userId, role, newExpiresAt: newExpiresAt ?? "" }),
    onSuccess: () => {
      invalidateRoleQueries();
      toast.success("Role renovado com sucesso");
      setRoleToRenew(null);
      setRenewDays("30");
    },
    onError: (error: unknown) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao renovar role"));
    },
  });

  const grantUserAlreadyHasRole = Boolean(
    grantUser &&
      grantRoleValue &&
      grantUser.roles.includes(grantRoleValue),
  );

  const handleConfirmGrant = () => {
    if (!grantUser) {
      toast.error("Selecione o usuário que receberá o role");
      return;
    }
    if (grantUserAlreadyHasRole) {
      toast.error("Este usuário já possui este role");
      return;
    }
    const built = buildGrantRoleInput({
      userId: grantUser.user_id,
      role: grantRoleValue,
      expiresInDays: grantDays,
      reason: grantReason,
    });
    if (built.ok === false) {
      toast.error(built.error);
      return;
    }
    grantMutation.mutate(built.value);
  };

  const handleConfirmRevoke = () => {
    if (!roleToRevoke || revokeMutation.isPending) return;

    revokeMutation.mutate({
      userId: roleToRevoke.user_id,
      role: roleToRevoke.role,
      reason: revokeReason.trim() || undefined,
    });
  };

  const handleConfirmRenew = () => {
    if (!roleToRenew || renewMutation.isPending) return;

    const days = Number.parseInt(renewDays, 10);
    if (!Number.isFinite(days) || days <= 0 || days > ADMIN_ROLE_MAX_EXPIRY_DAYS) {
      toast.error(`Informe um prazo valido entre 1 e ${ADMIN_ROLE_MAX_EXPIRY_DAYS} dias`);
      return;
    }

    const newDate = new Date();
    newDate.setDate(newDate.getDate() + days);
    renewMutation.mutate({
      userId: roleToRenew.user_id,
      role: roleToRenew.role,
      newExpiresAt: newDate.toISOString(),
    });
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "super_admin":
      case "admin":
        return <Badge variant="destructive">{roleLabel(role)}</Badge>;
      case "moderator":
        return <Badge variant="outline">{roleLabel(role)}</Badge>;
      case "user":
        return <Badge variant="secondary">{roleLabel(role)}</Badge>;
      default:
        return <Badge>{roleLabel(role)}</Badge>;
    }
  };
  // Zero só é exibido quando a leitura concluiu; carregando/erro = "—".
  const statValue = (value: number | undefined) =>
    statsQuery.isError || value === undefined ? "—" : value;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold font-display flex items-center gap-2">
          <Shield className="h-8 w-8" />
          Gestão de Roles
        </h1>
        <p className="text-muted-foreground mt-1">
          Gerencie roles e permissões de usuários
        </p>
      </div>

      {statsQuery.isError && (
        <AdminErrorState
          title="Falha ao carregar as estatísticas de roles"
          description="Os totais abaixo não foram lidos nesta tentativa — não são zeros."
          onRetry={() => void statsQuery.refetch()}
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total de Roles
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statValue(stats?.totalRoles)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {statValue(stats?.activeRoles)} ativos
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Admins
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {statValue(stats ? (stats.byRole.admin ?? 0) : undefined)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Acesso total ao sistema
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Moderadores
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">
              {statValue(stats ? (stats.byRole.moderator ?? 0) : undefined)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Moderação de conteúdo
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Expirados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {statValue(stats?.expiredRoles)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Prazo de validade vencido
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="roles" className="flex items-center gap-2">
            <UserCog className="h-4 w-4" />
            Todos os Roles
          </TabsTrigger>
          <TabsTrigger value="expiring" className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Expirando
            {stats?.expiringRoles ? (
              <Badge variant="outline" className="ml-1">
                {stats.expiringRoles}
              </Badge>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="analytics" className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Analytics
          </TabsTrigger>
        </TabsList>

        <TabsContent value="roles" className="space-y-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Buscar por email..."
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      className="pl-9"
                    />
                  </div>
                </div>
                <Select value={roleFilter}
                  onValueChange={(v) => { setRoleFilter(v as AdminRoleFilter); setPage(1); }}>
                  <SelectTrigger className="w-full md:w-[200px]" aria-label="Filtrar por role">
                    <SelectValue placeholder="Filtrar por role" />
                  </SelectTrigger>
                  <SelectContent>
                    {ADMIN_ROLE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={statusFilter}
                  onValueChange={(v) => { setStatusFilter(v as AdminRoleStatusFilter); setPage(1); }}>
                  <SelectTrigger className="w-full md:w-[180px]" aria-label="Filtrar por status">
                    <SelectValue placeholder="Filtrar por status" />
                  </SelectTrigger>
                  <SelectContent>
                    {ADMIN_ROLE_STATUS_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" onClick={clearFilters} disabled={!filtersActive}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Limpar
                </Button>
                <Button onClick={() => setGrantOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Conceder Role
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              {rolesQuery.isLoading ? (
                <div className="text-center py-8">Carregando...</div>
              ) : rolesQuery.isError ? (
                <AdminErrorState
                  title="Falha ao carregar os roles"
                  description="A lista não foi lida nesta tentativa — isso não significa que não há roles."
                  onRetry={() => void rolesQuery.refetch()}
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Concedido por</TableHead>
                        <TableHead>Concedido em</TableHead>
                        <TableHead>Expira em</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rolesData?.data?.length ? (
                        rolesData.data.map((roleData: RoleDataItem) => (
                          <TableRow key={roleData.id}>
                            <TableCell className="font-medium">
                              {roleData.user?.email || roleData.user_id}
                            </TableCell>
                            <TableCell>{getRoleBadge(roleData.role)}</TableCell>
                            <TableCell>
                              {roleData.granter?.email || "Sistema"}
                            </TableCell>
                            <TableCell>
                              {format(new Date(roleData.granted_at), "dd/MM/yyyy", {
                                locale: ptBR,
                              })}
                            </TableCell>
                            <TableCell>
                              {roleData.expires_at
                                ? format(new Date(roleData.expires_at), "dd/MM/yyyy", {
                                    locale: ptBR,
                                  })
                                : "Nunca"}
                            </TableCell>
                            <TableCell>
                              {roleData.is_active ? (
                                <Badge variant="secondary">Ativo</Badge>
                              ) : (
                                <Badge variant="secondary">Inativo</Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                {roleData.is_active && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Revogar role ${roleLabel(roleData.role)} de ${roleData.user?.email || roleData.user_id}`}
                                    onClick={() => setRoleToRevoke(roleData)}
                                  >
                                    <XCircle className="h-4 w-4 text-destructive" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={7}
                            className="text-center py-8 text-muted-foreground"
                          >
                            Nenhum role encontrado para os filtros atuais
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>

                  {rolesData && rolesData.totalPages > 1 && (
                    <div className="flex items-center justify-between mt-4">
                      <p className="text-sm text-muted-foreground">
                        Página {rolesData.page} de {rolesData.totalPages}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={page === 1}
                          onClick={() => setPage(page - 1)}
                        >
                          Anterior
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={page === rolesData.totalPages}
                          onClick={() => setPage(page + 1)}
                        >
                          Próxima
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expiring">
          <Card>
            <CardContent className="pt-6">
              {expiringQuery.isLoading ? (
                <div className="text-center py-8">Carregando...</div>
              ) : expiringQuery.isError ? (
                <AdminErrorState
                  title="Falha ao carregar roles expirando"
                  description="A leitura não foi concluída nesta tentativa — isso não significa que nenhum role está expirando."
                  onRetry={() => void expiringQuery.refetch()}
                />
              ) : expiringRoles && expiringRoles.length > 0 ? (
                <div className="space-y-4">
                  {expiringRoles.map((roleData: RoleDataItem) => (
                    <div key={roleData.id} className="border rounded-lg p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">
                              {roleData.user?.email || roleData.user_id}
                            </span>
                            {getRoleBadge(roleData.role)}
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            Expira em:{" "}
                            {roleData.expires_at
                              ? format(new Date(roleData.expires_at), "dd/MM/yyyy HH:mm", {
                                  locale: ptBR,
                                })
                              : "—"}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="default"
                          onClick={() => {
                            setRoleToRenew(roleData);
                            setRenewDays("30");
                          }}
                        >
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Renovar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  Nenhum role expirando nos próximos {ROLE_EXPIRING_WINDOW_DAYS} dias
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics">
          {statsQuery.isLoading ? (
            <div className="text-center py-8">Carregando...</div>
          ) : statsQuery.isError ? (
            <AdminErrorState
              title="Falha ao carregar o analytics de roles"
              description="As estatísticas não foram lidas nesta tentativa."
              onRetry={() => void statsQuery.refetch()}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Distribuicao por role</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {(Object.entries(stats?.byRole ?? {}) as [string, number][]).map(([role, count]) => (
                    <div key={role} className="flex justify-between">
                      <span>{roleLabel(role)}</span>
                      <strong>{count}</strong>
                    </div>
                  ))}
                  {Object.keys(stats?.byRole ?? {}).length === 0 && (
                    <p className="text-muted-foreground">Sem roles cadastrados</p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Atividade</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between"><span>Total</span><strong>{stats?.totalRoles ?? 0}</strong></div>
                  <div className="flex justify-between"><span>Ativos</span><strong>{stats?.activeRoles ?? 0}</strong></div>
                  <div className="flex justify-between"><span>Expirados</span><strong>{stats?.expiredRoles ?? 0}</strong></div>
                  <div className="flex justify-between"><span>Expirando</span><strong>{stats?.expiringRoles ?? 0}</strong></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Saude de acesso</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {activeRolesPercent(stats) ?? "—"}
                    {activeRolesPercent(stats) === null ? "" : "%"}
                  </p>
                  <p className="text-sm text-muted-foreground">roles ativos no total</p>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>
      </Tabs>


      <Dialog
        open={grantOpen}
        onOpenChange={(open) => {
          if (!open) resetGrantDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conceder role</DialogTitle>
            <DialogDescription>
              Busque o usuário, escolha o role e, se aplicável, o prazo de
              validade. A concessão é registrada para auditoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="grant-user-search">Usuário</Label>
              <Input
                id="grant-user-search"
                placeholder="Buscar por email ou nome (mín. 2 caracteres)..."
                value={grantSearch}
                onChange={(event) => {
                  setGrantSearch(event.target.value);
                  setGrantUser(null);
                }}
              />
              {grantSearchTerm.length < 2 ? (
                <p className="text-sm text-muted-foreground">
                  Digite ao menos 2 caracteres para buscar o usuário.
                </p>
              ) : grantUsersQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Buscando usuários...</p>
              ) : grantUsersQuery.isError ? (
                <AdminErrorState
                  title="Falha ao buscar usuários"
                  description="A busca não foi concluída nesta tentativa."
                  onRetry={() => void grantUsersQuery.refetch()}
                />
              ) : grantUsersQuery.data?.users.length ? (
                <div className="space-y-1">
                  {grantUsersQuery.data.users.map((candidate) => (
                    <Button
                      key={candidate.user_id}
                      type="button"
                      variant={
                        grantUser?.user_id === candidate.user_id
                          ? "secondary"
                          : "ghost"
                      }
                      className="w-full justify-start"
                      onClick={() => setGrantUser(candidate)}
                    >
                      <span className="truncate">
                        {candidate.email || candidate.user_id}
                        {candidate.roles.length > 0
                          ? ` — ${candidate.roles.map(roleLabel).join(", ")}`
                          : ""}
                      </span>
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhum usuário encontrado para esta busca.
                </p>
              )}
              {grantUser && (
                <p className="text-sm">
                  Selecionado:{" "}
                  <strong>{grantUser.email || grantUser.user_id}</strong>
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="grant-role">Role</Label>
              <Select value={grantRoleValue} onValueChange={setGrantRoleValue}>
                <SelectTrigger id="grant-role" className="w-full">
                  <SelectValue placeholder="Selecione o role" />
                </SelectTrigger>
                <SelectContent>
                  {GRANTABLE_ROLES.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {grantUserAlreadyHasRole && (
                <p className="text-sm text-destructive">
                  Este usuário já possui este role.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="grant-days">Validade em dias (opcional)</Label>
              <Input
                id="grant-days"
                type="number"
                min="1"
                max={ADMIN_ROLE_MAX_EXPIRY_DAYS}
                placeholder="Vazio = não expira"
                value={grantDays}
                onChange={(event) => setGrantDays(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grant-reason">Motivo</Label>
              <Textarea
                id="grant-reason"
                value={grantReason}
                onChange={(event) => setGrantReason(event.target.value)}
                placeholder="Motivo da concessao..."
                rows={3}
                maxLength={ADMIN_ROLE_MAX_REASON_LENGTH}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={resetGrantDialog}>
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmGrant}
              disabled={
                grantMutation.isPending || !grantUser || !grantRoleValue || grantUserAlreadyHasRole
              }
            >
              {grantMutation.isPending ? "Concedendo..." : "Conceder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!roleToRevoke}
        onOpenChange={(open) => {
          if (!open && canCloseRoleMutationDialog(revokeMutation.isPending)) {
            setRoleToRevoke(null);
            setRevokeReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revogar role</DialogTitle>
            <DialogDescription>
              Registre um motivo administrativo para auditoria, se aplicavel.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="revoke-reason">Motivo</Label>
            <Textarea
              id="revoke-reason"
              value={revokeReason}
              onChange={(event) => setRevokeReason(event.target.value)}
              placeholder="Motivo da revogacao..."
              rows={4}
              maxLength={ADMIN_ROLE_MAX_REASON_LENGTH}
              disabled={revokeMutation.isPending}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={revokeMutation.isPending}
              onClick={() => {
                setRoleToRevoke(null);
                setRevokeReason("");
              }}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmRevoke}
              disabled={revokeMutation.isPending}
            >
              {revokeMutation.isPending ? "Revogando..." : "Revogar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!roleToRenew}
        onOpenChange={(open) => {
          if (!open && canCloseRoleMutationDialog(renewMutation.isPending)) {
            setRoleToRenew(null);
            setRenewDays("30");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renovar role</DialogTitle>
            <DialogDescription>
              Defina por quantos dias esta permissao deve continuar ativa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="renew-days">Dias</Label>
            <Input
              id="renew-days"
              type="number"
              min="1"
              max={ADMIN_ROLE_MAX_EXPIRY_DAYS}
              value={renewDays}
              onChange={(event) => setRenewDays(event.target.value)}
              disabled={renewMutation.isPending}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={renewMutation.isPending}
              onClick={() => {
                setRoleToRenew(null);
                setRenewDays("30");
              }}
            >
              Cancelar
            </Button>
            <Button onClick={handleConfirmRenew} disabled={renewMutation.isPending}>
              {renewMutation.isPending ? "Renovando..." : "Renovar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
