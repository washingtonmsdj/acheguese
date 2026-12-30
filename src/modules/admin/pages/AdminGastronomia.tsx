/**
 * AdminGastronomia - Gestao administrativa de gastronomia
 *
 * SSOT: usa AdminGastronomyService do core/admin.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminGastronomyService } from "@/core/admin";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { useConfirmActionDialog } from "@/shared/hooks/useConfirmActionDialog";
import {
  ChefHat,
  Eye,
  EyeOff,
  Link2,
  Menu as MenuIcon,
  Pizza,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { CUISINE_TYPES } from "@/core/verticals/gastronomy";
import { openSafeUrlInNewTab } from "@/shared/utils/safeRedirect";
import { formatBrl } from "@/shared/utils/currency";
import { AdminErrorState, AdminPagination } from "@/core/admin/components";

// Sem medicao (carregando/erro/sem denominador) e "—", nunca 0 inventado;
// zero so quando a leitura confirmou zero.
const metric = (value: number | null | undefined) => (value == null ? "—" : value);

const PAGE_SIZE = 20;

export default function AdminGastronomia() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const [activeTab, setActiveTab] = useState("profiles");
  const [search, setSearch] = useState("");
  const [cuisineFilter, setCuisineFilter] = useState<string>("all");
  const [priceFilter, setPriceFilter] = useState<string>("all");
  const [page, setPage] = useState(1);

  const { data: stats, isLoading: loadingStats, isError: statsError, refetch: refetchStats } = useQuery({
    queryKey: ["admin-gastronomy-stats"],
    queryFn: () => adminGastronomyService.getStats(),
  });

  const { data: menuStats, isLoading: loadingMenuStats, isError: menuStatsError, refetch: refetchMenuStats } = useQuery({
    queryKey: ["admin-menu-stats"],
    queryFn: () => adminGastronomyService.getMenuStats(),
  });

  const { data: profilesData, isLoading: loadingProfiles, isError: profilesError, refetch: refetchProfiles } = useQuery({
    queryKey: ["admin-gastronomy-profiles", page, search, cuisineFilter, priceFilter],
    queryFn: () =>
      adminGastronomyService.getAllProfiles({
        page,
        limit: PAGE_SIZE,
        search,
        cuisineType: cuisineFilter !== "all" ? cuisineFilter : undefined,
        priceRange: priceFilter !== "all" ? priceFilter : undefined,
      }),
  });

  const { data: menusData, isLoading: loadingMenus, isError: menusError, refetch: refetchMenus } = useQuery({
    queryKey: ["admin-gastronomy-menus", page, search],
    queryFn: () =>
      adminGastronomyService.getAllMenus({
        page,
        limit: PAGE_SIZE,
        search,
      }),
    enabled: activeTab === "menus",
  });

  const { data: itemsData, isLoading: loadingItems, isError: itemsError, refetch: refetchItems } = useQuery({
    queryKey: ["admin-gastronomy-items", page, search],
    queryFn: () =>
      adminGastronomyService.getAllMenuItems({
        page,
        limit: PAGE_SIZE,
        search,
      }),
    enabled: activeTab === "items",
  });

  const { data: integrityData, isLoading: loadingIntegrity, isError: integrityError, refetch: refetchIntegrity } = useQuery({
    queryKey: ["admin-gastronomy-integrity"],
    queryFn: () => adminGastronomyService.getIntegritySummary(),
    enabled: activeTab === "analytics",
  });

  const { data: ownershipData, isLoading: loadingOwnership, isError: ownershipError, refetch: refetchOwnership } = useQuery({
    queryKey: ["admin-gastronomy-promotion-ownership"],
    queryFn: () => adminGastronomyService.getPromotionOwnershipSummary(),
    enabled: activeTab === "analytics",
  });

  // Query para nichos (pizzarias)
  const { data: nicheBusinessesData, isLoading: loadingNicheBusinesses, isError: nicheError, refetch: refetchNiche } = useQuery({
    queryKey: ["admin-gastronomy-niches", "pizza", page, search],
    queryFn: () =>
      adminGastronomyService.getBusinessesByNiche("pizza", {
        page,
        limit: PAGE_SIZE,
        search,
      }),
    enabled: activeTab === "niches",
  });

  const toggleProfileMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      adminGastronomyService.toggleActive(id, isActive),
    onSuccess: (ok) => {
      if (!ok) { toast.error("Erro ao atualizar status"); return; }
      queryClient.invalidateQueries({ queryKey: ["admin-gastronomy-profiles"] });
      queryClient.invalidateQueries({ queryKey: ["admin-gastronomy-stats"] });
      toast.success("Status atualizado com sucesso");
    },
    onError: () => toast.error("Erro ao atualizar status"),
  });

  const deleteProfileMutation = useMutation({
    mutationFn: (id: string) => adminGastronomyService.deleteProfile(id),
    onSuccess: (ok) => {
      if (!ok) { toast.error("Erro ao deletar perfil"); return; }
      queryClient.invalidateQueries({ queryKey: ["admin-gastronomy-profiles"] });
      queryClient.invalidateQueries({ queryKey: ["admin-gastronomy-stats"] });
      toast.success("Perfil deletado com sucesso");
    },
    onError: () => toast.error("Erro ao deletar perfil"),
  });

  const toggleItemMutation = useMutation({
    mutationFn: ({ id, isAvailable }: { id: string; isAvailable: boolean }) =>
      adminGastronomyService.toggleMenuItem(id, isAvailable),
    onSuccess: (ok) => {
      if (!ok) { toast.error("Erro ao atualizar item"); return; }
      queryClient.invalidateQueries({ queryKey: ["admin-gastronomy-items"] });
      toast.success("Item atualizado com sucesso");
    },
    onError: () => toast.error("Erro ao atualizar item"),
  });

  const toggleMenuMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      adminGastronomyService.toggleMenu(id, isActive),
    onSuccess: (ok) => {
      if (!ok) { toast.error("Erro ao atualizar menu"); return; }
      queryClient.invalidateQueries({ queryKey: ["admin-gastronomy-menus"] });
      toast.success("Menu atualizado com sucesso");
    },
    onError: () => toast.error("Erro ao atualizar menu"),
  });
  type ProfileItem = NonNullable<typeof profilesData>["data"][number];
  type MenuItem = NonNullable<typeof menusData>["data"][number];
  type CatalogItem = NonNullable<typeof itemsData>["data"][number];

  const handleDeleteProfile = async (profile: ProfileItem) => {
    const confirmed = await confirm({
      title: "Deletar perfil de gastronomia",
      description: `O perfil "${profile.business?.name || profile.id}" sera removido do vertical de gastronomia.`,
      confirmLabel: "Deletar",
      variant: "destructive",
    });
    if (!confirmed) return;
    deleteProfileMutation.mutate(profile.id);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold font-display flex items-center gap-2">
          <ChefHat className="h-8 w-8" />
          Gestao de Gastronomia
        </h1>
        <p className="text-muted-foreground mt-1">
          Governanca de perfis, catalogo e integridade operacional do vertical.
        </p>
      </div>

      {(statsError || menuStatsError) && (
        <AdminErrorState
          title="Metricas de gastronomia indisponiveis"
          description={stats || menuStats ? "A leitura falhou; os valores exibidos podem estar desatualizados." : "Nao foi possivel medir perfis/menus agora. Nenhum zero foi inventado."}
          onRetry={() => { void refetchStats(); void refetchMenuStats(); }}
        />
      )}
      {(loadingStats || loadingMenuStats) && !stats && !menuStats ? (
        <p className="text-sm text-muted-foreground">Carregando metricas...</p>
      ) : null}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total de Perfis</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metric(stats?.total)}</div>
            <p className="text-xs text-muted-foreground mt-1">{metric(stats?.active)} ativos</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Com Delivery</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metric(stats?.withDelivery)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats && stats.total > 0 ? `${Math.round((stats.withDelivery / stats.total) * 100)}% do total` : "Sem denominador medido"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total de Menus</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metric(menuStats?.totalMenus)}</div>
            <p className="text-xs text-muted-foreground mt-1">{metric(menuStats?.totalCategories)} categorias</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total de Itens</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metric(menuStats?.totalItems)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Media: {menuStats?.avgItemsPerMenu == null ? "—" : menuStats.avgItemsPerMenu.toFixed(1)} por menu
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={(tab) => { setActiveTab(tab); setPage(1); }}>
        <TabsList>
          <TabsTrigger value="profiles" className="flex items-center gap-2">
            <ChefHat className="h-4 w-4" />
            Perfis
          </TabsTrigger>
          <TabsTrigger value="menus" className="flex items-center gap-2">
            <MenuIcon className="h-4 w-4" />
            Menus
          </TabsTrigger>
          <TabsTrigger value="items" className="flex items-center gap-2">
            <UtensilsCrossed className="h-4 w-4" />
            Itens
          </TabsTrigger>
          <TabsTrigger value="niches" className="flex items-center gap-2">
            <Pizza className="h-4 w-4" />
            Nichos
          </TabsTrigger>
          <TabsTrigger value="analytics" className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Integridade
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profiles" className="space-y-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Buscar por nome..."
                      value={search}
                      onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                      className="pl-9"
                    />
                  </div>
                </div>

                <Select value={cuisineFilter} onValueChange={setCuisineFilter}>
                  <SelectTrigger className="w-full md:w-[220px]">
                    <SelectValue placeholder="Tipo de cozinha" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {CUISINE_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={priceFilter} onValueChange={setPriceFilter}>
                  <SelectTrigger className="w-full md:w-[220px]">
                    <SelectValue placeholder="Faixa de preco" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="$">$ - Economico</SelectItem>
                    <SelectItem value="$$">$$ - Moderado</SelectItem>
                    <SelectItem value="$$$">$$$ - Caro</SelectItem>
                    <SelectItem value="$$$$">$$$$ - Muito caro</SelectItem>
                  </SelectContent>
                </Select>

                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setCuisineFilter("all");
                    setPriceFilter("all");
                    setPage(1);
                  }}
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Limpar
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              {loadingProfiles && !profilesData ? (
                <div className="text-center py-8">Carregando...</div>
              ) : profilesError && !profilesData ? (
                <AdminErrorState title="Falha ao carregar perfis" description="A fila de perfis nao foi lida; ela nao esta vazia por confirmacao." onRetry={() => void refetchProfiles()} />
              ) : profilesData && profilesData.data.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground">Nenhum perfil encontrado.</p>
              ) : (
                <>
                  {profilesError ? <p className="pb-3 text-sm text-destructive">Leitura falhou; lista pode estar desatualizada.</p> : null}
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Negocio</TableHead>
                        <TableHead>Cozinha</TableHead>
                        <TableHead>Preco</TableHead>
                        <TableHead>Delivery</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Acoes</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {profilesData?.data?.map((profile: ProfileItem) => (
                        <TableRow key={profile.id}>
                          <TableCell className="font-medium">{profile.business?.name || "-"}</TableCell>
                          <TableCell>{profile.cuisine_type}</TableCell>
                          <TableCell>{profile.price_range}</TableCell>
                          <TableCell>
                            {profile.delivery_enabled ? (
                              <Badge variant="secondary">Sim</Badge>
                            ) : (
                              <Badge variant="secondary">Nao</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {profile.status === "active" ? (
                              <Badge variant="secondary">Ativo</Badge>
                            ) : (
                              <Badge variant="secondary">Inativo</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  toggleProfileMutation.mutate({
                                    id: profile.id,
                                    isActive: profile.status !== "active",
                                  })
                                }
                              >
                                {profile.status === "active" ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteProfile(profile)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {profilesData ? (
                    <AdminPagination currentPage={page} totalPages={Math.max(profilesData.totalPages, 1)} totalItems={profilesData.count} itemsPerPage={PAGE_SIZE} onPageChange={setPage} />
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="menus">
          <Card>
            <CardContent className="pt-6">
              {loadingMenus && !menusData ? (
                <div className="text-center py-8">Carregando...</div>
              ) : menusError && !menusData ? (
                <AdminErrorState title="Falha ao carregar menus" description="A lista de menus nao foi lida; ela nao esta vazia por confirmacao." onRetry={() => void refetchMenus()} />
              ) : menusData && menusData.data.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground">Nenhum menu encontrado.</p>
              ) : (
                <>
                {menusError ? <p className="pb-3 text-sm text-destructive">Leitura falhou; lista pode estar desatualizada.</p> : null}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Menu</TableHead>
                      <TableHead>Negocio</TableHead>
                      <TableHead>Categorias</TableHead>
                      <TableHead>Itens</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Acao</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {menusData?.data?.map((menu: MenuItem) => (
                      <TableRow key={menu.id}>
                        <TableCell className="font-medium">{menu.name}</TableCell>
                        <TableCell>{menu.businessName || "-"}</TableCell>
                        <TableCell>{menu.categoryCount}</TableCell>
                        <TableCell>{menu.itemCount}</TableCell>
                        <TableCell>
                          {menu.is_active ? (
                            <Badge variant="secondary">Ativo</Badge>
                          ) : (
                            <Badge variant="secondary">Inativo</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              toggleMenuMutation.mutate({
                                id: menu.id,
                                isActive: !menu.is_active,
                              })
                            }
                          >
                            {menu.is_active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {menusData ? (
                  <AdminPagination currentPage={page} totalPages={Math.max(menusData.totalPages, 1)} totalItems={menusData.count} itemsPerPage={PAGE_SIZE} onPageChange={setPage} />
                ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="items">
          <Card>
            <CardContent className="pt-6">
              {loadingItems && !itemsData ? (
                <div className="text-center py-8">Carregando...</div>
              ) : itemsError && !itemsData ? (
                <AdminErrorState title="Falha ao carregar itens" description="A lista de itens nao foi lida; ela nao esta vazia por confirmacao." onRetry={() => void refetchItems()} />
              ) : itemsData && itemsData.data.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground">Nenhum item encontrado.</p>
              ) : (
                <>
                {itemsError ? <p className="pb-3 text-sm text-destructive">Leitura falhou; lista pode estar desatualizada.</p> : null}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead>Menu</TableHead>
                      <TableHead>Negocio</TableHead>
                      <TableHead>Preco</TableHead>
                      <TableHead>Imagem</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Acao</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itemsData?.data?.map((item: CatalogItem) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.name}</TableCell>
                        <TableCell>{item.categoryName || "-"}</TableCell>
                        <TableCell>{item.menuName || "-"}</TableCell>
                        <TableCell>{item.businessName || "-"}</TableCell>
                        <TableCell>{item.basePrice == null ? "Sem preco valido" : formatBrl(item.basePrice)}</TableCell>
                        <TableCell>
                          {item.image_url ? (
                            <Badge variant="secondary">Com imagem</Badge>
                          ) : (
                            <Badge variant="secondary">Sem imagem</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.is_available ? (
                            <Badge variant="secondary">Disponivel</Badge>
                          ) : (
                            <Badge variant="secondary">Indisponivel</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              toggleItemMutation.mutate({
                                id: item.id,
                                isAvailable: !item.is_available,
                              })
                            }
                          >
                            {item.is_available ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {itemsData ? (
                  <AdminPagination currentPage={page} totalPages={Math.max(itemsData.totalPages, 1)} totalItems={itemsData.count} itemsPerPage={PAGE_SIZE} onPageChange={setPage} />
                ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="niches" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Nichos - Pizzarias</CardTitle>
                  <CardDescription>
                    Gestao de empresas com nicho especifico (pizzaria)
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Buscar pizzaria por nome..."
                      value={search}
                      onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                      className="pl-9"
                    />
                  </div>
                </div>
              </div>

              {loadingNicheBusinesses && !nicheBusinessesData ? (
                <p className="text-muted-foreground">Carregando...</p>
              ) : nicheError && !nicheBusinessesData ? (
                <AdminErrorState title="Falha ao carregar nichos" description="A lista de pizzarias nao foi lida; ela nao esta vazia por confirmacao." onRetry={() => void refetchNiche()} />
              ) : nicheBusinessesData && nicheBusinessesData.data.length === 0 ? (
                <p className="text-muted-foreground">Nenhuma pizzaria encontrada.</p>
              ) : (
                <>
                {nicheError ? <p className="pb-3 text-sm text-destructive">Leitura falhou; lista pode estar desatualizada.</p> : null}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>Slug</TableHead>
                      <TableHead>Tipo de cozinha</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Acoes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {nicheBusinessesData?.data.map((business) => (
                      <TableRow key={business.id}>
                        <TableCell className="font-medium">{business.name}</TableCell>
                        <TableCell>
                          <code className="text-xs">{business.slug}</code>
                        </TableCell>
                        <TableCell>{business.cuisineType || "-"}</TableCell>
                        <TableCell>
                          {business.status === "active" ? (
                            <Badge variant="secondary">Ativo</Badge>
                          ) : (
                            <Badge variant="secondary">Inativo</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openSafeUrlInNewTab(`/negocio/${business.slug}/cardapio`, {
                                context: "admin-gastronomy-menu",
                              })
                            }
                          >
                            Ver Cardapio
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {nicheBusinessesData ? (
                  <AdminPagination currentPage={page} totalPages={Math.max(nicheBusinessesData.totalPages, 1)} totalItems={nicheBusinessesData.count} itemsPerPage={PAGE_SIZE} onPageChange={setPage} />
                ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Integridade operacional do catalogo</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {loadingIntegrity && !integrityData ? (
                  <p className="text-muted-foreground">Carregando...</p>
                ) : integrityError && !integrityData ? (
                  <AdminErrorState title="Integridade indisponivel" description="Nao foi possivel medir a integridade do catalogo agora." onRetry={() => void refetchIntegrity()} />
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <span>Perfis sem menu</span>
                      <Badge variant="outline">{metric(integrityData?.profilesWithoutMenus)}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Menus sem categorias</span>
                      <Badge variant="outline">{metric(integrityData?.menusWithoutCategories)}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Categorias sem itens</span>
                      <Badge variant="outline">{metric(integrityData?.categoriesWithoutItems)}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Itens sem preco valido</span>
                      <Badge variant="outline">{metric(integrityData?.itemsWithoutPrice)}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Itens sem imagem</span>
                      <Badge variant="outline">{metric(integrityData?.itemsWithoutImage)}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Perfis inativos com menu ativo</span>
                      <Badge variant="destructive">
                        {metric(integrityData?.inactiveProfilesWithActiveMenus)}
                      </Badge>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Link2 className="h-4 w-4" />
                  Ownership de promocoes (gastronomia)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {loadingOwnership && !ownershipData ? (
                  <p className="text-muted-foreground">Carregando...</p>
                ) : ownershipError && !ownershipData ? (
                  <AdminErrorState title="Ownership indisponivel" description="Nao foi possivel medir promocoes do vertical agora." onRetry={() => void refetchOwnership()} />
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <span>Negocios gastronomicos</span>
                      <Badge variant="outline">{metric(ownershipData?.gastronomyBusinesses)}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Promotions ativas/total</span>
                      <Badge variant="outline">
                        {metric(ownershipData?.promotionsActive)}/{metric(ownershipData?.promotionsTotal)}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Coupons ativos/total (sem vinculo com empresa)</span>
                      <Badge variant="outline">
                        {metric(ownershipData?.couponsActive)}/{metric(ownershipData?.couponsTotal)}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Menu promotions ativas/total</span>
                      <Badge variant="outline">
                        {metric(ownershipData?.menuPromotionsActive)}/{metric(ownershipData?.menuPromotionsTotal)}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground pt-2">
                      Governanca de promocoes e cupons permanece em
                      <code className="mx-1">/admin/promocoes</code> e
                      <code className="mx-1">/admin/cupons</code>.
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
      <ConfirmDialog />
    </div>
  );
}
