import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationConfigForm } from '../components/hours/OperationConfigForm';
import { useOperationConfig } from '../hooks';

vi.mock('../hooks', () => ({
  useOperationConfig: vi.fn(),
}));

const mockedConfig = vi.mocked(useOperationConfig);
const updateConfig = vi.fn();

const savedConfig = {
  id: 'cfg-1',
  business_id: 'biz-1',
  accepts_pickup: true,
  accepts_delivery: false,
  accepts_dine_in: true,
  uses_own_delivery: false,
  uses_platform_delivery: false,
  preparation_time_min: 45,
  advance_order_hours: 0,
  is_temporarily_closed: false,
  temporarily_closed_reason: null,
  temporarily_closed_until: null,
  created_at: '',
  updated_at: '',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedConfig.mockReturnValue({
    config: savedConfig,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    updateConfig,
    isUpdating: false,
  } as never);
});

describe('onda 309A: OperationConfigForm não inventa número', () => {
  it('antecedência zero salva aparece como 0, não como campo vazio', () => {
    render(<OperationConfigForm businessId="biz-1" />);
    expect(screen.getByLabelText(/Pedidos com Antecedência/)).toHaveValue(0);
  });

  it('limpar o tempo de preparo bloqueia salvar em vez de gravar 0', () => {
    render(<OperationConfigForm businessId="biz-1" />);
    fireEvent.change(screen.getByLabelText(/Tempo de Preparo/), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar Configurações/ }));
    expect(updateConfig).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/tempo de preparo/i);
  });

  it('tempo de preparo negativo bloqueia salvar', () => {
    render(<OperationConfigForm businessId="biz-1" />);
    fireEvent.change(screen.getByLabelText(/Tempo de Preparo/), {
      target: { value: '-5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar Configurações/ }));
    expect(updateConfig).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/tempo de preparo/i);
  });

  it('antecedência fracionária não é truncada em silêncio: bloqueia salvar', () => {
    render(<OperationConfigForm businessId="biz-1" />);
    fireEvent.change(screen.getByLabelText(/Pedidos com Antecedência/), {
      target: { value: '1.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar Configurações/ }));
    expect(updateConfig).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/antecedência/i);
  });

  it('valores válidos salvam como informados, zero explícito incluído', () => {
    render(<OperationConfigForm businessId="biz-1" />);
    fireEvent.change(screen.getByLabelText(/Tempo de Preparo/), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar Configurações/ }));
    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({ preparation_time_min: 0, advance_order_hours: 0 }),
    );
  });
});
