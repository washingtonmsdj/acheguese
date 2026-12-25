import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DriverStatsCard } from "./DriverStatsCard";
import { resolveDriverStatsCardModel } from "./driverStatsCardModel";

const mocks = vi.hoisted(() => ({
  activeProfile: null as Record<string, unknown> | null,
  getProfileByType: vi.fn(),
  getDriverStatsDetailed: vi.fn(),
  getReviewCount: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: mocks.activeProfile }),
}));
vi.mock("@/core/profiles/services", () => ({
  profileService: { getProfileByType: mocks.getProfileByType },
}));
vi.mock("@/core/mobility/services/MobilityService", () => ({
  mobilityService: { getDriverStatsDetailed: mocks.getDriverStatsDetailed },
}));
vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: { getReviewCount: mocks.getReviewCount },
}));

function renderCard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <DriverStatsCard />
    </QueryClientProvider>,
  );
}

const driverProfile = {
  id: "profile-driver-1",
  userId: "user-1",
  profileType: "driver",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.activeProfile = driverProfile;
  mocks.getProfileByType.mockResolvedValue({ id: "driver-1" });
  mocks.getReviewCount.mockResolvedValue(3);
});

describe("resolveDriverStatsCardModel (onda343b)", () => {
  it("valores provados fecham: conclusão derivada de concluídas/total", () => {
    const model = resolveDriverStatsCardModel(
      {
        total_rides: 10,
        total_rides_completed: 8,
        total_rides_cancelled: 1,
        cancellation_rate: 10,
        rating: 4.5,
      },
      3,
    );
    expect(model).toEqual({
      completedRides: 8,
      cancelledRides: 1,
      totalRides: 10,
      completionRate: 80,
      cancellationRate: 10,
      rating: 4.5,
      totalRatings: 3,
    });
  });

  it("ausente/inválido é desconhecido (null), nunca zero inventado", () => {
    const model = resolveDriverStatsCardModel({}, null);
    expect(model.completedRides).toBeNull();
    expect(model.cancelledRides).toBeNull();
    expect(model.totalRides).toBeNull();
    expect(model.completionRate).toBeNull();
    expect(model.cancellationRate).toBeNull();
    expect(model.rating).toBeNull();
    expect(model.totalRatings).toBeNull();
  });

  it("zero provado continua zero, mas sem taxa nem nota inventadas", () => {
    const model = resolveDriverStatsCardModel(
      {
        total_rides: 0,
        total_rides_completed: 0,
        total_rides_cancelled: 0,
        cancellation_rate: 0,
        rating: 0,
      },
      0,
    );
    expect(model.totalRides).toBe(0);
    expect(model.totalRatings).toBe(0);
    expect(model.completionRate).toBeNull();
    expect(model.rating).toBeNull();
  });

  it("fora do contrato e inconsistente não vira fato", () => {
    const model = resolveDriverStatsCardModel(
      {
        total_rides: 5,
        total_rides_completed: 9,
        total_rides_cancelled: -1,
        cancellation_rate: 150,
        rating: 99,
      },
      -2,
    );
    expect(model.completionRate).toBeNull();
    expect(model.cancelledRides).toBeNull();
    expect(model.cancellationRate).toBeNull();
    expect(model.rating).toBeNull();
    expect(model.totalRatings).toBeNull();

    const dirty = resolveDriverStatsCardModel(
      {
        total_rides: Number.NaN,
        total_rides_completed: 2.5,
        total_rides_cancelled: "abc",
        cancellation_rate: Number.POSITIVE_INFINITY,
        rating: "4.5",
      },
      "3",
    );
    expect(dirty.totalRides).toBeNull();
    expect(dirty.completedRides).toBeNull();
    expect(dirty.cancelledRides).toBeNull();
    expect(dirty.cancellationRate).toBeNull();
    expect(dirty.rating).toBeNull();
    expect(dirty.totalRatings).toBeNull();
  });
});

describe("DriverStatsCard (onda343b)", () => {
  it("perfil ativo não-motorista não consulta estatísticas de motorista", async () => {
    mocks.activeProfile = { ...driverProfile, profileType: "personal" };
    renderCard();
    expect(
      await screen.findByText("Estatísticas não disponíveis"),
    ).toBeTruthy();
    expect(mocks.getProfileByType).not.toHaveBeenCalled();
    expect(mocks.getDriverStatsDetailed).not.toHaveBeenCalled();
  });

  it("motorista com dados provados exibe taxa, nota e avaliações reais", async () => {
    mocks.getDriverStatsDetailed.mockResolvedValue({
      total_rides: 10,
      total_rides_completed: 8,
      total_rides_cancelled: 1,
      cancellation_rate: 10,
      rating: 4.5,
    });
    renderCard();
    expect(await screen.findByText("80%")).toBeTruthy();
    expect(screen.getByText("4.5")).toBeTruthy();
    expect(screen.getByText("3 avaliações")).toBeTruthy();
  });

  it("dados vazios não afirmam 0.0, 0% nem 'ainda sem avaliações'", async () => {
    mocks.getDriverStatsDetailed.mockResolvedValue({});
    mocks.getReviewCount.mockResolvedValue(null);
    renderCard();
    expect(await screen.findByText("Avaliações não informadas")).toBeTruthy();
    expect(screen.queryByText("0.0")).toBeNull();
    expect(screen.queryByText("0%")).toBeNull();
    expect(screen.queryByText("Ainda sem avaliações")).toBeNull();
    expect(
      screen.queryByText("A taxa de conclusão pode melhorar"),
    ).toBeNull();
  });

  it("erro de leitura é alerta com retry, não 'não disponíveis' genérico", async () => {
    mocks.getDriverStatsDetailed
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({
        total_rides: 2,
        total_rides_completed: 2,
        total_rides_cancelled: 0,
        cancellation_rate: 0,
        rating: 5,
      });
    renderCard();
    expect(
      await screen.findByText("Não foi possível carregar as estatísticas"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("100%")).toBeTruthy();
  });
});
