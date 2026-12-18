import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MenuManagementPage from '../pages/MenuManagementPage';
import {
  useGastronomyMenuId,
  useGastronomyProfile,
  useMenuCategories,
  useMenuItems,
} from '@/modules/business/gastronomy/hooks';

vi.mock('@/modules/business/dashboard/businessDashboardContext', () => ({
  useBusinessDashboardContext: () => ({ businessId: 'biz-1', businessDataId: 'data-1' }),
}));
vi.mock('@/core/billing', () => ({
  useBusinessSubscription: () => ({
    isLoading: false,
    entitlements: {
      canUseMenuCategories: true,
      canUseMenuImages: true,
      canUseAdvancedMenu: true,
      maxMenuItems: null,
      maxCategories: null,
    },
  }),
}));
vi.mock('@/core/session', () => ({ useSessionContext: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/app/config/launchScope', () => ({ isLaunchSurfaceEnabled: () => false }));
vi.mock('@/modules/business/gastronomy/hooks', () => ({
  useGastronomyMenuId: vi.fn(),
  useGastronomyProfile: vi.fn(),
  useMenuCategories: vi.fn(),
  useMenuItems: vi.fn(),
}));
vi.mock('../components/menu', () => ({
  CategoryList: () => <div data-testid="category-list" />,
  CategoryForm: () => null,
  ItemCard: () => <div data-testid="item-card" />,
  ItemForm: () => null,
}));
vi.mock('../niches', () => ({ PizzaAdminPanel: () => null }));
vi.mock('../components', () => ({ UpgradePromptInline: () => null }));

const menuIdMock = vi.mocked(useGastronomyMenuId);
const profileMock = vi.mocked(useGastronomyProfile);
const categoriesMock = vi.mocked(useMenuCategories);
const itemsMock = vi.mocked(useMenuItems);

const refetch = vi.fn();

function base() {
  menuIdMock.mockReturnValue({
    menuId: 'menu-1', isLoading: false, isError: false, refetch,
  } as never);
  profileMock.mockReturnValue({ data: null } as never);
  categoriesMock.mockReturnValue({
    categories: [], isLoading: false, error: null, refetch,
    createCategory: vi.fn(), updateCategory: vi.fn(), deleteCategory: vi.fn(),
    reorderCategories: vi.fn(), isCreating: false, isUpdating: false,
  } as never);
  itemsMock.mockReturnValue({
    items: [], isLoading: false, error: null, refetch,
    createItem: vi.fn(), createItemAsync: vi.fn(), updateItem: vi.fn(),
    updateItemAsync: vi.fn(), deleteItem: vi.fn(), toggleAvailability: vi.fn(),
    isCreating: false, isUpdating: false, totalCount: 0, hasNextPage: false,
  } as never);
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MenuManagementPage />
    </MemoryRouter>,
  );
}

describe('MenuManagementPage erro != vazio (onda 289)', () => {
  beforeEach(() => { vi.clearAllMocks(); base(); });

  it('erro ao resolver o cardápio não vira "Nenhum cardápio encontrado"', () => {
    menuIdMock.mockReturnValue({
      menuId: null, isLoading: false, isError: true, refetch,
    } as never);
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar o cardápio');
    expect(screen.queryByText('Nenhum cardápio encontrado')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('erro ao listar itens não vira "Nenhum item cadastrado ainda"', () => {
    itemsMock.mockReturnValue({
      items: undefined, isLoading: false, error: new Error('boom'), refetch,
      createItem: vi.fn(), createItemAsync: vi.fn(), updateItem: vi.fn(),
      updateItemAsync: vi.fn(), deleteItem: vi.fn(), toggleAvailability: vi.fn(),
      isCreating: false, isUpdating: false, totalCount: 0, hasNextPage: false,
    } as never);
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os itens');
    expect(screen.queryByText('Nenhum item cadastrado ainda')).not.toBeInTheDocument();
  });

  it('erro ao listar categorias não vira lista vazia', () => {
    categoriesMock.mockReturnValue({
      categories: undefined, isLoading: false, error: new Error('boom'), refetch,
      createCategory: vi.fn(), updateCategory: vi.fn(), deleteCategory: vi.fn(),
      reorderCategories: vi.fn(), isCreating: false, isUpdating: false,
    } as never);
    renderPage();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Categorias' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar as categorias');
    expect(screen.queryByTestId('category-list')).not.toBeInTheDocument();
  });

  it('vazio real continua vazio (sem erro)', () => {
    renderPage();
    expect(screen.getByText('Nenhum item cadastrado ainda')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
