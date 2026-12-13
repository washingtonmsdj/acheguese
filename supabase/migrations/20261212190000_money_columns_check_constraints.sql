-- CHECKs de dinheiro fora de delivery: planos, catalogo, assinatura
-- e orcamento de campanha (onda 21 da lane de pagamentos).
--
-- Causa raiz: as ondas 11-20 fecharam a leitura/escrita no app
-- (parseFareMoney fail-closed em pricing, catalogo billing e admin de
-- campanhas), mas o banco seguia sem CHECK nas colunas abaixo --
-- cliente autenticado chamando a API direto gravava preco negativo
-- ou gasto de campanha acima do orcamento:
--
--   billing_plans.price_cents            INTEGER NOT NULL, sem CHECK
--     (a irma subscription_plans ja nasceu com valid_price >= 0);
--   catalog_pricing_policy.price_cents   INTEGER NOT NULL, sem CHECK;
--   catalog_pricing_policy.setup_fee_cents INTEGER (nullable), sem
--     CHECK (o CatalogService da onda 17/18 lia price_cents com ?? 0
--     justamente porque o banco nao garantia nada);
--   user_subscriptions.price_cents       INTEGER (nullable, coluna da
--     evolucao SSOT 20260421000001), sem CHECK -- amount_cents da
--     mesma tabela ja tinha CHECK >= 0;
--   ad_campaigns                         budget_total/budget_spent
--     ja tinham CHECK >= 0 separados, mas nada impedia
--     budget_spent > budget_total (gasto acima do orcamento virava
--     fato gravado; a onda 20 so saneou a leitura admin).
--
-- Auditado e JA protegido (fora desta migration, sem duplicar):
-- pricing_rules/pricing_additional_fees/pricing_peak_hour_multipliers
-- (>= 0, maximum_fare >= minimum_fare, multiplicador 1..5),
-- mobility_price_quotes (amount > 0), rides/ride_requests
-- (suggested_price/final_price >= 0) e orders/order_items
-- (ondas 2026121213-17).
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica divergente; o saneamento do legado segue o
-- ciclo da onda 8 -- auditoria somente-leitura
-- (tools/supabase/audit-money-check-constraints.sql), correcao das
-- linhas apontadas e VALIDATE CONSTRAINT na migration
-- 20261212200000, que falha fechado se o historico ainda estiver
-- sujo. Nenhuma correcao de saneamento roda aqui: preco/orcamento
-- historico divergente e decisao de dados do admin, nao numero que
-- esta migration possa inventar (zerar preco de plano muda cobranca).

ALTER TABLE public.billing_plans
  ADD CONSTRAINT billing_plans_price_cents_non_negative
    CHECK (price_cents >= 0) NOT VALID;

ALTER TABLE public.catalog_pricing_policy
  ADD CONSTRAINT catalog_pricing_policy_price_cents_non_negative
    CHECK (price_cents >= 0) NOT VALID,
  ADD CONSTRAINT catalog_pricing_policy_setup_fee_cents_non_negative
    CHECK (setup_fee_cents IS NULL OR setup_fee_cents >= 0) NOT VALID;

ALTER TABLE public.user_subscriptions
  ADD CONSTRAINT user_subscriptions_price_cents_non_negative
    CHECK (price_cents IS NULL OR price_cents >= 0) NOT VALID;

ALTER TABLE public.ad_campaigns
  ADD CONSTRAINT ad_campaigns_budget_spent_within_total
    CHECK (budget_spent <= budget_total) NOT VALID;
