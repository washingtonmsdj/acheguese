import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/integrations/supabase';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';

vi.mock('@/integrations/supabase', () => ({
  supabase: {
    functions: {
      invoke: vi.fn(),
    },
    from: vi.fn(),
  },
}));

describe('OrderDeliverySSOTService.updateOrderNotes', () => {
  const mockedFunctionsInvoke = vi.mocked(supabase.functions.invoke);
  const mockedSupabaseFrom = vi.mocked(supabase.from);

  beforeEach(() => {
    mockedFunctionsInvoke.mockReset();
    mockedSupabaseFrom.mockReset();
  });

  it('retorna erro de compliance quando rpc nao existe', async () => {
    mockedFunctionsInvoke.mockResolvedValue({
      data: {
        error: 'Could not find the function public.delivery_update_order_notes',
      },
      error: null,
    } as never);

    const result = await OrderDeliverySSOTService.updateOrderNotes({
      order_id: 'order-1',
      notes: 'nota',
      actor_profile_id: 'actor-1',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('delivery_update_order_notes');
    expect(result.error).toContain('bloqueada por compliance SSOT');
  });

  it('atualiza com sucesso quando rpc existe', async () => {
    // Fidelidade do mock (arbitragem onda-pc-1, frente residuo-entregas-2):
    // a RPC real delivery_update_order_notes e RETURNS orders e devolve a
    // linha COMPLETA do pedido ja atualizada (migration original
    // 20260512194000 e a vigente 20260702100000, ambas RETURN v_order), e o
    // broker delivery-rpc repassa essa linha em { data: row }. A versao
    // anterior desta spec mockava so { id: 'order-1' } — forma que a RPC
    // nunca retorna — e a hidratacao fail-closed (parseOrderRecord) rejeitava
    // a linha sem payment_mode/delivery_mode/breakdown, fazendo o servico
    // devolver success:false. Defeito do mock, nao do servico: com a forma
    // real da RPC, o caminho de producao fecha com sucesso.
    const updatedOrderRow = {
      id: 'order-1',
      customer_profile_id: 'customer-1',
      merchant_profile_id: 'merchant-1',
      courier_profile_id: null,
      payment_mode: 'direct_to_merchant',
      delivery_mode: 'merchant_own_fleet',
      logistics_status: 'pending',
      financial_status: 'pending_payment',
      items_total: 50,
      delivery_fee: 7,
      discount_total: 0,
      order_total: 57,
      platform_fee_amount: null,
      merchant_net_amount: null,
      courier_amount: null,
      notes: 'nota atualizada',
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:05:00.000Z',
    };
    mockedFunctionsInvoke.mockResolvedValue({
      data: {
        data: updatedOrderRow,
      },
      error: null,
    } as never);

    const selectMock = vi.fn().mockReturnThis();
    const eqMock = vi.fn().mockReturnThis();
    const orderMock = vi.fn().mockResolvedValue({
      data: [],
      error: null,
    });
    mockedSupabaseFrom.mockReturnValue({
      select: selectMock,
      eq: eqMock,
      order: orderMock,
    } as never);

    const result = await OrderDeliverySSOTService.updateOrderNotes({
      order_id: 'order-1',
      notes: '  nota atualizada  ',
      actor_profile_id: 'actor-1',
      metadata: { source: 'test' },
    });

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('order-1');
    expect(result.data?.notes).toBe('nota atualizada');
    expect(mockedFunctionsInvoke).toHaveBeenCalledWith(
      'delivery-rpc',
      expect.objectContaining({
        body: {
          action: 'updateOrderNotes',
          params: expect.objectContaining({
            orderId: 'order-1',
            notes: 'nota atualizada',
            actorProfileId: 'actor-1',
          }),
        },
      }),
    );
  });
});
