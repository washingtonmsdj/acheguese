import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const selectorState = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));
const refetch = vi.hoisted(() => vi.fn());

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/ba/salvador' }),
}));
vi.mock('../hooks/useSelectorTerritories', () => ({
  useSelectorTerritories: () => selectorState.current,
}));
vi.mock('../hooks/useUserTerritory', () => ({
  useUserTerritory: () => ({ homeDistrict: null, homeCity: null, hasHome: false }),
}));
vi.mock('../hooks/useActiveTerritory', () => ({
  useActiveTerritory: () => ({
    activeLocation: null,
    territoryMode: 'cidade',
    setTerritoryMode: vi.fn(),
  }),
}));
vi.mock('../hooks/useFormattedTerritoryLabel', () => ({
  useFormattedTerritoryLabel: () => ({ short: 'Salvador', full: 'Salvador, BA' }),
}));
vi.mock('@/core/routing/hooks/useFriendlyModuleUrls', () => ({
  useFriendlyModuleUrls: () => ({ base: '/ba/salvador' }),
}));
vi.mock('@/core/routing/utils/territoryUrls', () => ({
  extractRouteContext: () => ({ module: null }),
  geoPathToPublicUrl: (path: string) => path,
}));
vi.mock('@/core/routing/utils/pathNormalization', () => ({
  normalizeTerritoryPath: (path: string) => path,
}));
vi.mock('@/app/config/modules', () => ({
  getContextMessageFromPath: () => null,
}));
vi.mock('@/shared/components/ui/dialog', () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}));
vi.mock('@/shared/components/ui/scroll-area', () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/shared/components/ui/input', () => ({
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}));

import { TerritoryModeSelector } from './TerritoryModeSelector';
import { LocationType } from '../types';

const territory = {
  kind: 'location' as const,
  id: 'city-1',
  slug: 'salvador',
  name: 'Salvador',
  path: '/ba/salvador',
  type: LocationType.CITY,
};

function setState(state: Record<string, unknown>) {
  selectorState.current = {
    data: undefined,
    isLoading: false,
    isError: false,
    refetch,
    ...state,
  };
}

describe('TerritoryModeSelector — erro/carregamento/vazio honestos (onda 307B)', () => {
  beforeEach(() => {
    refetch.mockClear();
  });

  it('erro da query mostra alerta com retry, nunca seletor vazio silencioso', () => {
    setState({ isError: true, error: new Error('falha') });
    render(<TerritoryModeSelector />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      /não foi possível carregar os territórios/i,
    );
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('erro durante busca não afirma "nenhum resultado"', () => {
    setState({ isError: true, error: new Error('falha') });
    render(<TerritoryModeSelector />);

    fireEvent.change(screen.getByPlaceholderText(/buscar cidade ou bairro/i), {
      target: { value: 'feira' },
    });
    expect(screen.queryByText(/nenhum resultado/i)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('carregando mostra estado de carga e não afirma "nenhum resultado"', () => {
    setState({ isLoading: true });
    render(<TerritoryModeSelector />);

    expect(screen.getByRole('status')).toHaveTextContent(/carregando territórios/i);
    fireEvent.change(screen.getByPlaceholderText(/buscar cidade ou bairro/i), {
      target: { value: 'feira' },
    });
    expect(screen.queryByText(/nenhum resultado/i)).not.toBeInTheDocument();
  });

  it('vazio comprovado (sucesso sem territórios) é dito como vazio', () => {
    setState({ data: [] });
    render(<TerritoryModeSelector />);

    expect(screen.getByText(/nenhum território disponível/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sucesso com territórios lista normalmente, sem alerta nem carga', () => {
    setState({ data: [territory] });
    render(<TerritoryModeSelector />);

    expect(screen.getByText('Territorios disponiveis')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(/nenhum território disponível/i)).not.toBeInTheDocument();
  });

  it('busca sem resultado com dado carregado continua afirmando ausência', () => {
    setState({ data: [territory] });
    render(<TerritoryModeSelector />);

    fireEvent.change(screen.getByPlaceholderText(/buscar cidade ou bairro/i), {
      target: { value: 'xyz-inexistente' },
    });
    expect(screen.getByText(/nenhum resultado/i)).toBeInTheDocument();
  });
});
