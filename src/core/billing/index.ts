/**
 * CORE BILLING — Sistema transversal de assinaturas
 *
 * SSOT: ponto unico de acesso para billing.
 * - BusinessSubscriptionService: leitura/gateway de assinatura de empresa.
 * - services/SubscriptionService: leitura/capabilities da assinatura do usuario.
 * - BillingService: checkout/portal Stripe.
 * - CatalogService: oferta, preço e projeção pública de planos.
 */

// Types
export * from './types';

// SSOT codigo de plano <-> PlanTier
export * from './planTier';

// Entitlements
export * from './entitlements';
export * from './entitlements-extended';

// Business subscription owner
export * from './BusinessSubscriptionService';

// Services
export * from './services/BillingService';
export * from './services/CatalogService';
export * from './services/BillingOfferService';

// Hooks
export * from './hooks/useBusinessSubscription';
export * from './hooks/useBillingPlans';