/**
 * MenuManagementPage - Página de gestão do cardápio
 *
 * SSOT: Usa hooks que consomem MenuService.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBusinessDashboardContext } from '@/modules/business/dashboard/businessDashboardContext';
import { useBusinessSubscription } from '@/core/billing';
import { useMenuCategories, useMenuItems, useGastronomyMenuId, useGastronomyProfile } from '@/modules/business/gastronomy/hooks';
import { CategoryList, CategoryForm, ItemCard, ItemForm } from '../components/menu';
import { PizzaAdminPanel } from '../niches';
import { UpgradePromptInline } from '../components';
import { useSessionContext } from '@/core/session';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { ConfirmActionDialog } from '@/shared/components/ConfirmActionDialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { ArrowLeft, ChevronLeft, ChevronRight, LayoutGrid, List, Plus, Search } from 'lucide-react';
import type { MenuCategory, MenuItem } from '@/core/business/services/MenuService';
import { businessManagementRoutes } from '@/core/business/utils/businessManagementRoutes';
import { PAGINATION } from '@/shared/constants';
import { isLaunchSurfaceEnabled } from '@/app/config/launchScope';

const MENU_ITEMS_PAGE_SIZE = PAGINATION.MEDIUM_LIMIT;

export default function MenuManagementPage() {
  const { businessId, businessDataId } = useBusinessDashboardContext();
  const navigate = useNavigate();
  const { entitlements, isLoading: loadingSubscription, error: subscriptionError } =
    useBusinessSubscription(businessDataId);
  const { user } = useSessionContext();
  const showBilling = isLaunchSurfaceEnabled('billing');

  const { menuId, isLoading: loadingMenuId, isError: menuIdError, refetch: refetchMenuId } =
    useGastronomyMenuId(businessDataId);
  const { data: gastronomyProfile } = useGastronomyProfile(businessDataId);

  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<MenuCategory | null>(null);
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'available' | 'paused' | 'soldOut'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [currentPage, setCurrentPage] = useState(1);
  const [categoryToDelete, setCategoryToDelete] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);

  const {
    categories,
    isLoading: loadingCategories,
    error: categoriesError,
    refetch: refetchCategories,
    createCategoryAsync,
    updateCategoryAsync,
    deleteCategoryAsync,
    reorderCategories,
    isCreating: creatingCategory,
    isUpdating: updatingCategory,
    isDeleting: deletingCategory,
  } = useMenuCategories(menuId ?? '');

  const {
    items,
    isLoading: loadingItems,
    error: itemsError,
    refetch: refetchItems,
    createItem,
    createItemAsync,
    updateItem,
    updateItemAsync,
    deleteItemAsync,
    toggleAvailability,
    isCreating: creatingItem,
    isUpdating: updatingItem,
    isDeleting: deletingItem,
    totalCount: filteredItemsCount,
    hasNextPage,
  } = useMenuItems(menuId ?? '', filterCategory === 'all' ? undefined : filterCategory, {
    page: currentPage,
    pageSize: MENU_ITEMS_PAGE_SIZE,
    searchQuery,
    status: filterStatus,
  });

  const { totalCount: totalItemsCount, error: totalItemsError } = useMenuItems(menuId ?? '', undefined, {
    page: 1,
    pageSize: 1,
  });

  const canUseCategories = entitlements.canUseMenuCategories;
  const canUseImages = entitlements.canUseMenuImages;
  const categoriesCount = categories?.length || 0;
  const totalPages = Math.max(1, Math.ceil(filteredItemsCount / MENU_ITEMS_PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [filterCategory, filterStatus, searchQuery]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const canAddMoreItems =
    entitlements.maxMenuItems === null || totalItemsCount < entitlements.maxMenuItems;

  const canAddMoreCategories =
    entitlements.maxCategories === null || categoriesCount < entitlements.maxCategories;
  const isPizzaria =
    gastronomyProfile?.niche_key === 'pizza' ||
    gastronomyProfile?.cuisine_type === 'pizzaria' ||
    gastronomyProfile?.cuisine_type === 'pizza';

  const handleCreateCategory = () => {
    if (!canUseCategories || !canAddMoreCategories) return;
    setSelectedCategory(null);
    setCategoryFormOpen(true);
  };

  const handleEditCategory = (category: MenuCategory) => {
    setSelectedCategory(category);
    setCategoryFormOpen(true);
  };

  const handleCategorySubmit = async (values: {
    name: string;
    description?: string;
    display_order?: number;
    is_active?: boolean;
  }) => {
    try {
      if (selectedCategory) {
        await updateCategoryAsync({ categoryId: selectedCategory.id, ...values });
      } else {
        if (!canUseCategories || !canAddMoreCategories) return false;
        await createCategoryAsync(values);
      }
    } catch {
      return false; // mantem formulario aberto (toast de erro vem do hook)
    }
    setCategoryFormOpen(false);
    setSelectedCategory(null);
    return true;
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete) return;
    try {
      await deleteCategoryAsync(categoryToDelete);
      setCategoryToDelete(null);
    } catch {
      // Dialogo permanece aberto p/ retry (ConfirmActionDialog assincrono).
    }
  };

  const handleCreateItem = () => {
    if (!canAddMoreItems) return;
    setSelectedItem(null);
    setItemFormOpen(true);
  };

  const handleEditItem = (item: MenuItem) => {
    setSelectedItem(item);
    setItemFormOpen(true);
  };

  const handleItemSubmit = async (values: {
    name: string;
    price: number;
    description?: string;
    image_url?: string;
    category_id?: string;
    preparation_time_min?: number;
    stock_quantity?: number;
    stock_alert_threshold?: number;
    is_available?: boolean;
    tags?: string[];
    allergens?: string[];
    nutritional_info?: Record<string, unknown>;
  }) => {
    const normalizedValues = {
      ...values,
      image_url: canUseImages ? values.image_url : undefined,
      category_id: canUseCategories ? values.category_id : undefined,
    };

    try {
      if (selectedItem) {
        await updateItemAsync({ itemId: selectedItem.id, ...normalizedValues });
      } else {
        if (!canAddMoreItems) return false;
        await createItemAsync(normalizedValues);
      }
    } catch {
      return false;
    }
    setItemFormOpen(false);
    setSelectedItem(null);
    return true;
  };

  const handleConfirmDeleteItem = async () => {
    if (!itemToDelete) return;
    try {
      await deleteItemAsync(itemToDelete);
      setItemToDelete(null);
    } catch {
      // Dialogo permanece aberto p/ retry (ConfirmActionDialog assincrono).
    }
  };

  const handleMarkItemSoldOut = (itemId: string) => {
    updateItem({ itemId, stock_quantity: 0, is_available: false });
  };

  const filteredItems = items ?? [];
  const firstVisibleItem = filteredItemsCount === 0
    ? 0
    : (currentPage - 1) * MENU_ITEMS_PAGE_SIZE + 1;
  const lastVisibleItem = Math.min(
    currentPage * MENU_ITEMS_PAGE_SIZE,
    filteredItemsCount,
  );

  if (loadingSubscription || loadingMenuId) {
    return (
      <div className="container max-w-6xl py-8">
        <p>Carregando...</p>
      </div>
    );
  }

  if (menuIdError) {
    return (
      <div className="container max-w-6xl py-8 space-y-8">
        <Button
          variant="ghost"
          size="sm"
          className="h-11"
          onClick={() => navigate(businessManagementRoutes.gastronomia(businessId!))}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar ao Dashboard
        </Button>
        <div className="text-center py-12" role="alert">
          <p className="text-lg font-medium mb-2">Não foi possível carregar o cardápio</p>
          <p className="text-sm text-muted-foreground mb-4">
            Houve um erro de leitura. Isso não significa que o cardápio esteja vazio.
          </p>
          <Button className="h-11" onClick={refetchMenuId}>Tentar novamente</Button>
        </div>
      </div>
    );
  }

  if (!menuId) {
    return (
      <div className="container max-w-6xl py-8 space-y-8">
        <Button
          variant="ghost"
          size="sm"
          className="h-11"
          onClick={() => navigate(businessManagementRoutes.gastronomia(businessId!))}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar ao Dashboard
        </Button>
        <div className="text-center py-12 text-muted-foreground">
          <p className="text-lg font-medium mb-2">Nenhum cardápio encontrado</p>
          <p className="text-sm">Configure o perfil gastronômico para criar seu cardápio.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container max-w-6xl py-8 space-y-8">
      <div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(businessManagementRoutes.gastronomia(businessId!))}
          className="mb-4 h-11"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar ao Dashboard
        </Button>
        <h1 className="text-3xl font-bold">Gestão de Cardápio</h1>
        <p className="text-muted-foreground mt-2">
          Gerencie categorias, itens, variações e adicionais
        </p>
      </div>

      {!entitlements.canUseAdvancedMenu && (
        <UpgradePromptInline
          businessId={businessId!}
          feature="Recursos avançados de cardápio"
          offerKey="catalog"
        />
      )}

      {subscriptionError && (
        <div className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg p-3" role="alert">
          Não foi possível confirmar o plano desta empresa; limites exibidos podem não refletir o plano atual.
        </div>
      )}

      <Tabs defaultValue="items" className="space-y-6">
        <TabsList>
          <TabsTrigger value="items">Itens</TabsTrigger>
          {canUseCategories && <TabsTrigger value="categories">Categorias</TabsTrigger>}
          {isPizzaria && <TabsTrigger value="pizzaria">Pizzaria</TabsTrigger>}
        </TabsList>

        <TabsContent value="items" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Itens do Cardápio</CardTitle>
              <CardDescription>
                {totalItemsCount}
                {entitlements.maxMenuItems !== null && ` / ${entitlements.maxMenuItems}`} itens
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                <div className="relative col-span-3 min-w-0 sm:col-span-1 sm:basis-full lg:basis-auto">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    aria-label="Buscar itens"
                    placeholder="Buscar itens..."
                    className="h-11 pl-10"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {canUseCategories && (
                  <Select value={filterCategory} onValueChange={setFilterCategory}>
                    <SelectTrigger className="h-11 w-full sm:w-[200px]" aria-label="Filtrar por categoria">
                      <SelectValue placeholder="Categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Categorias</SelectItem>
                      {categories?.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <Select value={filterStatus} onValueChange={(value: 'all' | 'available' | 'paused' | 'soldOut') => setFilterStatus(value)}>
                  <SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Filtrar por status">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Status</SelectItem>
                    <SelectItem value="available">Disponíveis</SelectItem>
                    <SelectItem value="paused">Pausados</SelectItem>
                    <SelectItem value="soldOut">Esgotados</SelectItem>
                  </SelectContent>
                </Select>

                <div className="col-span-1 inline-flex self-start justify-self-end rounded-lg border border-territory-border bg-territory-surface p-1 sm:col-auto sm:self-auto sm:justify-self-auto" aria-label="Modo de visualização">
                  <button
                    type="button"
                    aria-label="Visualizar em lista"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-territory-brand ${viewMode === 'list' ? 'bg-territory-brand text-territory-on-brand' : 'text-territory-muted hover:bg-territory-raised hover:text-territory-ink'}`}
                  >
                    <List className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Visualizar em grade"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-territory-brand ${viewMode === 'grid' ? 'bg-territory-brand text-territory-on-brand' : 'text-territory-muted hover:bg-territory-raised hover:text-territory-ink'}`}
                  >
                    <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <Button onClick={handleCreateItem} disabled={!canAddMoreItems} className="col-span-3 w-full sm:col-auto sm:w-auto">
                  <Plus className="w-4 h-4 mr-2" />
                  Novo Item
                </Button>
              </div>

              {!canUseImages && (
                <div className="text-sm text-muted-foreground bg-muted/50 border rounded-lg p-3">
                  {showBilling
                    ? 'Seu plano não permite imagens nos itens.'
                    : 'Imagens nos itens não estão habilitadas para esta empresa.'}
                </div>
              )}

              {!canAddMoreItems && (
                <div className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  {showBilling
                    ? `Você atingiu o limite de ${entitlements.maxMenuItems} itens. Faça upgrade para adicionar mais.`
                    : `Você atingiu o limite de ${entitlements.maxMenuItems} itens habilitado para esta empresa.`}
                </div>
              )}
            </CardContent>
          </Card>

          {itemsError || totalItemsError ? (
            <Card>
              <CardContent className="py-12 text-center" role="alert">
                <p className="font-medium mb-2">Não foi possível carregar os itens</p>
                <p className="text-sm text-muted-foreground mb-4">
                  Houve um erro de leitura. Isso não significa que não haja itens cadastrados.
                </p>
                <Button className="h-11" onClick={() => void refetchItems()}>Tentar novamente</Button>
              </CardContent>
            </Card>
          ) : loadingItems ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground">Carregando itens...</p>
              </CardContent>
            </Card>
          ) : itemsError || totalItemsError ? (
            <Card>
              <CardContent className="py-12 text-center" role="alert">
                <p className="text-muted-foreground mb-4">
                  Não foi possível carregar os itens do cardápio.
                </p>
                <Button onClick={() => void refetchItems()}>Tentar novamente</Button>
              </CardContent>
            </Card>
          ) : filteredItems.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground mb-4">
                  {searchQuery ? 'Nenhum item encontrado' : 'Nenhum item cadastrado ainda'}
                </p>
                {!searchQuery && (
                  <Button onClick={handleCreateItem} disabled={!canAddMoreItems}>
                    <Plus className="w-4 h-4 mr-2" />
                    Criar Primeiro Item
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5 4xl:grid-cols-6' : 'space-y-4'}>
                {filteredItems.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    onEdit={handleEditItem}
                    onDelete={setItemToDelete}
                    onToggleAvailability={(itemId, isAvailable) =>
                      toggleAvailability({ itemId, isAvailable })
                    }
                    onMarkSoldOut={handleMarkItemSoldOut}
                    layout={viewMode}
                  />
                ))}
              </div>

              {filteredItemsCount > MENU_ITEMS_PAGE_SIZE && (
                <Card>
                  <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted-foreground">
                      Exibindo {firstVisibleItem}–{lastVisibleItem} de {filteredItemsCount} itens
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11"
                        aria-label="Página anterior"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                      >
                        <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
                        Anterior
                      </Button>
                      <span className="min-w-24 text-center text-sm text-muted-foreground">
                        Página {currentPage} de {totalPages}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11"
                        aria-label="Próxima página"
                        disabled={!hasNextPage}
                        onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                      >
                        Próxima
                        <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </TabsContent>

        {canUseCategories && (
          <TabsContent value="categories">
            {categoriesError ? (
              <Card>
                <CardContent className="py-12 text-center" role="alert">
                  <p className="font-medium mb-2">Não foi possível carregar as categorias</p>
                  <p className="text-sm text-muted-foreground mb-4">
                    Houve um erro de leitura. Isso não significa que não haja categorias cadastradas.
                  </p>
                  <Button className="h-11" onClick={() => void refetchCategories()}>Tentar novamente</Button>
                </CardContent>
              </Card>
            ) : loadingCategories ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground">Carregando categorias...</p>
                </CardContent>
              </Card>
            ) : categoriesError ? (
              <Card>
                <CardContent className="py-12 text-center" role="alert">
                  <p className="text-muted-foreground mb-4">
                    Não foi possível carregar as categorias do cardápio.
                  </p>
                  <Button onClick={() => void refetchCategories()}>Tentar novamente</Button>
                </CardContent>
              </Card>
            ) : (
              <CategoryList
                categories={categories || []}
                onEdit={handleEditCategory}
                onDelete={setCategoryToDelete}
                onCreate={handleCreateCategory}
                onReorder={reorderCategories}
                canCreate={canAddMoreCategories}
                createDisabledReason={
                  entitlements.maxCategories !== null
                    ? `Limite de ${entitlements.maxCategories} categorias atingido.`
                    : undefined
                }
              />
            )}
          </TabsContent>
        )}

        {isPizzaria && businessDataId && user && (
          <TabsContent value="pizzaria">
            <PizzaAdminPanel businessId={businessDataId} userId={user.id} />
          </TabsContent>
        )}
      </Tabs>

      <CategoryForm
        open={categoryFormOpen}
        onClose={() => {
          setCategoryFormOpen(false);
          setSelectedCategory(null);
        }}
        onSubmit={handleCategorySubmit}
        category={selectedCategory}
        isSubmitting={creatingCategory || updatingCategory}
      />

      <ItemForm
        open={itemFormOpen}
        onClose={() => {
          setItemFormOpen(false);
          setSelectedItem(null);
        }}
        onSubmit={handleItemSubmit}
        item={selectedItem}
        categories={categories || []}
        isSubmitting={creatingItem || updatingItem}
        allowCategorySelection={canUseCategories}
        allowImage={canUseImages}
        isPizzaria={isPizzaria}
      />


      <ConfirmActionDialog
        open={!!categoryToDelete}
        onOpenChange={(open) => {
          if (!open) setCategoryToDelete(null);
        }}
        title="Deletar categoria"
        description="A categoria será removida do cardápio. Confira antes se existem itens dependentes dela."
        confirmLabel="Deletar categoria"
        onConfirm={handleConfirmDeleteCategory}
        disabled={deletingCategory}
      />

      <ConfirmActionDialog
        open={!!itemToDelete}
        onOpenChange={(open) => {
          if (!open) setItemToDelete(null);
        }}
        title="Deletar item"
        description="O item será removido do cardápio e deixará de aparecer para clientes."
        confirmLabel="Deletar item"
        onConfirm={handleConfirmDeleteItem}
        disabled={deletingItem}
      />
    </div>
  );
}
