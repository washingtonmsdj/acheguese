import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationalStatusCard } from '../components/dashboard/OperationalStatusCard';
import { BusinessHoursForm } from '../components/hours/BusinessHoursForm';
import { BusinessStatusBadge } from '../components/hours/BusinessStatusBadge';
import { ExceptionsManager } from '../components/hours/ExceptionsManager';
import { OperationConfigForm } from '../components/hours/OperationConfigForm';
import {
  useBusinessExceptions,
  useBusinessHours,
  useBusinessStatus,
  useOperationConfig,
} from '../hooks';
import { useBusinessStatus as useRealBusinessStatus } from '../hooks/useBusinessStatus';

vi.mock('../hooks', () => ({
  useBusinessHours: vi.fn(),
  useBusinessExceptions: vi.fn(),
  useBusinessStatus: vi.fn(),
  useOperationConfig: vi.fn(),
}));

vi.mock('@/core/business', () => ({
  DAY_NAMES: [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
  ],
  BusinessHoursService: { getStatus: vi.fn() },
}));

const mockedHours = vi.mocked(useBusinessHours);
const mockedExceptions = vi.mocked(useBusinessExceptions);
const mockedStatus = vi.mocked(useBusinessStatus);
const mockedConfig = vi.mocked(useOperationConfig);

const baseHours = {
  isLoading: false,
  error: null,
  refetch: vi.fn(),
  setDayHours: vi.fn(),
  setBulkHours: vi.fn(),
  isSettingHours: false,
};

const baseConfig = {
  config: null,
  isLoading: false,
  error: null,
  refetch: vi.fn(),
  updateConfig: vi.fn(),
  isUpdating: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('BusinessHoursForm (onda 283)', () => {
  it('hidrata os horários reais salvos, não o padrão 08–18', () => {
    mockedHours.mockReturnValue({
      ...baseHours,
      hours: [
        {
          id: '1',
          business_id: 'b1',
          day_of_week: 1,
          opens_at: '09:30:00',
          closes_at: '19:00:00',
          is_closed: false,
          created_at: '',
          updated_at: '',
        },
      ],
    } as never);

    const { container } = render(<BusinessHoursForm businessId="b1" />);

    expect(container.querySelector<HTMLInputElement>('#opens-1')?.value).toBe('09:30');
    expect(container.querySelector<HTMLInputElement>('#closes-1')?.value).toBe('19:00');
    // Dia ausente em configuração parcial é fechado (semântica do RPC), não aberto inventado.
    expect(screen.getByLabelText('Fechado', { selector: '#closed-0' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('empresa sem horários renderiza o modelo inicial sem loop e salva 7 dias', () => {
    const setBulkHours = vi.fn();
    mockedHours.mockReturnValue({ ...baseHours, hours: [], setBulkHours } as never);

    render(<BusinessHoursForm businessId="b1" />);
    fireEvent.click(screen.getByRole('button', { name: /salvar horários/i }));

    expect(setBulkHours).toHaveBeenCalledTimes(1);
    expect(setBulkHours.mock.calls[0][0]).toHaveLength(7);
  });

  it('erro de leitura não vira formulário padrão salvável', () => {
    const refetch = vi.fn();
    mockedHours.mockReturnValue({
      ...baseHours,
      hours: undefined,
      error: new Error('falha'),
      refetch,
    } as never);

    render(<BusinessHoursForm businessId="b1" />);

    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByRole('button', { name: /salvar horários/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('bloqueia salvar dia aberto com abertura igual ao fechamento', () => {
    const setBulkHours = vi.fn();
    mockedHours.mockReturnValue({ ...baseHours, hours: [], setBulkHours } as never);

    const { container } = render(<BusinessHoursForm businessId="b1" />);
    fireEvent.change(container.querySelector('#closes-1') as HTMLInputElement, {
      target: { value: '08:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /salvar horários/i }));

    expect(setBulkHours).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/segunda-feira/i);
  });
});

describe('OperationConfigForm (onda 283)', () => {
  it('erro de leitura não vira configuração padrão salvável', () => {
    mockedConfig.mockReturnValue({
      ...baseConfig,
      config: undefined,
      error: new Error('falha'),
    } as never);

    render(<OperationConfigForm businessId="b1" />);

    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByRole('button', { name: /salvar configurações/i })).toBeNull();
  });

  it('refetch não apaga a configuração já hidratada/em edição', () => {
    const config = {
      id: 'c1',
      business_id: 'b1',
      accepts_pickup: false,
      accepts_delivery: false,
      accepts_dine_in: true,
      uses_own_delivery: false,
      uses_platform_delivery: false,
      preparation_time_min: 45,
      advance_order_hours: null,
      is_temporarily_closed: true,
      temporarily_closed_reason: 'Reforma',
      temporarily_closed_until: null,
      created_at: '',
      updated_at: '',
    };
    mockedConfig.mockReturnValue({ ...baseConfig, config } as never);
    const { rerender } = render(<OperationConfigForm businessId="b1" />);
    expect(screen.getByLabelText(/fechamento temporário/i)).toHaveAttribute(
      'aria-checked',
      'true',
    );

    mockedConfig.mockReturnValue({
      ...baseConfig,
      config: { ...config, is_temporarily_closed: false },
    } as never);
    rerender(<OperationConfigForm businessId="b1" />);

    expect(screen.getByLabelText(/fechamento temporário/i)).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

describe('ExceptionsManager (onda 283)', () => {
  it('erro de leitura não é lista vazia afirmada', () => {
    const refetch = vi.fn();
    mockedExceptions.mockReturnValue({
      exceptions: undefined,
      isLoading: false,
      error: new Error('falha'),
      refetch,
      setException: vi.fn(),
      deleteException: vi.fn(),
      isSettingException: false,
    } as never);

    render(<ExceptionsManager businessId="b1" />);

    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível carregar/i);
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('só limpa o formulário depois que o servidor confirma', async () => {
    let confirmSave: () => void = () => {};
    const setException = vi.fn(() => new Promise<void>((resolve) => { confirmSave = resolve; }));
    mockedExceptions.mockReturnValue({
      exceptions: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      setException,
      deleteException: vi.fn(),
      isSettingException: false,
    } as never);

    const { container } = render(<ExceptionsManager businessId="b1" />);
    fireEvent.click(screen.getByRole('button', { name: /adicionar exceção/i }));
    fireEvent.change(container.querySelector('#exception-date') as HTMLInputElement, {
      target: { value: '2026-12-25' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^adicionar exceção$/i }));

    expect(setException).toHaveBeenCalledTimes(1);
    // Sem confirmação, o que foi digitado continua na tela.
    expect(container.querySelector<HTMLInputElement>('#exception-date')?.value).toBe(
      '2026-12-25',
    );

    await act(async () => { confirmSave(); });
    expect(container.querySelector('#exception-date')).toBeNull();
  });
});

describe('status aberto/fechado honesto (onda 283)', () => {
  it('badge com status desconhecido não afirma Fechado', () => {
    mockedStatus.mockReturnValue({
      isOpen: null,
      nextOpening: null,
      isLoading: false,
      error: new Error('falha'),
      refetch: vi.fn(),
    } as never);

    render(<BusinessStatusBadge businessId="b1" />);

    expect(screen.getByText(/status indisponível/i)).toBeInTheDocument();
    expect(screen.queryByText('Fechado')).toBeNull();
  });

  it('badge com status conhecido fechado afirma Fechado', () => {
    mockedStatus.mockReturnValue({
      isOpen: false,
      nextOpening: null,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    } as never);

    render(<BusinessStatusBadge businessId="b1" />);

    expect(screen.getByText('Fechado')).toBeInTheDocument();
  });

  it('card operacional com erro não afirma Fechado', () => {
    mockedStatus.mockReturnValue({
      isOpen: null,
      nextOpening: null,
      isLoading: false,
      error: new Error('falha'),
      refetch: vi.fn(),
    } as never);
    mockedConfig.mockReturnValue({ ...baseConfig } as never);

    render(<OperationalStatusCard businessDataId="b1" />);

    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByText('Fechado')).toBeNull();
  });

  it('useBusinessStatus devolve null em erro e false só com dado', async () => {
    const { BusinessHoursService } = await import('@/core/business');
    const getStatus = vi.mocked(BusinessHoursService.getStatus);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {children}
      </QueryClientProvider>
    );

    getStatus.mockResolvedValue({ data: null, error: 'falha' });
    const failed = renderHook(() => useRealBusinessStatus('b1'), { wrapper });
    await waitFor(() => expect(failed.result.current.error).not.toBeNull());
    expect(failed.result.current.isOpen).toBeNull();

    getStatus.mockResolvedValue({
      data: { isOpen: false, nextOpening: null },
      error: null,
    });
    const closed = renderHook(() => useRealBusinessStatus('b2'), { wrapper });
    await waitFor(() => expect(closed.result.current.isOpen).toBe(false));
  });
});
