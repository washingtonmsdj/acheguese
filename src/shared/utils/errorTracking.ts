/**
 * Utilitário para tracking de erros
 * Integra com Sentry para monitoramento em produção
 *
 * @version 3.0.0 - Integrado com Sentry
 */

import { logger } from "@/shared/utils/logger";
import {
  captureSentryException,
  addSentryBreadcrumb,
  captureSentryMessage,
} from "@/shared/config/sentryClient";

export interface ErrorContext {
  component?: string;
  action?: string;
  userId?: string;
  profileId?: string;
  severity?: "low" | "medium" | "high" | "critical";
  metadata?: Record<string, unknown>;
}

export interface EventProperties {
  [key: string]: string | number | boolean | null | undefined;
}

export interface PerformanceMetadata {
  [key: string]: string | number | boolean | null | undefined;
}

/**
 * Rastreia erro para serviço de monitoramento
 */
export function trackError(
  error: Error | unknown,
  context?: ErrorContext,
): void {
  const errorObj = error instanceof Error ? error : new Error(String(error));

  // Metadata primeiro: component/action/ids/severity canônicos não podem
  // ser sobrescritos por ela.
  const sentryContext = {
    ...context?.metadata,
    component: context?.component,
    action: context?.action,
    userId: context?.userId,
    profileId: context?.profileId,
    severity: context?.severity || "medium",
  };

  // Uma captura só: logger.error em produção já captura no Sentry, então
  // ele entra com skipMonitoring e quem captura é a chamada explícita
  // abaixo (antes eram dois eventos Sentry por erro rastreado).
  logger.error("Error tracked", errorObj, sentryContext, { skipMonitoring: true });
  captureSentryException(errorObj, sentryContext);
}

/**
 * Rastreia evento customizado
 */
export function trackEvent(
  eventName: string,
  properties?: EventProperties,
): void {
  logger.info(`Event: ${eventName}`, {
    ...properties,
    action: "track_event",
  });

  // Adicionar breadcrumb no Sentry
  addSentryBreadcrumb(
    eventName,
    'event',
    'info',
    properties as Record<string, unknown>
  );
}

/**
 * Rastreia performance
 */
export function trackPerformance(
  metricName: string,
  value: number,
  metadata?: PerformanceMetadata,
): void {
  logger.info(`Performance: ${metricName}`, {
    ...metadata,
    action: "track_performance",
    metric: metricName,
    value,
  });

  // Adicionar breadcrumb de performance no Sentry
  addSentryBreadcrumb(
    `Performance: ${metricName} = ${value}ms`,
    'performance',
    'info',
    {
      ...metadata,
      metric: metricName,
      value,
    } as Record<string, unknown>
  );
}
