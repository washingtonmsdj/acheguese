import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DeliveryAreaForm } from "../components/delivery/DeliveryAreaForm";
import type { DeliveryArea } from "@/core/business/services/GastronomyDeliveryAreaService";

/**
 * Onda 28 — taxa de entrega não informada não vira entrega grátis.
 * Área nova nascia com delivery_fee=0 pré-preenchido e apagar o campo
 * gravava parseFloat("")||0; o `required` era satisfeito pelo 0 numérico.
 * Zero explícito (entrega grátis intencional) continua permitido.
 */
describe("DeliveryAreaForm taxa onda28", () => {
  it("área nova sem informar taxa não salva", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#name")!, {
      target: { value: "Centro" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("editar apagando a taxa não salva grátis", () => {
    const onSave = vi.fn();
    const area = {
      id: "a1",
      name: "Centro",
      description: null,
      delivery_fee: 8,
      minimum_order_value: null,
      estimated_time_min: 30,
      is_active: true,
    } as unknown as DeliveryArea;
    const { container } = render(
      <DeliveryAreaForm area={area} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#delivery-fee")!, {
      target: { value: "" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("zero explícito salva entrega grátis", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#name")!, {
      target: { value: "Centro" },
    });
    fireEvent.change(container.querySelector("#delivery-fee")!, {
      target: { value: "0" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ delivery_fee: 0 }),
    );
  });

  it("taxa informada salva o valor", () => {
    const onSave = vi.fn();
    const { container } = render(
      <DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(container.querySelector("#name")!, {
      target: { value: "Centro" },
    });
    fireEvent.change(container.querySelector("#delivery-fee")!, {
      target: { value: "7.5" },
    });
    fireEvent.submit(container.querySelector("form")!);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ delivery_fee: 7.5 }),
    );
  });
});
