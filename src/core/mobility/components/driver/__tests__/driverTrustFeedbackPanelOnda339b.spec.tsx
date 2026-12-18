import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  submitFeedback: vi.fn(),
  formProps: null as null | {
    title?: string;
    targets: Array<{ id: string; label: string }>;
    reasons: Array<{ value: string }>;
    onSubmit: (input: {
      subjectProfileId: string;
      rating: number;
      reasonCode: string;
      description: string | null;
    }) => Promise<unknown>;
  },
}));

vi.mock("@/core/trust", () => ({
  TRUST_ACTOR_ROLES: { CUSTOMER: "customer", MERCHANT: "merchant" },
  TrustFeedbackForm: (props: NonNullable<typeof mocks.formProps>) => {
    mocks.formProps = props;
    return (
      <div>
        <span>{props.title}</span>
        {props.targets.map((target) => (
          <span key={target.id}>{target.label}</span>
        ))}
      </div>
    );
  },
}));

vi.mock("@/core/mobility/services/MobilityTrustService", () => ({
  MobilityTrustService: { submitFeedback: mocks.submitFeedback },
}));

import { DriverTrustFeedbackPanel } from "../DriverTrustFeedbackPanel";
import type { MobilityRide } from "@/core/mobility/types/ride";

function ride(overrides: Partial<MobilityRide> = {}): MobilityRide {
  return {
    id: "ride-1",
    status: "completed",
    ride_mode: "ride",
    type: "viagem",
    feedback_roles: ["customer", "merchant"],
    ...overrides,
  };
}

const submission = (subjectProfileId: string) => ({
  subjectProfileId,
  rating: 2,
  reasonCode: "passenger_no_show",
  description: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.formProps = null;
  mocks.submitFeedback.mockResolvedValue({ ok: true });
});

describe("DriverTrustFeedbackPanel (onda 339B)", () => {
  it("corrida de passageiro: sem alvo loja e sem motivos de entrega", () => {
    render(<DriverTrustFeedbackPanel ride={ride()} />);

    expect(screen.getByText("Feedback da corrida")).toBeTruthy();
    expect(screen.getByText("Passageiro")).toBeTruthy();
    expect(screen.queryByText("Loja/restaurante")).toBeNull();
    const reasons = mocks.formProps?.reasons.map((reason) => reason.value) ?? [];
    expect(reasons).not.toContain("pickup_delay");
    expect(reasons).not.toContain("package_issue");
  });

  it("entrega: cliente e loja avaliáveis uma vez cada, depois confirmação", async () => {
    render(
      <DriverTrustFeedbackPanel
        ride={ride({ status: "delivered", ride_mode: "motoboy", type: "entrega" })}
      />,
    );

    expect(screen.getByText("Feedback da entrega")).toBeTruthy();
    expect(screen.getByText("Cliente da entrega")).toBeTruthy();
    expect(screen.getByText("Loja/restaurante")).toBeTruthy();
    expect(mocks.formProps?.reasons.map((r) => r.value)).toContain("package_issue");

    await act(async () => {
      await mocks.formProps?.onSubmit(submission("customer"));
    });
    expect(screen.queryByText("Cliente da entrega")).toBeNull();
    expect(screen.getByText("Loja/restaurante")).toBeTruthy();

    await act(async () => {
      await mocks.formProps?.onSubmit(submission("merchant"));
    });
    expect(screen.getByRole("status").textContent).toContain("já registrado");
    expect(mocks.submitFeedback).toHaveBeenCalledTimes(2);
    expect(mocks.submitFeedback).toHaveBeenNthCalledWith(1, "ride-1", submission("customer"));
    expect(mocks.submitFeedback).toHaveBeenNthCalledWith(2, "ride-1", submission("merchant"));
  });

  it("dois envios no mesmo tick para o mesmo alvo não duplicam", async () => {
    let resolveSubmit: (value: unknown) => void = () => undefined;
    mocks.submitFeedback.mockReturnValue(
      new Promise((resolve) => {
        resolveSubmit = resolve;
      }),
    );
    render(<DriverTrustFeedbackPanel ride={ride()} />);

    const onSubmit = mocks.formProps?.onSubmit;
    const first = onSubmit?.(submission("customer"));
    await expect(onSubmit?.(submission("customer"))).rejects.toThrow("já registrado");
    expect(mocks.submitFeedback).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSubmit({ ok: true });
      await first;
    });
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("erro libera retry e sucesso posterior registra uma única vez", async () => {
    mocks.submitFeedback
      .mockRejectedValueOnce(new Error("falha"))
      .mockResolvedValueOnce({ ok: true });
    render(<DriverTrustFeedbackPanel ride={ride()} />);

    await act(async () => {
      await expect(mocks.formProps?.onSubmit(submission("customer"))).rejects.toThrow("falha");
    });
    expect(screen.getByText("Passageiro")).toBeTruthy();

    await act(async () => {
      await mocks.formProps?.onSubmit(submission("customer"));
    });
    expect(mocks.submitFeedback).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it.each([
    ["id em branco", ride({ id: "   " })],
    ["status não terminal", ride({ status: "in_progress" })],
    ["status cancelado", ride({ status: "cancelled_by_driver" })],
    ["modo e alias divergentes", ride({ ride_mode: "motoboy", type: "viagem" })],
    ["tipo desconhecido", ride({ ride_mode: null, type: "outro" })],
    ["sem papéis provados", ride({ feedback_roles: ["driver"] })],
  ])("fail-closed sem formulário: %s", (_label, value) => {
    const { container } = render(<DriverTrustFeedbackPanel ride={value} />);
    expect(container.textContent).toBe("");
    expect(mocks.formProps).toBeNull();
  });

  it("trocar de corrida não herda a trava de duplicidade", async () => {
    const { rerender } = render(<DriverTrustFeedbackPanel ride={ride()} />);
    await act(async () => {
      await mocks.formProps?.onSubmit(submission("customer"));
    });
    expect(screen.getByRole("status")).toBeTruthy();

    rerender(<DriverTrustFeedbackPanel ride={ride({ id: "ride-2" })} />);
    expect(screen.getByText("Passageiro")).toBeTruthy();
  });
});
