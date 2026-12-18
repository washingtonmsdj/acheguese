import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BusinessHoursForm } from './BusinessHoursForm';
import { useBusinessHours } from '../../hooks';

vi.mock('../../hooks', () => ({ useBusinessHours: vi.fn() }));
vi.mock('@/core/business', () => ({
  DAY_NAMES: ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'],
}));

const mocked = vi.mocked(useBusinessHours);
const setBulkHours = vi.fn();
const refetch = vi.fn();

function state(overrides: Record<string, unknown>) {
  return {
    hours: undefined,
    isLoading: false,
    error: null,
    refetch,
    setBulkHours,
    isSettingHours: false,
    ...overrides,
  } as never;
}

const realHours = [
  { day_of_week: 1, opens_at: '11:30:00', closes_at: '23:00:00', is_closed: false },
  { day_of_week: 0, opens_at: '11:30:00', closes_at: '15:00:00', is_closed: true },
];

describe('BusinessHoursForm (onda 295A)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('hidrata os horários reais ao carregar e salva eles, não o padrão 08–18', () => {
    mocked.mockReturnValue(state({ isLoading: true }));
    const { rerender } = render(<BusinessHoursForm businessId="biz-1" />);
    mocked.mockReturnValue(state({ hours: realHours }));
    rerender(<BusinessHoursForm businessId="biz-1" />);

    const opens = document.getElementById('opens-1') as HTMLInputElement;
    const closes = document.getElementById('closes-1') as HTMLInputElement;
    expect(opens.value).toBe('11:30');
    expect(closes.value).toBe('23:00');
    expect(document.getElementById('opens-0')).toBeNull(); // domingo fechado real

    fireEvent.click(screen.getByRole('button', { name: /salvar horários/i }));
    expect(setBulkHours).toHaveBeenCalledTimes(1);
    const saved = setBulkHours.mock.calls[0][0];
    expect(saved[1]).toEqual({ day_of_week: 1, opens_at: '11:30', closes_at: '23:00', is_closed: false });
    expect(saved[0].is_closed).toBe(true);
  });

  it('erro de leitura: alerta + retry, sem formulário padrão nem salvar', () => {
    mocked.mockReturnValue(state({ error: new Error('falha') }));
    render(<BusinessHoursForm businessId="biz-1" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByRole('button', { name: /salvar horários/i })).toBeNull();
    expect(document.getElementById('opens-1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(setBulkHours).not.toHaveBeenCalled();
  });

  it('semana vazia genuína ([]): padrão de novo cadastro editável e salvável', () => {
    mocked.mockReturnValue(state({ hours: [] }));
    render(<BusinessHoursForm businessId="biz-1" />);
    expect((document.getElementById('opens-1') as HTMLInputElement).value).toBe('08:00');
    fireEvent.click(screen.getByRole('button', { name: /salvar horários/i }));
    expect(setBulkHours).toHaveBeenCalledTimes(1);
  });

  it('refetch posterior não apaga edição em andamento', () => {
    mocked.mockReturnValue(state({ hours: realHours }));
    const { rerender } = render(<BusinessHoursForm businessId="biz-1" />);
    fireEvent.change(document.getElementById('opens-1') as HTMLInputElement, {
      target: { value: '10:00' },
    });
    mocked.mockReturnValue(state({ hours: realHours }));
    rerender(<BusinessHoursForm businessId="biz-1" />);
    expect((document.getElementById('opens-1') as HTMLInputElement).value).toBe('10:00');
  });
});
