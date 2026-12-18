import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DeliveryAreaForm } from "../components/delivery/DeliveryAreaForm";
import type { DeliveryArea } from "@/core/business/services/GastronomyDeliveryAreaService";

/**
 * Onda 29 — limpar pedido mínimo/descrição da área não limpava nada.
 * O form mandava `undefined`; no update o PostgREST omite a chave e a
 * coluna velha sobrevive, com toast de sucesso. Limpar tem de mandar
 * `null` explícito (colunas anuláveis no SSOT DeliveryArea).
 */
const area = {
  id: "a1",
  name: "Centro",
  description: "Só o centro",
  delivery_fee: 8,
  minimum_order_value: 50,
  estimated_time_min: 30,
  is_active: true,
} as unknown as DeliveryArea;

describe("DeliveryAreaForm limpar opcionais onda29", () => {
  it("editar apagando mínimo e descrição salva null nos dois", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm area={area} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#minimum-order")!, {
      target: { value: "" },
    });
    fireEvent.change(container.querySelector("#description")!, {
      target: { value: "" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        description: null,
        minimum_order_value: null,
      }),
    );
  });

  it("área nova sem opcionais salva null (não undefined)", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#name")!, {
      target: { value: "Centro" },
    });
    fireEvent.change(container.querySelector("#delivery-fee")!, {
      target: { value: "5" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        description: null,
        minimum_order_value: null,
      }),
    );
  });

  it("mínimo e descrição informados salvam os valores", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm area={area} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Só o centro",
        minimum_order_value: 50,
      }),
    );
  });

  it("mínimo zero explícito salva 0, não null", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm area={area} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#minimum-order")!, {
      target: { value: "0" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ minimum_order_value: 0 }),
    );
  });
});
