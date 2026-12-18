import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityRpcOperationsPanel } from "@/core/admin/components/CommunityRpcOperationsPanel";
import { communityRpcOperationsService } from "@/core/admin/services/CommunityRpcOperationsService";

const supabaseMock = vi.hoisted(() => ({ rpc: vi.fn() }));
const queryMock = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("@/integrations/supabase", () => ({ supabase: supabaseMock }));
vi.mock("@/core/admin/hooks/useCommunityRpcOperations", () => ({
  useCommunityRpcOperations: () => queryMock.current,
}));

const metricRow = {
  action: "createAlert",
  bucket_started_at: "2026-07-14T12:00:00.000Z",
  total_requests: 25,
  successful_requests: 24,
  failed_requests: 1,
  error_rate_percent: 4,
  average_duration_ms: 120,
  p50_duration_ms: 100,
  p95_duration_ms: 250,
  p99_duration_ms: 300,
  maximum_duration_ms: 320,
};

const sloRow = {
  action: "createAlert",
  total_requests: 25,
  error_rate_percent: 4,
  p95_duration_ms: 250,
  status: "alert",
  reasons: ["error_rate_threshold_exceeded"],
};

function mockRpc(metrics: unknown, slo: unknown) {
  supabaseMock.rpc
    .mockResolvedValueOnce({ data: metrics, error: null })
    .mockResolvedValueOnce({ data: slo, error: null });
}

describe("CommunityRpcOperations honesto (onda 309A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("payload nulo nao vira 'nenhuma requisicao auditada'", async () => {
    mockRpc(null, []);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "metrics",
    );
    mockRpc([], null);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "slo_statuses",
    );
  });

  it("contadores inconsistentes, fracionarios ou negativos sao recusados", async () => {
    mockRpc([{ ...metricRow, successful_requests: 20 }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "total_requests",
    );
    mockRpc([{ ...metricRow, total_requests: 25.5 }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "total_requests",
    );
    mockRpc([metricRow], [{ ...sloRow, total_requests: -1 }]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "total_requests",
    );
  });

  it("taxa de erro fora de 0-100 ou divergente dos contadores e recusada", async () => {
    mockRpc([{ ...metricRow, error_rate_percent: 140 }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "error_rate_percent",
    );
    mockRpc([{ ...metricRow, error_rate_percent: 50 }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "error_rate_percent",
    );
  });

  it("percentis invertidos, duracao negativa e bucket invalido sao recusados", async () => {
    mockRpc([{ ...metricRow, p95_duration_ms: 90 }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "duration_percentiles",
    );
    mockRpc([{ ...metricRow, average_duration_ms: -5 }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "average_duration_ms",
    );
    mockRpc([{ ...metricRow, bucket_started_at: "nao-e-data" }], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "bucket_started_at",
    );
  });

  it("linhas duplicadas de metrica e de SLO sao recusadas", async () => {
    mockRpc([metricRow, metricRow], [sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "metrics",
    );
    mockRpc([metricRow], [sloRow, sloRow]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "slo_statuses",
    );
  });

  it("motivo de alerta nao some em silencio nem alerta fica sem motivo", async () => {
    mockRpc([metricRow], [{ ...sloRow, reasons: "error_rate_threshold_exceeded" }]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "reasons",
    );
    mockRpc([metricRow], [{ ...sloRow, reasons: [42] }]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "reasons",
    );
    mockRpc([metricRow], [{ ...sloRow, reasons: [] }]);
    await expect(communityRpcOperationsService.getSnapshot(15)).rejects.toThrow(
      "reasons",
    );
  });

  it("janela fora do contrato nao chega ao RPC", async () => {
    await expect(
      communityRpcOperationsService.getSnapshot(30 as never),
    ).rejects.toThrow("window_minutes");
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it("snapshot valido com taxa arredondada continua aceito", async () => {
    mockRpc(
      [
        {
          ...metricRow,
          total_requests: 3,
          successful_requests: 2,
          failed_requests: 1,
          error_rate_percent: 33,
        },
      ],
      [sloRow],
    );
    const snapshot = await communityRpcOperationsService.getSnapshot(60);
    expect(snapshot.metrics[0].errorRatePercent).toBe(33);
    expect(snapshot.sloStatuses[0].status).toBe("alert");
  });

  it("painel rotula o corte de 30 minutos em vez de truncar em silencio", () => {
    const metrics = Array.from({ length: 31 }, (_, index) => ({
      action: "createAlert",
      bucketStartedAt: new Date(Date.UTC(2026, 6, 14, 12, index)).toISOString(),
      totalRequests: 1,
      successfulRequests: 1,
      failedRequests: 0,
      errorRatePercent: 0,
      averageDurationMs: 10,
      p50DurationMs: 10,
      p95DurationMs: 10,
      p99DurationMs: 10,
      maximumDurationMs: 10,
    }));
    queryMock.current = {
      data: { windowMinutes: 60, metrics, sloStatuses: [] },
      isError: false,
      isLoading: false,
      isFetching: false,
      refetch: vi.fn(),
    };
    render(<CommunityRpcOperationsPanel />);
    expect(
      screen.getByText(/30 minutos mais recentes de 31/),
    ).toBeInTheDocument();
    // Com metricas presentes, nao afirma que nao ha requisicoes.
    expect(
      screen.queryByText(/Ainda nao ha requisicoes auditadas/),
    ).not.toBeInTheDocument();
  });
});
