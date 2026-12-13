-- CHECKs anti-NaN de dinheiro de campanhas, promocoes, cupons,
-- classificados e eventos (onda 28 da lane de pagamentos).
--
-- Causa raiz: as CHECKs de dinheiro dessas tabelas sao comparacoes
-- que o NaN atravessa. No Postgres, o NaN de numeric e MAIOR que
-- qualquer numero, entao `NaN >= 0` e verdadeiro, e `NaN = NaN`
-- tambem e verdadeiro -- ate a CHECK relacional da onda 21
-- (`budget_spent <= budget_total`) aceita o par inteiro em NaN.
-- As ondas 25, 26 e 27 fecharam esse buraco no cardapio, em
-- delivery/pizzaria e em mobilidade; esta migration fecha nas
-- 10 colunas de dinheiro restantes da mesma classe:
--
--   public.ad_campaigns   budget_total, budget_spent
--                         (NUMERIC(12,2) NOT NULL, >= 0 desde
--                         20260709234225 + relacional da onda 21)
--   public.promotions     discount_value, min_purchase,
--                         max_discount (nullable, contrato
--                         PromotionRow; tabela de DRIFT, sem
--                         linhagem -- guarda de ausencia abaixo)
--   public.menu_promotions discount_value
--                         (DECIMAL(10,2) NOT NULL, >= 0 desde
--                         20260418040000)
--   public.coupons        usos, max_usos (tabela de DRIFT, sem
--                         linhagem -- guarda de ausencia abaixo;
--                         o tipo real nao e provado pela linhagem:
--                         se for numeric, as CHECKs >= 0 / <= da
--                         onda 24 sao atravessadas pelo NaN; se
--                         for integer, NaN nem existe e estas
--                         CHECKs sao protecao inocua, sem efeito
--                         colateral -- inteiro comparado a
--                         numeric funciona dos dois jeitos)
--   public.classifieds    price (DECIMAL(10,2) nullable, >= 0
--                         desde 20260418050000)
--   public.events         price (DECIMAL(10,2) nullable, >= 0
--                         desde 20260418080000)
--
-- Fora de proposito, com motivo: o `desconto` de coupons e TEXT --
-- a CHECK da onda 24 ja recusa o texto 'NaN' nos tipos
-- porcentagem/valor (a regex ^\d+(\.\d{1,2})?$ nao casa 'NaN') e
-- nos demais tipos e texto de exibicao, nao dinheiro.
-- usage_count/usage_limit de promotions sao contadores inteiros:
-- NaN nao existe em integer.
--
-- O app ja e fail-closed nesses valores (SSOT parseFareMoney nas
-- ondas 20/22/24 e nos servicos de classificados); esta migration
-- fecha o banco contra escrita direta (API, importacao) que grave
-- NaN. >2 casas nao chega ao banco (NUMERIC arredonda) -- quem
-- recusa >2 casas sem arredondar em silencio e o app.
--
-- Guardas de ausencia: promotions e coupons NAO nasceram da
-- linhagem de migrations (ondas 23/24). Se alguma delas nao
-- existir neste banco, a migration falha nomeando a ausencia de
-- proposito, antes de qualquer ALTER -- criar a tabela e decisao
-- separada do dono/admin, e nenhuma criacao de tabela e
-- inventada aqui. As demais tabelas nasceram da linhagem, sem
-- guarda.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica com NaN; o saneamento do legado segue o
-- ciclo das ondas 8/21/23/24/25/26/27 -- auditoria somente-leitura
-- (tools/supabase/audit-campaigns-classifieds-money-constraints.sql),
-- correcao das linhas apontadas e VALIDATE CONSTRAINT na
-- migration 20261212370000, que falha fechado se o historico
-- ainda estiver sujo. Nenhuma correcao de saneamento roda aqui:
-- valor historico e decisao de dados do admin.

DO $$
BEGIN
  IF to_regclass('public.promotions') IS NULL THEN
    RAISE EXCEPTION
      'tabela public.promotions ausente neste banco: ela nao nasceu da linhagem de migrations (drift fora da linhagem) -- crie a tabela por decisao do admin antes de aplicar as CHECKs da onda 28';
  END IF;
  IF to_regclass('public.coupons') IS NULL THEN
    RAISE EXCEPTION
      'tabela public.coupons ausente neste banco: ela nao nasceu da linhagem de migrations (drift fora da linhagem) -- crie a tabela por decisao do admin antes de aplicar as CHECKs da onda 28';
  END IF;
END;
$$;

ALTER TABLE public.ad_campaigns
  ADD CONSTRAINT ad_campaigns_budget_total_not_nan
    CHECK (budget_total <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT ad_campaigns_budget_spent_not_nan
    CHECK (budget_spent <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.promotions
  ADD CONSTRAINT promotions_discount_value_not_nan
    CHECK (discount_value IS NULL
           OR discount_value <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT promotions_min_purchase_not_nan
    CHECK (min_purchase IS NULL
           OR min_purchase <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT promotions_max_discount_not_nan
    CHECK (max_discount IS NULL
           OR max_discount <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.menu_promotions
  ADD CONSTRAINT menu_promotions_discount_value_not_nan
    CHECK (discount_value <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.coupons
  ADD CONSTRAINT coupons_usos_not_nan
    CHECK (usos IS NULL
           OR usos <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT coupons_max_usos_not_nan
    CHECK (max_usos IS NULL
           OR max_usos <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.classifieds
  ADD CONSTRAINT classifieds_price_not_nan
    CHECK (price IS NULL
           OR price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.events
  ADD CONSTRAINT events_price_not_nan
    CHECK (price IS NULL
           OR price <> 'NaN'::numeric) NOT VALID;
