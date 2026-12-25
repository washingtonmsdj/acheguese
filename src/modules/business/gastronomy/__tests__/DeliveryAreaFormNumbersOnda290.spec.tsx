import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DeliveryAreaForm } from "../components/delivery/DeliveryAreaForm";
import {
  buildDeliveryAreaFormFields,
  judgeDeliveryAreaForm,
} from "../components/delivery/deliveryAreaFormValues";
import type { DeliveryArea } from "@/core/business/services/GastronomyDeliveryAreaService";

const base = {
  name: "Centro",
  description: "",
  delivery_fee: "7.50",
  minimum_order_value: "",
  estimated_time_min: "40",
  is_active: true,
};

describe("juiz do DeliveryAreaForm (onda 290A)", () => {
  it("taxa vazia/invalida bloqueia; zero digitado e entrega gratis provada", () => {
    for (const fee of ["", " ", "-1", "1.999", "abc"]) {
      const judgement = judgeDeliveryAreaForm({ ...base, delivery_fee: fee });
      expect(judgement.ok).toBe(false);
      if (!judgement.ok) expect(judgement.errors.delivery_fee).toBeTruthy();
    }
    const zero = judgeDeliveryAreaForm({ ...base, delivery_fee: "0" });
    expect(zero.ok && zero.data.delivery_fee).toBe(0);
  });

  it("tempo vazio/zero/fracionario bloqueia, nunca vira 30 inventado", () => {
    for (const time of ["", "0", "-5", "30.5", "abc"]) {
      const judgement = judgeDeliveryAreaForm({ ...base, estimated_time_min: time });
      expect(judgement.ok).toBe(false);
      if (!judgement.ok) expect(judgement.errors.estimated_time_min).toBeTruthy();
    }
  });

  it("pedido minimo: vazio e ausencia, 0 e zero, invalido bloqueia (sem NaN)", () => {
    const empty = judgeDeliveryAreaForm(base);
    expect(empty.ok && empty.data.minimum_order_value).toBeNull();
    const zero = judgeDeliveryAreaForm({ ...base, minimum_order_value: "0" });
    expect(zero.ok && zero.data.minimum_order_value).toBe(0);
    for (const minimum of ["-5", "10.999", "abc"]) {
      const judgement = judgeDeliveryAreaForm({ ...base, minimum_order_value: minimum });
      expect(judgement.ok).toBe(false);
      if (!judgement.ok) expect(judgement.errors.minimum_order_value).toBeTruthy();
    }
  });

  it("nome so com espacos bloqueia; nome valido vai aparado", () => {
    expect(judgeDeliveryAreaForm({ ...base, name: "   " }).ok).toBe(false);
    const judgement = judgeDeliveryAreaForm({ ...base, name: "  Centro  " });
    expect(judgement.ok && judgement.data.name).toBe("Centro");
  });

  it("valores iniciais: nova sem taxa; editar preserva minimo 0 e taxa 0", () => {
    expect(buildDeliveryAreaFormFields(null).delivery_fee).toBe("");
    const area = {
      id: "a1",
      business_id: "b1",
      name: "Centro",
      description: null,
      delivery_fee: 0,
      minimum_order_value: 0,
      estimated_time_min: 45,
      is_active: true,
      created_at: "",
      updated_at: "",
    } as unknown as DeliveryArea;
    const fields = buildDeliveryAreaFormFields(area);
    expect(fields.delivery_fee).toBe("0");
    expect(fields.minimum_order_value).toBe("0");
    expect(fields.estimated_time_min).toBe("45");
  });
});

describe("DeliveryAreaForm (onda 290A)", () => {
  it("limpar a taxa e salvar mostra erro e nao chama onSave (sem gratis falso)", () => {
    const onSave = vi.fn();
    render(<DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome da Área/), {
      target: { value: "Centro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Criar Área/ }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/taxa de entrega/i);
  });

  it("zero explicito na taxa salva entrega gratis intencional", () => {
    const onSave = vi.fn();
    render(<DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome da Área/), {
      target: { value: "Centro" },
    });
    fireEvent.change(screen.getByLabelText(/Taxa de Entrega/), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Criar Área/ }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Centro", delivery_fee: 0, estimated_time_min: 30 }),
    );
  });

  it("limpar o tempo nao volta para 30: bloqueia com erro", () => {
    const onSave = vi.fn();
    render(<DeliveryAreaForm onSave={onSave} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome da Área/), {
      target: { value: "Centro" },
    });
    fireEvent.change(screen.getByLabelText(/Taxa de Entrega/), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByLabelText(/Tempo Estimado/), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Criar Área/ }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/tempo estimado/i);
  });
});
