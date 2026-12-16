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
import { sanitizePathnameForSentry } from "@/shared/utils/sentryPathname";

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
 * 404 não é exceção da aplicação: é navegação para rota inexistente
 * (link quebrado, URL digitada, varredura de bot). Reportar cada acesso
 * como captureException inunda o Sentry e mascara erro real.
 *
 * Política: breadcrumb sempre (custo zero de rede; só viaja se um erro
 * real acontecer depois na mesma sessão) + mensagem amostrada para
 * manter visibilidade agregada de links quebrados. Dedupe por pathname
 * na sessão evita repetição em navegação de ida/volta e o teto impede
 * crescimento ilimitado sob varredura de muitas rotas.
 */
export const NOT_FOUND_SAMPLE_RATE = 0.01;
const NOT_FOUND_MAX_PATHS_PER_SESSION = 100;
const reportedNotFoundPaths = new Set<string>();

export function trackNotFound(rawPathname: string): void {
  // Pathname cru pode carregar token/id (reset, convite, compartilhamento):
  // só a forma sanitizada sai daqui — dedupe, logger, breadcrumb e mensagem.
  const pathname = sanitizePathnameForSentry(rawPathname);
  if (
    reportedNotFoundPaths.has(pathname) ||
    reportedNotFoundPaths.size >= NOT_FOUND_MAX_PATHS_PER_SESSION
  ) {
    return;
  }
  reportedNotFoundPaths.add(pathname);

  const sampled = Math.random() < NOT_FOUND_SAMPLE_RATE;

  logger.info("404 page not found", {
    component: "NotFound",
    action: "pageAccess",
    pathname,
    sampled,
  });

  addSentryBreadcrumb(`404: ${pathname}`, "navigation", "warning", {
    pathname,
  });

  if (sampled) {
    captureSentryMessage("404 page not found (sampled)", "warning", {
      component: "NotFound",
      action: "pageAccess",
      pathname,
      sampleRate: NOT_FOUND_SAMPLE_RATE,
    });
  }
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
