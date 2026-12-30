import { supabase } from "@/integrations/supabase";

export const COMMUNITY_RPC_OBSERVABILITY_WINDOWS = [5, 15, 60] as const;

export type CommunityRpcObservabilityWindow =
  (typeof COMMUNITY_RPC_OBSERVABILITY_WINDOWS)[number];

export type CommunityRpcSloState = "healthy" | "alert" | "insufficient_data";

export interface CommunityRpcMinuteMetric {
  action: string;
  bucketStartedAt: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  errorRatePercent: number;
  averageDurationMs: number;
  p50DurationMs: number;
  p95DurationMs: number;
  p99DurationMs: number;
  maximumDurationMs: number;
}

export interface CommunityRpcSloStatus {
  action: string;
  totalRequests: number;
  errorRatePercent: number;
  p95DurationMs: number;
  status: CommunityRpcSloState;
  reasons: string[];
}

export interface CommunityRpcOperationsSnapshot {
  windowMinutes: CommunityRpcObservabilityWindow;
  metrics: CommunityRpcMinuteMetric[];
  sloStatuses: CommunityRpcSloStatus[];
}

function invalid(field: string): Error {
  return new Error(`Contrato operacional invalido: ${field}.`);
}

function finiteNumber(value: number | null, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw invalid(field);
  }
  return value;
}

/** Contagem de requisicoes: inteiro nao-negativo, nunca fracao/negativo. */
function requestCount(value: number | null, field: string): number {
  const count = finiteNumber(value, field);
  if (!Number.isInteger(count) || count < 0) throw invalid(field);
  return count;
}

/** Duracao em ms: finita e nao-negativa. */
function durationMs(value: number | null, field: string): number {
  const duration = finiteNumber(value, field);
  if (duration < 0) throw invalid(field);
  return duration;
}

/** Taxa de erro: percentual real, entre 0 e 100. */
function errorRatePercent(value: number | null, field: string): number {
  const rate = finiteNumber(value, field);
  if (rate < 0 || rate > 100) throw invalid(field);
  return rate;
}

function requiredText(value: string | null, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw invalid(field);
  }
  return value;
}

/** Payload nulo/nao-lista nao e "nenhuma requisicao": e contrato quebrado. */
function requiredRows<T>(data: T[] | null, field: string): T[] {
  if (!Array.isArray(data)) throw invalid(field);
  return data;
}

function asSloState(value: string): CommunityRpcSloState {
  if (value === "healthy" || value === "alert" || value === "insufficient_data") {
    return value;
  }
  throw new Error("Contrato operacional invalido: status de SLO.");
}

function parseMetricRow(row: {
  action: string | null;
  bucket_started_at: string | null;
  total_requests: number | null;
  successful_requests: number | null;
  failed_requests: number | null;
  error_rate_percent: number | null;
  average_duration_ms: number | null;
  p50_duration_ms: number | null;
  p95_duration_ms: number | null;
  p99_duration_ms: number | null;
  maximum_duration_ms: number | null;
}): CommunityRpcMinuteMetric {
  if (!row || typeof row !== "object") throw invalid("metrics");
  const bucketStartedAt = requiredText(row.bucket_started_at, "bucket_started_at");
  if (Number.isNaN(new Date(bucketStartedAt).getTime())) {
    throw invalid("bucket_started_at");
  }
  const totalRequests = requestCount(row.total_requests, "total_requests");
  const successfulRequests = requestCount(
    row.successful_requests,
    "successful_requests",
  );
  const failedRequests = requestCount(row.failed_requests, "failed_requests");
  if (successfulRequests + failedRequests !== totalRequests) {
    throw invalid("total_requests");
  }
  const rate = errorRatePercent(row.error_rate_percent, "error_rate_percent");
  // A taxa tem de ser a dos proprios contadores (tolerancia de arredondamento
  // para inteiro); sem requisicoes nao existe taxa alem de 0.
  const expectedRate =
    totalRequests === 0 ? 0 : (failedRequests / totalRequests) * 100;
  if (Math.abs(rate - expectedRate) > 0.51) throw invalid("error_rate_percent");

  const metric: CommunityRpcMinuteMetric = {
    action: requiredText(row.action, "action"),
    bucketStartedAt,
    totalRequests,
    successfulRequests,
    failedRequests,
    errorRatePercent: rate,
    averageDurationMs: durationMs(row.average_duration_ms, "average_duration_ms"),
    p50DurationMs: durationMs(row.p50_duration_ms, "p50_duration_ms"),
    p95DurationMs: durationMs(row.p95_duration_ms, "p95_duration_ms"),
    p99DurationMs: durationMs(row.p99_duration_ms, "p99_duration_ms"),
    maximumDurationMs: durationMs(row.maximum_duration_ms, "maximum_duration_ms"),
  };
  // Percentis e media nao podem passar do maximo nem se inverter.
  if (
    metric.p50DurationMs > metric.p95DurationMs ||
    metric.p95DurationMs > metric.p99DurationMs ||
    metric.p99DurationMs > metric.maximumDurationMs ||
    metric.averageDurationMs > metric.maximumDurationMs
  ) {
    throw invalid("duration_percentiles");
  }
  return metric;
}

function parseSloRow(row: {
  action: string | null;
  total_requests: number | null;
  error_rate_percent: number | null;
  p95_duration_ms: number | null;
  status: string;
  reasons: unknown;
}): CommunityRpcSloStatus {
  if (!row || typeof row !== "object") throw invalid("slo_statuses");
  const status = asSloState(row.status);
  // Motivo nao-lista ou item nao-texto nao vira "sem motivo" em silencio:
  // um alerta sem explicacao nao pode ser apresentado como completo.
  if (
    !Array.isArray(row.reasons) ||
    row.reasons.some((reason) => typeof reason !== "string" || !reason.trim())
  ) {
    throw invalid("reasons");
  }
  if (status === "alert" && row.reasons.length === 0) throw invalid("reasons");
  return {
    action: requiredText(row.action, "action"),
    totalRequests: requestCount(row.total_requests, "total_requests"),
    errorRatePercent: errorRatePercent(row.error_rate_percent, "error_rate_percent"),
    p95DurationMs: durationMs(row.p95_duration_ms, "p95_duration_ms"),
    status,
    reasons: row.reasons as string[],
  };
}

class CommunityRpcOperationsServiceClass {
  async getSnapshot(
    windowMinutes: CommunityRpcObservabilityWindow,
  ): Promise<CommunityRpcOperationsSnapshot> {
    if (!COMMUNITY_RPC_OBSERVABILITY_WINDOWS.includes(windowMinutes)) {
      throw invalid("window_minutes");
    }
    const [metricsResult, sloResult] = await Promise.all([
      supabase.rpc("get_community_rpc_operational_metrics", {
        p_since_minutes: windowMinutes,
      }),
      supabase.rpc("get_community_rpc_slo_status", {
        p_window_minutes: windowMinutes,
      }),
    ]);

    if (metricsResult.error) throw metricsResult.error;
    if (sloResult.error) throw sloResult.error;

    const metrics = requiredRows(metricsResult.data, "metrics").map(parseMetricRow);
    const metricKeys = new Set<string>();
    for (const metric of metrics) {
      const key = `${metric.bucketStartedAt}|${metric.action}`;
      if (metricKeys.has(key)) throw invalid("metrics");
      metricKeys.add(key);
    }

    const sloStatuses = requiredRows(sloResult.data, "slo_statuses").map(parseSloRow);
    const sloActions = new Set<string>();
    for (const slo of sloStatuses) {
      if (sloActions.has(slo.action)) throw invalid("slo_statuses");
      sloActions.add(slo.action);
    }

    return {
      windowMinutes,
      metrics,
      sloStatuses,
    };
  }
}

export const communityRpcOperationsService = new CommunityRpcOperationsServiceClass();
