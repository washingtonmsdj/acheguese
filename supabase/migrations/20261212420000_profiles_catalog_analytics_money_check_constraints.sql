-- CHECKs de dinheiro de perfis de gastronomia, taxas de entrega
-- por area/bairro, catalogo comercial (produtos/servicos),
-- metricas de analytics e custo de IA (onda 29 da lane de
-- pagamentos).
--
-- Causa raiz, em duas formas:
--
-- 1. Anti-NaN (mesma serie das ondas 25-28): no Postgres, o NaN
--    de numeric e MAIOR que qualquer numero, entao `NaN >= 0` e
--    verdadeiro e toda CHECK de comparacao e atravessada. As
--    tabelas de taxa de entrega ja tinham CHECK >= 0 desde o
--    nascimento (20260413140000), mas o NaN passava:
--
--   public.delivery_areas        delivery_fee (valid_fee),
--                                  minimum_order_value
--                                  (valid_minimum)
--   public.delivery_neighborhoods custom_delivery_fee
--                                  (valid_custom_fee),
--                                  custom_minimum_order
--                                  (valid_custom_minimum)
--
-- 2. Sem CHECK nenhuma: as colunas abaixo nasceram sem nenhuma
--    restricao de dinheiro -- negativo e NaN sempre passaram na
--    escrita direta no banco:
--
--   public.gastronomy_profiles   delivery_fee, minimum_order
--                                (DECIMAL(10,2) nullable,
--                                20260418040000 -- a taxa e o
--                                pedido minimo REAIS do
--                                restaurante)
--   public.business_products     preco, preco_promocional
--                                (DECIMAL(10,2) nullable,
--                                20260418030000)
--   public.business_services     price (DECIMAL(10,2) nullable,
--                                20260418030000)
--   public.analytics_daily_metrics total_order_value,
--                                total_delivery_fees
--                                (DECIMAL(10,2) NOT NULL
--                                DEFAULT 0, 20260413170000)
--   public.ai_usage_log          cost_estimate
--                                (NUMERIC(12,6) nullable,
--                                20260513230618)
--
--    Nelas a CHECK nova combina os dois lados:
--    `>= 0 AND <> 'NaN'::numeric` (o >= 0 sozinho nao basta,
--    porque NaN >= 0 e verdadeiro).
--
-- O app ja saneia a leitura desses valores (taxa/minimo do
-- perfil de gastronomia pelas ondas locais 208/209 --
-- safeFeeCents/safeMinOrderCents; precos de produto/servico
-- pelos saneadores de catalogo); esta migration fecha o banco
-- contra a escrita direta (API, importacao, painel) que grave
-- NaN ou negativo. >2 casas nao chega ao banco (NUMERIC
-- arredonda) -- quem recusa >2 casas sem arredondar em silencio
-- e o app.
--
-- Todas as 7 tabelas nasceram da linhagem de migrations: sem
-- guarda de ausencia e nenhuma criacao de tabela inventada.
-- Fora de
-- proposito, com motivo: radius_km/center_lat/center_lng de
-- delivery_areas sao geometria, nao dinheiro (a lane de mapa
-- cuida); os contadores inteiros de analytics_daily_metrics e
-- de ai_usage_log (tokens) nao tem NaN.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica suja; o saneamento do legado segue o
-- ciclo das ondas 8/21/23-28 -- auditoria somente-leitura
-- (tools/supabase/audit-profiles-catalog-analytics-money-constraints.sql),
-- correcao das linhas apontadas e VALIDATE CONSTRAINT na
-- migration 20261212430000, que falha fechado se o historico
-- ainda estiver sujo. Nenhuma correcao de saneamento roda aqui:
-- valor historico e decisao de dados do admin.

ALTER TABLE public.delivery_areas
  ADD CONSTRAINT delivery_areas_delivery_fee_not_nan
    CHECK (delivery_fee <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT delivery_areas_minimum_order_value_not_nan
    CHECK (minimum_order_value IS NULL
           OR minimum_order_value <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.delivery_neighborhoods
  ADD CONSTRAINT delivery_neighborhoods_custom_delivery_fee_not_nan
    CHECK (custom_delivery_fee IS NULL
           OR custom_delivery_fee <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT delivery_neighborhoods_custom_minimum_order_not_nan
    CHECK (custom_minimum_order IS NULL
           OR custom_minimum_order <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.gastronomy_profiles
  ADD CONSTRAINT gastronomy_profiles_delivery_fee_money_valid
    CHECK (delivery_fee IS NULL
           OR (delivery_fee >= 0
               AND delivery_fee <> 'NaN'::numeric)) NOT VALID,
  ADD CONSTRAINT gastronomy_profiles_minimum_order_money_valid
    CHECK (minimum_order IS NULL
           OR (minimum_order >= 0
               AND minimum_order <> 'NaN'::numeric)) NOT VALID;

ALTER TABLE public.business_products
  ADD CONSTRAINT business_products_preco_money_valid
    CHECK (preco IS NULL
           OR (preco >= 0
               AND preco <> 'NaN'::numeric)) NOT VALID,
  ADD CONSTRAINT business_products_preco_promocional_money_valid
    CHECK (preco_promocional IS NULL
           OR (preco_promocional >= 0
               AND preco_promocional <> 'NaN'::numeric)) NOT VALID;

ALTER TABLE public.business_services
  ADD CONSTRAINT business_services_price_money_valid
    CHECK (price IS NULL
           OR (price >= 0
               AND price <> 'NaN'::numeric)) NOT VALID;

ALTER TABLE public.analytics_daily_metrics
  ADD CONSTRAINT analytics_daily_metrics_total_order_value_money_valid
    CHECK (total_order_value >= 0
           AND total_order_value <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT analytics_daily_metrics_total_delivery_fees_money_valid
    CHECK (total_delivery_fees >= 0
           AND total_delivery_fees <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.ai_usage_log
  ADD CONSTRAINT ai_usage_log_cost_estimate_money_valid
    CHECK (cost_estimate IS NULL
           OR (cost_estimate >= 0
               AND cost_estimate <> 'NaN'::numeric)) NOT VALID;
