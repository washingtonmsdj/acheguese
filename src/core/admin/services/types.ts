/**
 * Admin Types - SSOT v2.0
 *
 * Tipos compartilhados para operações administrativas
 */

/**
 * Métricas em tempo real do sistema
 */
export interface RealtimeMetrics {
  driversOnline: number;
  driversTotal: number;
  driversVerified: number;
  driversPending: number;
  ridesActive: number;
  ridesPending: number;
  ridesToday: number;
  ridesCompleted: number;
  completedValueToday: number;
  completedValueWeek: number;
  completedValueMonth: number;
  avgResponseTime: number | null;
  /** Null = nenhum motorista avaliado (sem amostra), nunca nota 0 fingida. */
  avgRating: number | null;
  completionRate: number;
  lastUpdate: string;
  systemHealth: "healthy" | "warning" | "critical";
}

/**
 * Corrida ativa para dashboard admin
 */
export interface ActiveRide {
  id: string;
  status: string;
  passenger_name: string;
  driver_name: string;
  origin: string;
  destination: string;
  created_at: string;
  /** Null = sem preco provado; nunca R$ 0,00 fingido. */
  current_price: number | null;
}

/**
 * Motorista online para dashboard admin
 */
export interface OnlineDriver {
  id: string;
  /** Null = nome nao provado (sem linha no diretorio ou perfil sem nome). */
  name: string | null;
  avatar_url?: string;
  vehicle_model?: string;
  vehicle_plate?: string;
  /** Null = sem avaliacao; nunca nota 0 afirmada. */
  rating: number | null;
  /** Null = nao provado (presenca sem linha no diretorio). */
  total_rides: number | null;
  last_location_update?: string;
  is_available: boolean;
  current_ride_id?: string;
}

/**
 * Estatísticas de reputação
 */
export interface ReputationStats {
  totalPassengers: number;
  /** null = sem fonte agregada confirmada; nunca 0 inventado. */
  avgPassengerRating: number | null;
  totalDrivers: number;
  /** null = nenhum motorista com avaliacao registrada. */
  avgDriverRating: number | null;
  /** Perfis verificados (todos os tipos), contagem exata. */
  verifiedProfiles: number;
  suspendedDrivers: number;
}

/**
 * Saúde operacional de um módulo no admin
 */
export type AdminOperationalHealth = "healthy" | "attention" | "inactive";

/**
 * Cobertura operacional por módulo no admin
 */
export interface AdminModuleCoverage {
  key: string;
  label: string;
  route: string;
  count: number;
  pendingCount: number;
  status: AdminOperationalHealth;
  source: string;
}

/**
 * Snapshot consolidado da operação administrativa
 */
export interface AdminOperationalOverview {
  generatedAt: string;
  windowDays: number;
  totalRecords: number;
  stats: {
    profiles: number;
    businesses: number;
    professionals: number;
    classifieds: number;
    events: number;
    posts: number;
    comments: number;
    drivers: number;
    ride_requests: number;
  };
  trends: Record<
    string,
    {
      value: number | null;
      direction: "up" | "down" | "neutral";
    }
  >;
  modules: AdminModuleCoverage[];
  activity: Array<{
    date: string;
    posts: number;
    users: number;
    businesses: number;
    eventos: number;
    classificados: number;
  }>;
  recentActivity: Array<{
    type: string;
    label: string;
    date: string;
  }>;
}
