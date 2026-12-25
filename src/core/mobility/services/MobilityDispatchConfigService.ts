/**
 * MOBILITY DISPATCH CONFIG SERVICE
 *
 * SSOT para configurações de dispatch
 * Centraliza todas as regras de negócio e configurações
 */
import {
  RIDE_SCHEDULE_MAX_DAYS,
  RIDE_SCHEDULE_MIN_HOURS,
} from "@/core/mobility/utils/departureTime";
import { logger } from '@/shared/utils/logger';
import type {
  DispatchStrategy,
  DispatchContext,
  DispatchConfig,
  DispatchGlobalConfig,
} from '../types/dispatch.types';
import { RIDE_MODE, SOURCE_TYPE } from '../constants';

type RideMode = typeof RIDE_MODE[keyof typeof RIDE_MODE];
type SourceType = typeof SOURCE_TYPE[keyof typeof SOURCE_TYPE];

/**
 * Juízes únicos do vocabulário de dispatch (onda49): a fonte é
 * RIDE_MODE/SOURCE_TYPE — validateContext e createContext julgam
 * pelos mesmos guards, sem lista paralela. O vocabulário de
 * validators.ts (que admite 'shared') não é o do dispatch.
 */
function isRideMode(value: unknown): value is RideMode {
  return (Object.values(RIDE_MODE) as string[]).includes(value as string);
}

function isSourceType(value: unknown): value is SourceType {
  return (Object.values(SOURCE_TYPE) as string[]).includes(value as string);
}

/**
 * Juiz único do agendamento (onda51): scheduled_for só existe como
 * string de data parseável. Sem ele, data inválida virava NaN e as
 * comparações de janela do validateContext aprovavam por omissão.
 * A janela (mín./máx. de antecedência) segue política do
 * validateContext — aqui só se prova que a data existe.
 */
function isValidScheduledFor(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    !Number.isNaN(Date.parse(value))
  );
}

// ============================================
// CONFIGURAÇÃO GLOBAL (SSOT)
// ============================================

const DISPATCH_GLOBAL_CONFIG: DispatchGlobalConfig = {
  // Exclusive Offer (Corrida imediata de passageiro)
  exclusiveOffer: {
    enabled: true,
    offerTimeoutSeconds: 30,        // 30s por motorista
    maxRetryAttempts: 5,             // Máximo 5 motoristas
    searchRadiusKm: 10,              // Raio de 10km
    requiresVerification: true,      // Motorista verificado obrigatório
    requiresSubscription: true,      // Autoridade operacional exige assinatura ativa (modelo freemium)
  },

  // Open Board (Entrega/motoboy)
  openBoard: {
    enabled: true,
    maxOffersPerDriver: 10,          // Máximo 10 ofertas por motorista
    offerExpirationMinutes: 30,      // Ofertas expiram em 30min
    searchRadiusKm: 15,              // Raio maior para entregas
    requiresVerification: true,      // Motorista verificado obrigatório
    requiresSubscription: true,      // Autoridade operacional exige assinatura ativa
  },

  // Reservation Board (Corridas agendadas)
  reservationBoard: {
    enabled: true,
    minAdvanceHours: RIDE_SCHEDULE_MIN_HOURS,              // Mínimo 2h de antecedência
    maxAdvanceDays: RIDE_SCHEDULE_MAX_DAYS,               // Máximo 7 dias de antecedência
    requiresVerification: true,      // Motorista verificado obrigatório
    requiresSubscription: true,      // Autoridade operacional exige assinatura ativa
  },

  // Scoring (para ordenação de motoristas)
  scoring: {
    distanceWeight: 0.40,            // 40% - proximidade
    ratingWeight: 0.25,              // 25% - avaliação
    acceptanceRateWeight: 0.15,      // 15% - taxa de aceitação
    totalRidesWeight: 0.10,          // 10% - experiência
    responseTimeWeight: 0.10,        // 10% - tempo de resposta
  },
};

// ============================================
// MOBILITY DISPATCH CONFIG SERVICE
// ============================================


function isValidDateString(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== '' && !Number.isNaN(new Date(v).getTime());
}

export class MobilityDispatchConfigService {
  /**
   * Determina estratégia de dispatch baseada no contexto
   */
  static determineStrategy(context: DispatchContext): DispatchStrategy {
    // Fail-closed: contexto sujo/incoerente nunca vira corrida de passageiro.
    if (!isRideMode(context.rideMode) || !isSourceType(context.sourceType)
      || typeof context.isScheduled !== 'boolean'
      || typeof context.isImmediate !== 'boolean'
      || context.isScheduled === context.isImmediate) {
      logger.error('DispatchConfig: Invalid context', { context });
      throw new Error('Invalid dispatch context');
    }
    // 1. Corridas agendadas → Reservation Board
    if (context.isScheduled) {
      if (!isValidScheduledFor(context.scheduledFor)) {
        throw new Error(
          `Invalid dispatch context: scheduled_for=${String(context.scheduledFor)}`,
        );
      }
      logger.info('DispatchConfig: Strategy = reservation_board', { context });
      return 'reservation_board';
    }

    if (!isRideMode(context.rideMode)) {
      throw new Error(
        `Invalid dispatch context: ride_mode=${String(context.rideMode)}`,
      );
    }

    // 2. Entrega/motoboy imediata → Open Board
    if (context.rideMode === RIDE_MODE.MOTOBOY) {
      logger.info('DispatchConfig: Strategy = open_board (motoboy)', { context });
      return 'open_board';
    }

    // 3. Corrida de passageiro imediata → Exclusive Offer
    if (context.rideMode === RIDE_MODE.RIDE && context.isImmediate) {
      logger.info('DispatchConfig: Strategy = exclusive_offer (passenger)', { context });
      return 'exclusive_offer';
    }

    // Sem fallback: modo conhecido + imediato ja coberto acima.
    logger.error('DispatchConfig: Unclassifiable context', { context });
    throw new Error('Invalid dispatch context');
  }

  /**
   * Retorna configuração para estratégia específica
   */
  static getConfig(strategy: DispatchStrategy): DispatchConfig {
    switch (strategy) {
      case 'exclusive_offer':
        return {
          strategy: 'exclusive_offer',
          offerTimeoutSeconds: DISPATCH_GLOBAL_CONFIG.exclusiveOffer.offerTimeoutSeconds,
          maxRetryAttempts: DISPATCH_GLOBAL_CONFIG.exclusiveOffer.maxRetryAttempts,
          searchRadiusKm: DISPATCH_GLOBAL_CONFIG.exclusiveOffer.searchRadiusKm,
          requiresVerification: DISPATCH_GLOBAL_CONFIG.exclusiveOffer.requiresVerification,
          requiresSubscription: DISPATCH_GLOBAL_CONFIG.exclusiveOffer.requiresSubscription,
          allowsConcurrentOffers: false, // Apenas 1 motorista por vez
          showFullDetails: false,        // Protege origem/destino até aceite
        };

      case 'open_board':
        return {
          strategy: 'open_board',
          offerTimeoutSeconds: DISPATCH_GLOBAL_CONFIG.openBoard.offerExpirationMinutes * 60,
          maxRetryAttempts: 999,         // Sem limite (lista aberta)
          searchRadiusKm: DISPATCH_GLOBAL_CONFIG.openBoard.searchRadiusKm,
          requiresVerification: DISPATCH_GLOBAL_CONFIG.openBoard.requiresVerification,
          requiresSubscription: DISPATCH_GLOBAL_CONFIG.openBoard.requiresSubscription,
          allowsConcurrentOffers: true,  // Múltiplos motoristas veem
          showFullDetails: true,         // Mostra tudo antes do aceite
        };

      case 'reservation_board':
        return {
          strategy: 'reservation_board',
          offerTimeoutSeconds: 24 * 60 * 60, // 24h (agendamento)
          maxRetryAttempts: 999,         // Sem limite (reserva)
          searchRadiusKm: 50,            // Raio maior para agendadas
          requiresVerification: DISPATCH_GLOBAL_CONFIG.reservationBoard.requiresVerification,
          requiresSubscription: DISPATCH_GLOBAL_CONFIG.reservationBoard.requiresSubscription,
          allowsConcurrentOffers: true,  // Múltiplos motoristas podem ver
          showFullDetails: true,         // Mostra tudo (agendamento permite)
        };

      default:
        logger.error('DispatchConfig: Unknown strategy', { strategy });
        throw new Error(`Unknown dispatch strategy: ${strategy}`);
    }
  }

  /**
   * Retorna configuração completa baseada no contexto
   */
  static getConfigForContext(context: DispatchContext): DispatchConfig {
    const strategy = this.determineStrategy(context);
    return this.getConfig(strategy);
  }

  /**
   * Valida se estratégia está habilitada
   */
  static isStrategyEnabled(strategy: DispatchStrategy): boolean {
    switch (strategy) {
      case 'exclusive_offer':
        return DISPATCH_GLOBAL_CONFIG.exclusiveOffer.enabled;
      case 'open_board':
        return DISPATCH_GLOBAL_CONFIG.openBoard.enabled;
      case 'reservation_board':
        return DISPATCH_GLOBAL_CONFIG.reservationBoard.enabled;
      default:
        logger.error('DispatchConfig: Unknown strategy', { strategy });
        throw new Error(`Unknown dispatch strategy: ${strategy}`);
    }
  }

  /**
   * Retorna configuração global completa
   */
  static getGlobalConfig(): DispatchGlobalConfig {
    // Copia profunda: mutar o retorno nao pode reescrever a SSOT.
    return {
      exclusiveOffer: { ...DISPATCH_GLOBAL_CONFIG.exclusiveOffer },
      openBoard: { ...DISPATCH_GLOBAL_CONFIG.openBoard },
      reservationBoard: { ...DISPATCH_GLOBAL_CONFIG.reservationBoard },
      scoring: { ...DISPATCH_GLOBAL_CONFIG.scoring },
    };
  }

  /**
   * Retorna pesos de scoring
   */
  static getScoringWeights() {
    return { ...DISPATCH_GLOBAL_CONFIG.scoring };
  }

  /**
   * Valida contexto de dispatch
   */
  static validateContext(context: DispatchContext): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Validar ride_mode
    if (!isRideMode(context.rideMode)) {
      errors.push(`Invalid ride_mode: ${context.rideMode}`);
    }

    // Validar source_type
    if (!isSourceType(context.sourceType)) {
      errors.push(`Invalid source_type: ${context.sourceType}`);
    }

    if (typeof context.isScheduled !== 'boolean'
      || typeof context.isImmediate !== 'boolean') {
      errors.push('is_scheduled/is_immediate must be boolean');
    }
    // Validar agendamento (data invalida: comparacoes com NaN sao falsas,
    // entao sem este gate ela passava como valida)
    if (context.isScheduled === true) {
      if (!isValidDateString(context.scheduledFor)) {
        errors.push('scheduled_for must be a valid date for scheduled rides');
      } else {
        const scheduledDate = new Date(context.scheduledFor);
        const now = new Date();
        const minDate = new Date(now.getTime() + DISPATCH_GLOBAL_CONFIG.reservationBoard.minAdvanceHours * 60 * 60 * 1000);
        const maxDate = new Date(now.getTime() + DISPATCH_GLOBAL_CONFIG.reservationBoard.maxAdvanceDays * 24 * 60 * 60 * 1000);

        if (scheduledDate < minDate) {
          errors.push(`Scheduled time must be at least ${DISPATCH_GLOBAL_CONFIG.reservationBoard.minAdvanceHours}h in advance`);
        }

        if (scheduledDate > maxDate) {
          errors.push(`Scheduled time cannot be more than ${DISPATCH_GLOBAL_CONFIG.reservationBoard.maxAdvanceDays} days in advance`);
        }
      }
    }

    // Validar imediato vs agendado
    if (context.isImmediate === true && context.isScheduled === true) {
      errors.push('Ride cannot be both immediate and scheduled');
    }

    if (context.isImmediate === false && context.isScheduled === false) {
      errors.push('Ride must be either immediate or scheduled');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Cria contexto de dispatch a partir de dados da corrida
   */
  static createContext(rideData: {
    ride_mode?: string | null;
    source_type?: string | null;
    is_scheduled?: boolean | null;
    scheduled_for?: string | null;
  }): DispatchContext {
    // Sem default: modo/origem ausentes ou sujos nao sao corrida de
    // passageiro — quem chama (aceite do motorista) falha fechado.
    if (!isRideMode(rideData.ride_mode)) {
      throw new Error(`Invalid ride_mode: ${String(rideData.ride_mode)}`);
    }
    if (!isSourceType(rideData.source_type)) {
      throw new Error(`Invalid source_type: ${String(rideData.source_type)}`);
    }
    if (typeof rideData.is_scheduled !== 'boolean') {
      throw new Error(`Invalid is_scheduled: ${String(rideData.is_scheduled)}`);
    }
    const isScheduled = rideData.is_scheduled;
    let scheduledFor: string | undefined;
    if (rideData.scheduled_for != null) {
      if (!isValidDateString(rideData.scheduled_for)) {
        throw new Error(`Invalid scheduled_for: ${String(rideData.scheduled_for)}`);
      }
      scheduledFor = rideData.scheduled_for;
    }
    if (isScheduled && scheduledFor === undefined) {
      throw new Error('Invalid scheduled_for: required for scheduled rides');
    }
    return {
      rideMode: rideData.ride_mode,
      sourceType: rideData.source_type,
      isScheduled,
      isImmediate: !isScheduled,
      scheduledFor:
        isScheduled && isValidScheduledFor(rideData.scheduled_for)
          ? rideData.scheduled_for
          : undefined,
    };
  }

  /**
   * Retorna limite de ofertas para motorista
   */
  static getMaxOffersPerDriver(strategy: DispatchStrategy): number {
    switch (strategy) {
      case 'exclusive_offer':
        return 1; // Apenas 1 oferta por vez
      case 'open_board':
        return DISPATCH_GLOBAL_CONFIG.openBoard.maxOffersPerDriver;
      case 'reservation_board':
        return 999; // Sem limite para agendadas
      default:
        logger.error('DispatchConfig: Unknown strategy', { strategy });
        throw new Error(`Unknown dispatch strategy: ${strategy}`);
    }
  }

  /**
   * Retorna se deve mostrar detalhes completos antes do aceite
   */
  static shouldShowFullDetails(strategy: DispatchStrategy): boolean {
    const config = this.getConfig(strategy);
    return config.showFullDetails;
  }

  /**
   * Retorna se permite ofertas concorrentes
   */
  static allowsConcurrentOffers(strategy: DispatchStrategy): boolean {
    const config = this.getConfig(strategy);
    return config.allowsConcurrentOffers;
  }
}
