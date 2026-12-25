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

export class MobilityDispatchConfigService {
  /**
   * Determina estratégia de dispatch baseada no contexto
   */
  static determineStrategy(context: DispatchContext): DispatchStrategy {
    // Fail-closed (onda51): contexto fora do contrato não ganha
    // estratégia inventada. O fallback antigo devolvia
    // exclusive_offer (passageiro) p/ modo desconhecido ou contexto
    // contraditório montado à mão; agora lança e o aceite para no
    // catch do caller, antes de acceptOffer. Só os campos que
    // decidem a estratégia são julgados aqui.
    if (
      typeof context.isScheduled !== 'boolean' ||
      typeof context.isImmediate !== 'boolean' ||
      context.isScheduled === context.isImmediate
    ) {
      throw new Error(
        `Invalid dispatch context: isScheduled=${String(context.isScheduled)} isImmediate=${String(context.isImmediate)}`,
      );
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
    // (isImmediate já provado true e rideMode já provado do SSOT)
    logger.info('DispatchConfig: Strategy = exclusive_offer (passenger)', { context });
    return 'exclusive_offer';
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
        return false;
    }
  }
  
  /**
   * Retorna configuração global completa
   */
  static getGlobalConfig(): DispatchGlobalConfig {
    return { ...DISPATCH_GLOBAL_CONFIG };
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
    
    // Validar tipos do agendamento (onda51): truthy não-booleano
    // (ex.: "false") não é agendamento provado.
    if (typeof context.isScheduled !== 'boolean') {
      errors.push(`Invalid is_scheduled: ${String(context.isScheduled)}`);
    }
    if (typeof context.isImmediate !== 'boolean') {
      errors.push(`Invalid is_immediate: ${String(context.isImmediate)}`);
    }

    // Validar agendamento
    if (context.isScheduled === true) {
      if (!context.scheduledFor) {
        errors.push('scheduled_for is required for scheduled rides');
      } else if (!isValidScheduledFor(context.scheduledFor)) {
        // Sem este ramo, data inválida virava NaN e as comparações
        // de janela abaixo aprovavam por omissão (onda51).
        errors.push(`Invalid scheduled_for: ${context.scheduledFor}`);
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
    if (context.isImmediate && context.isScheduled) {
      errors.push('Ride cannot be both immediate and scheduled');
    }
    
    if (!context.isImmediate && !context.isScheduled) {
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
    // Fail-closed no nascimento (onda49): valor presente fora do
    // vocabulário SSOT não nasce tipado via cast — quem consome sem
    // validateContext (acceptRide) recebia modo inventado e caía no
    // fallback exclusive_offer. Ausente/vazio mantém o default
    // legado (ride/passenger); desconhecido lança e o aceite para
    // antes de acceptOffer, no catch do caller.
    if (rideData.ride_mode && !isRideMode(rideData.ride_mode)) {
      throw new Error(`Invalid ride_mode: ${rideData.ride_mode}`);
    }
    if (rideData.source_type && !isSourceType(rideData.source_type)) {
      throw new Error(`Invalid source_type: ${rideData.source_type}`);
    }

    const rideMode: RideMode = isRideMode(rideData.ride_mode)
      ? rideData.ride_mode
      : RIDE_MODE.RIDE;
    const sourceType: SourceType = isSourceType(rideData.source_type)
      ? rideData.source_type
      : SOURCE_TYPE.PASSENGER;

    // Juiz do agendamento no nascimento (onda51), mesmo padrão:
    // is_scheduled presente não-booleano ("false" é truthy!) não
    // nasce agendado; scheduled_for presente inválido não nasce
    // data; agendado sem data não nasce reservation_board.
    // is_scheduled é a autoridade: imediato não carrega
    // scheduledFor residual. Ausente/null mantém imediato legado.
    // A janela de antecedência não é julgada aqui (política do
    // validateContext; a query já deriva is_scheduled dela).
    if (
      rideData.is_scheduled != null &&
      typeof rideData.is_scheduled !== 'boolean'
    ) {
      throw new Error(
        `Invalid is_scheduled: ${String(rideData.is_scheduled)}`,
      );
    }
    if (
      rideData.scheduled_for != null &&
      rideData.scheduled_for !== '' &&
      !isValidScheduledFor(rideData.scheduled_for)
    ) {
      throw new Error(
        `Invalid scheduled_for: ${String(rideData.scheduled_for)}`,
      );
    }
    const isScheduled = rideData.is_scheduled ?? false;
    if (isScheduled && !isValidScheduledFor(rideData.scheduled_for)) {
      throw new Error('scheduled_for is required for scheduled rides');
    }

    return {
      rideMode,
      sourceType,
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
        return 1;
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
