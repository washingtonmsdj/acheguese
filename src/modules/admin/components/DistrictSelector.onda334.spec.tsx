import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DistrictSelector } from './DistrictSelector';

const mocks = vi.hoisted(() => ({
  cities: vi.fn(),
  districts: vi.fn(),
}));

vi.mock('../hooks/useLocationOptions', () => ({
  useCities: mocks.cities,
  useDistricts: mocks.districts,
}));

const city = { id: 'c1', name: 'Salvador', slug: 'salvador' };
const district = { id: 'd1', name: 'Pituba', slug: 'pituba' };

const ok = (data: unknown[]) => ({
  data,
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
});
const failed = () => ({
  data: undefined,
  isLoading: false,
  isError: true,
  error: new Error('boom'),
  refetch: vi.fn(),
});

beforeEach(() => {
  mocks.cities.mockReset();
  mocks.districts.mockReset();
  mocks.cities.mockReturnValue(ok([city]));
  mocks.districts.mockReturnValue(ok([district]));
});

describe('DistrictSelector honesto (onda 334A)', () => {
  it('erro ao carregar bairros não apaga a seleção nem vira lista vazia', () => {
    mocks.districts.mockReturnValue(failed());
    const onDistrictsChange = vi.fn();
    render(
      <DistrictSelector
        anchorCityId="c1"
        onAnchorCityChange={vi.fn()}
        selectedDistricts={['d1', 'd2']}
        onDistrictsChange={onDistrictsChange}
        anchorCityLocked
      />,
    );
    expect(screen.getByText(/Não foi possível carregar os bairros/i)).toBeTruthy();
    expect(screen.queryByText(/Nenhum bairro disponivel/i)).toBeNull();
    expect(onDistrictsChange).not.toHaveBeenCalled();
  });

  it('selecionado fora da lista ativa é avisado, não removido em silêncio', () => {
    const onDistrictsChange = vi.fn();
    render(
      <DistrictSelector
        anchorCityId="c1"
        onAnchorCityChange={vi.fn()}
        selectedDistricts={['d1', 'inativo']}
        onDistrictsChange={onDistrictsChange}
        anchorCityLocked
      />,
    );
    expect(onDistrictsChange).not.toHaveBeenCalled();
    expect(screen.getByText(/não estão na lista de bairros ativos/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Remover indisponíveis/i }));
    expect(onDistrictsChange).toHaveBeenCalledWith(['d1']);
  });

  it('erro ao carregar cidades é declarado com retry, não seletor vazio', () => {
    mocks.cities.mockReturnValue(failed());
    render(
      <DistrictSelector
        anchorCityId=""
        onAnchorCityChange={vi.fn()}
        selectedDistricts={[]}
        onDistrictsChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/Não foi possível carregar as cidades/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tentar novamente/i })).toBeTruthy();
  });

  it('trocar a cidade limpa a seleção de forma explícita', () => {
    mocks.cities.mockReturnValue(ok([city, { id: 'c2', name: 'Lauro', slug: 'lauro' }]));
    const onAnchorCityChange = vi.fn();
    const onDistrictsChange = vi.fn();
    render(
      <DistrictSelector
        anchorCityId="c1"
        onAnchorCityChange={onAnchorCityChange}
        selectedDistricts={['d1']}
        onDistrictsChange={onDistrictsChange}
      />,
    );
    fireEvent.change(screen.getByDisplayValue('Salvador'), { target: { value: 'c2' } });
    expect(onAnchorCityChange).toHaveBeenCalledWith('c2');
    expect(onDistrictsChange).toHaveBeenCalledWith([]);
  });
});
