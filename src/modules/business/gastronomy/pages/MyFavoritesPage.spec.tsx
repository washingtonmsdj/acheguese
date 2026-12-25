import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import MyFavoritesPage from './MyFavoritesPage';

const getCurrentUserFavorites = vi.fn();
const setFavorite = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
let session: { user: { id: string } | null; isLoading: boolean } = {
  user: { id: 'user-1' },
  isLoading: false,
};

vi.mock('@/core/business/services/gastronomy.favorites.queries', () => ({
  FavoritesQueryService: {
    getCurrentUserFavorites: (...args: unknown[]) => getCurrentUserFavorites(...args),
    setFavorite: (...args: unknown[]) => setFavorite(...args),
  },
}));

vi.mock('@/core/session', () => ({
  useSessionContext: () => session,
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/gastronomia/favoritos']}>
          <MyFavoritesPage />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

const favorite = {
  favorite_id: 'fav-1',
  business_id: 'biz-1',
  business_name: 'Padaria Sol',
  business_slug: 'padaria-sol',
  business_description: 'Pães artesanais',
  business_logo_url: null,
  business_banner_url: null,
  business_rating: 4.8,
  business_total_reviews: 12,
  business_is_verified: true,
  business_geographic_path: 'ba/salvador/pituba',
  cuisine_type: null,
  delivery_enabled: null,
  price_range: null,
  notify_on_promotions: false,
  notify_on_new_items: false,
  notes: null,
  tags: [],
  favorited_at: '2026-12-17T00:00:00.000Z',
};

describe('MyFavoritesPage', () => {
  beforeEach(() => {
    getCurrentUserFavorites.mockReset();
    setFavorite.mockReset();
    toastSuccess.mockReset();
    toastError.mockReset();
    session = { user: { id: 'user-1' }, isLoading: false };
  });

  it('sessão carregando é distinto de deslogado (sem flash de login)', () => {
    session = { user: null, isLoading: true };
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Carregando sua sessão...');
    expect(screen.queryByText('Entre para ver seus favoritos')).not.toBeInTheDocument();
  });

  it('erro de leitura não vira lista vazia e oferece nova tentativa', async () => {
    getCurrentUserFavorites.mockRejectedValueOnce(new Error('boom'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar seus favoritos',
    );
    expect(screen.queryByText('Nenhum favorito ainda')).not.toBeInTheDocument();
    expect(screen.queryByText(/0 estabelecimentos salvos/)).not.toBeInTheDocument();

    getCurrentUserFavorites.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(await screen.findByText('Nenhum favorito ainda')).toBeInTheDocument();
  });

  it('remoção que falha mantém o item e não anuncia sucesso', async () => {
    getCurrentUserFavorites.mockResolvedValue([favorite]);
    setFavorite.mockRejectedValue(new Error('boom'));
    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Remover Padaria Sol dos favoritos' }),
    );

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(setFavorite).toHaveBeenCalledWith('biz-1', false);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByText('Padaria Sol')).toBeInTheDocument();
  });

  it('remoção com sucesso usa o serviço canônico e o item sai após recarregar', async () => {
    getCurrentUserFavorites
      .mockResolvedValueOnce([favorite])
      .mockResolvedValue([]);
    setFavorite.mockResolvedValue(false);
    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Remover Padaria Sol dos favoritos' }),
    );

    await waitFor(() => expect(setFavorite).toHaveBeenCalledWith('biz-1', false));
    expect(await screen.findByText('Nenhum favorito ainda')).toBeInTheDocument();
    expect(toastSuccess).toHaveBeenCalledWith('Removido dos favoritos');
  });
  it('vazio real continua sendo vazio (onda 281)', async () => {
    getCurrentUserFavorites.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Nenhum favorito ainda')).toBeInTheDocument();
    expect(screen.queryByText('Não foi possível carregar seus favoritos')).not.toBeInTheDocument();
  });
});
