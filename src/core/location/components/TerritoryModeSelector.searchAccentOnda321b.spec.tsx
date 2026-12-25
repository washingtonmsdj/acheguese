import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/ba/salvador' }),
}));
vi.mock('../hooks/useSelectorTerritories', () => ({
  useSelectorTerritories: () => ({
    data: [
      {
        kind: 'location',
        id: 'city-sp',
        slug: 'sao-paulo',
        name: 'São Paulo',
        path: '/sp/sao-paulo',
        type: 'city',
      },
      {
        kind: 'location',
        id: 'district-sc',
        slug: 'sao-cristovao',
        name: 'São Cristóvão',
        path: '/ba/salvador/sao-cristovao',
        type: 'district',
      },
      {
        kind: 'location',
        id: 'city-ssa',
        slug: 'salvador',
        name: 'Salvador',
        path: '/ba/salvador',
        type: 'city',
      },
    ],
  }),
}));
vi.mock('../hooks/useUserTerritory', () => ({
  useUserTerritory: () => ({
    homeDistrict: { id: 'home-1', name: 'Conceição', path: '/ba/salvador/conceicao' },
    homeCity: null,
    hasHome: false,
  }),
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

function search(value: string) {
  render(<TerritoryModeSelector />);
  fireEvent.change(screen.getByPlaceholderText(/buscar cidade ou bairro/i), {
    target: { value },
  });
}

describe('TerritoryModeSelector — busca acento/multi-termo (onda 321B)', () => {
  it('sem acento acha cidade acentuada', () => {
    search('sao paulo');
    expect(screen.getByText('São Paulo')).toBeInTheDocument();
    expect(screen.queryByText(/nenhum resultado/i)).not.toBeInTheDocument();
  });

  it('multi-termo fora de ordem e com acento no termo acha bairro', () => {
    search('cristóvão são');
    expect(screen.getByText('São Cristóvão')).toBeInTheDocument();
  });

  it('meu bairro sem acento continua achando', () => {
    search('conceicao');
    expect(screen.getByText('Conceição')).toBeInTheDocument();
  });

  it('termo sem match segue vazio honesto, nunca lista tudo', () => {
    search('xyzabc');
    expect(screen.getByText(/nenhum resultado/i)).toBeInTheDocument();
    expect(screen.queryByText('São Paulo')).not.toBeInTheDocument();
  });
});
