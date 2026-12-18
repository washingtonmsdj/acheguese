import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * Onda 291B — consumidor de getReviews: erro renderiza alerta + retry
 * (nunca "0.0 / nenhuma avaliação"); com stale mantém a lista avisando
 * desatualização; loading não finge vazio; vazio real continua vazio.
 */

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        ({ children, ...props }: Record<string, unknown>) => {
          const Tag = tag as keyof JSX.IntrinsicElements;
          const { initial, whileInView, viewport, transition, animate, exit, ...rest } =
            props as Record<string, unknown>;
          void initial; void whileInView; void viewport;
          void transition; void animate; void exit;
          return <Tag {...(rest as object)}>{children as React.ReactNode}</Tag>;
        },
    },
  ),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { EventReviews } from "../EventReviews";
import type { EventReview } from "@/core/community-events/services/EventEngagementService";

const stale: EventReview[] = [
  {
    id: "r1", eventId: "e1", reviewerProfileId: "p1", userName: "Ana",
    rating: 5, comment: "Muito bom mesmo", date: "2026-12-18T12:00:00.000Z",
    helpful: 2, verified: true,
  },
];

const base = { eventId: "e1", eventTitle: "Festa", eventDate: "2026-12-01" };

describe("EventReviews — erro != vazio/0 (onda291b)", () => {
  it("erro sem stale: alerta + retry, sem stats 0 nem 'nenhuma avaliação'", () => {
    const onRetry = vi.fn();
    render(<EventReviews {...base} reviews={[]} reviewsError onRetryReviews={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Nao foi possivel carregar/);
    expect(screen.queryByText(/Nenhuma avaliacao publicada/)).not.toBeInTheDocument();
    expect(screen.queryByText("0.0")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("erro com stale: mantém lista e avisa desatualização", () => {
    render(
      <EventReviews {...base} reviews={stale} reviewsError onRetryReviews={() => undefined} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/desatualizadas/);
    expect(screen.getByText("Muito bom mesmo")).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma avaliacao publicada/)).not.toBeInTheDocument();
  });

  it("loading: não finge vazio nem 0", () => {
    render(<EventReviews {...base} reviews={[]} reviewsLoading />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma avaliacao publicada/)).not.toBeInTheDocument();
    expect(screen.queryByText("0.0")).not.toBeInTheDocument();
  });

  it("vazio real (sem erro): continua mostrando nenhuma avaliação", () => {
    render(<EventReviews {...base} reviews={[]} />);
    expect(screen.getByText(/Nenhuma avaliacao publicada/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
