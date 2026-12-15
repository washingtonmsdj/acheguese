/**
 * Sistema de Analytics e Métricas
 *
 * Rastreia eventos e comportamento do usuário
 *
 * @module lib/monitoring/analytics
 * @version 1.0.0
 */

import { logger } from "@/shared/utils/logger";
import { secureRandomString } from "@/shared/utils/secureRandom";

interface AnalyticsEvent {
  name: string;
  category: "page_view" | "user_action" | "error" | "performance" | "business";
  properties?: Record<string, unknown>;
  timestamp: number;
  userId?: string;
  sessionId: string;
}

interface UserSession {
  id: string;
  startTime: number;
  lastActivity: number;
  pageViews: number;
  events: number;
  userRole?: string;
}

class AnalyticsService {
  private events: AnalyticsEvent[] = [];
  // Contadores cumulativos da sessao (admin onda 7): os totais NAO
  // podem ser derivados de `events`, que e uma amostra retida com
  // teto (maxEvents, eviccao FIFO). Derivar deles fazia totalEvents
  // congelar no teto e eventsByCategory somar menos que o total real.
  private eventsByCategoryTotal: Record<string, number> = {};
  private session: UserSession;
  private enabled = true;
  private maxEvents = 500;

  constructor() {
    this.session = this.createSession();
    this.setupActivityTracking();
  }

  /**
   * Cria nova sessão
   */
  private createSession(): UserSession {
    return {
      id: this.generateSessionId(),
      startTime: Date.now(),
      lastActivity: Date.now(),
      pageViews: 0,
      events: 0,
    };
  }

  /**
   * Gera ID de sessão único
   */
  private generateSessionId(): string {
    return `session_${Date.now()}_${secureRandomString(12)}`;
  }

  /**
   * Configura rastreamento de atividade
   */
  private setupActivityTracking(): void {
    if (typeof window === "undefined") return;

    // Atualiza última atividade
    const updateActivity = () => {
      this.session.lastActivity = Date.now();
    };

    window.addEventListener("click", updateActivity);
    window.addEventListener("scroll", updateActivity);
    window.addEventListener("keypress", updateActivity);

    // Rastreia saída da página
    window.addEventListener("beforeunload", () => {
      this.trackEvent("session_end", "user_action", {
        duration: Date.now() - this.session.startTime,
        pageViews: this.session.pageViews,
        events: this.session.events,
      });
    });
  }

  /**
   * Rastreia evento
   */
  trackEvent(
    name: string,
    category: AnalyticsEvent["category"],
    properties?: Record<string, unknown>,
  ): void {
    if (!this.enabled) return;

    const event: AnalyticsEvent = {
      name,
      category,
      properties,
      timestamp: Date.now(),
      sessionId: this.session.id,
    };

    this.events.push(event);
    this.session.events++;
    this.eventsByCategoryTotal[category] =
      (this.eventsByCategoryTotal[category] || 0) + 1;

    // Limita eventos armazenados (amostra retida; os totais acima
    // sao cumulativos e nao dependem dela)
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }

    // Log em desenvolvimento
    if (import.meta.env.DEV) {
      logger.info(`[Analytics] ${name}`, properties);
    }
  }

  /**
   * Rastreia visualização de página
   */
  trackPageView(pageName: string, properties?: Record<string, unknown>): void {
    this.session.pageViews++;
    this.trackEvent(`page_view:${pageName}`, "page_view", properties);
  }

  /**
   * Rastreia ação do usuário
   */
  trackUserAction(action: string, properties?: Record<string, unknown>): void {
    this.trackEvent(`user_action:${action}`, "user_action", properties);
  }

  /**
   * Rastreia erro
   */
  trackError(error: Error | unknown, context?: Record<string, unknown>): void {
    // Handler global pode receber event.error nulo (erro de recurso):
    // telemetria nunca lança de dentro do próprio handler de erro.
    const errorObj = error instanceof Error ? error : new Error(String(error ?? "unknown"));
    this.trackEvent("error", "error", {
      ...context,
      message: errorObj.message,
      stack: errorObj.stack,
    });
  }

  /**
   * Rastreia métrica de performance
   */
  trackPerformance(
    metric: string,
    value: number,
    properties?: Record<string, unknown>,
  ): void {
    this.trackEvent(`performance:${metric}`, "performance", {
      ...properties,
      value,
    });
  }

  /**
   * Rastreia evento de negócio
   */
  trackBusinessEvent(event: string, properties?: Record<string, unknown>): void {
    this.trackEvent(`business:${event}`, "business", properties);
  }

  /**
   * Define usuário atual
   */
  setUser(userId: string, role?: string): void {
    this.session.userRole = role;
    this.events.forEach((event) => {
      event.userId = userId;
    });
  }

  /**
   * Obtém estatísticas da sessão
   */
  getSessionStats() {
    const duration = Date.now() - this.session.startTime;

    return {
      session: this.session,
      duration,
      // Copia dos contadores cumulativos: soma sempre totalEvents,
      // mesmo depois que a amostra retida comecou a descartar eventos.
      eventsByCategory: { ...this.eventsByCategoryTotal },
      totalEvents: this.session.events,
    };
  }

  /**
   * Exporta eventos para análise
   */
  exportEvents(): string {
    return JSON.stringify(
      {
        session: this.session,
        events: this.events,
        stats: this.getSessionStats(),
      },
      null,
      2,
    );
  }

  /**
   * Limpa eventos
   */
  clear(): void {
    this.events = [];
    this.eventsByCategoryTotal = {};
    this.session = this.createSession();
  }

  /**
   * Habilita/desabilita analytics
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }
}

// Instância singleton
export const analytics = new AnalyticsService();

// Hook React para usar analytics
export function useAnalytics() {
  return {
    trackEvent: analytics.trackEvent.bind(analytics),
    trackPageView: analytics.trackPageView.bind(analytics),
    trackUserAction: analytics.trackUserAction.bind(analytics),
    trackError: analytics.trackError.bind(analytics),
    trackPerformance: analytics.trackPerformance.bind(analytics),
    trackBusinessEvent: analytics.trackBusinessEvent.bind(analytics),
    setUser: analytics.setUser.bind(analytics),
    getSessionStats: analytics.getSessionStats.bind(analytics),
    exportEvents: analytics.exportEvents.bind(analytics),
  };
}

// Rastreia erros globais automaticamente
if (typeof window !== "undefined") {
  window.addEventListener("error", (event) => {
    analytics.trackError(event.error, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    analytics.trackError(new Error(event.reason), {
      type: "unhandled_promise_rejection",
    });
  });
}
