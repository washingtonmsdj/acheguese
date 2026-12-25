import { describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';

/**
 * Onda 309A — "notas internas" nao podem sobrescrever a observacao do
 * cliente. Na base, updateInternalNotes gravava via updateOrderNotes no
 * mesmo `order.notes` do checkout (troco/endereco/observacao, exibido ao
 * cliente no tracking) e mapOrder devolvia internal_notes sempre null:
 * sucesso falso, perda da observacao e vazamento da nota interna.
 * Sem campo interno no SSOT (migration fora da lane), a API destrutiva
 * sai; nota interna so volta com campo servidor proprio.
 */
vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {
    getOrderById: vi.fn(),
    listTimeline: vi.fn(),
    updateOrderNotes: vi.fn(),
  },
}));

vi.mock('@/core/mobility/delivery/services/OrderDeliveryLinkReadService', () => ({
  OrderDeliveryLinkReadService: {
    getLatestPricingByOrderId: vi.fn(),
  },
}));

const mockedSSOT = vi.mocked(OrderDeliverySSOTService);

describe('OrderService notas internas (onda 309A)', () => {
  it('nao expoe API que sobrescreva a observacao do cliente', () => {
    expect('updateInternalNotes' in OrderService).toBe(false);
    expect(mockedSSOT.updateOrderNotes).not.toHaveBeenCalled();
  });

  it('leitura preserva a observacao do cliente e nao inventa nota interna', async () => {
    mockedSSOT.getOrderById.mockResolvedValue({
      success: true,
      data: {
        id: 'order-1',
        customer_profile_id: 'customer-1',
        merchant_profile_id: 'merchant-1',
        courier_profile_id: null,
        source_context: {
          source_type: 'gastronomy',
          source_id: 'business-1',
          source_reference: 'Loja Teste',
          source_metadata: {
            fulfillment_mode: 'takeout',
            customer_name: 'Cliente',
            customer_phone: '71999999999',
          },
        },
        logistics_status: 'pending',
        financial_status: 'not_applicable',
        financial_breakdown: {
          items_total: 20,
          delivery_fee: 0,
          discount_total: 0,
          order_total: 20,
        },
        items: [],
        payment_method: 'cash',
        notes: 'Troco para: R$ 100,00 | entregar na portaria',
        proof_of_delivery: null,
        failure_reason: null,
        created_at: '2026-12-18T00:00:00.000Z',
        updated_at: '2026-12-18T00:00:00.000Z',
      } as never,
    });
    mockedSSOT.listTimeline.mockResolvedValue({ success: true, data: [] });

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.notes).toBe('Troco para: R$ 100,00 | entregar na portaria');
    expect(result.data && 'internal_notes' in result.data).toBe(false);
  });
});
