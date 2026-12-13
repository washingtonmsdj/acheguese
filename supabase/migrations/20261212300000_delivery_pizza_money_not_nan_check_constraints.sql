-- CHECKs anti-NaN de dinheiro de delivery e pizzaria (onda 26 da
-- lane de pagamentos).
--
-- Causa raiz: as CHECKs de dinheiro que ja existem nessas tabelas
-- sao todas comparacoes que o NaN atravessa. No Postgres, o NaN de
-- numeric e MAIOR que qualquer numero, entao `NaN >= 0` e
-- verdadeiro e `NaN <= order_total` tambem; e como `NaN = NaN` e
-- verdadeiro no numeric, ate as CHECKs de igualdade das ondas
-- 13-18 (order_total = items_total + delivery_fee - discount_total,
-- line_total = quantity * unit_price + addons_total,
-- merchant_net consistente) aceitam uma linha inteira em NaN. A
-- onda 25 fechou esse buraco no cardapio (menu_items e vizinhas);
-- esta migration fecha nas 14 colunas de dinheiro restantes da
-- mesma classe:
--
--   public.orders       items_total, delivery_fee, discount_total,
--                       order_total, platform_fee_amount,
--                       merchant_net_amount, courier_amount
--                       (CHECKs >= 0 / <= total / igualdade das
--                       ondas 13 e da linhagem 20260415100000)
--   public.order_items  unit_price, addons_total, line_total
--                       (CHECKs da linhagem 20260415100000 e da
--                       onda 13)
--   public.pizza_sizes    base_price          (>= 0, 20260425134000)
--   public.pizza_flavors  base_price          (>= 0, 20260425134000)
--   public.pizza_edges    price               (>= 0, 20260425134000)
--   public.pizza_doughs   price_adjustment    (>= 0, 20260425134000)
--
-- O app ja e fail-closed nesses valores (SSOT parseFareMoney e
-- derivados nas ondas 11-25); esta migration fecha o banco contra
-- escrita direta (RPC, edge, importacao) que grave NaN. >2 casas
-- nao chega ao banco (DECIMAL(10,2) arredonda) -- quem recusa >2
-- casas sem arredondar em silencio e o app.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica com NaN; o saneamento do legado segue o
-- ciclo das ondas 8/21/23/24/25 -- auditoria somente-leitura
-- (tools/supabase/audit-delivery-pizza-money-constraints.sql),
-- correcao das linhas apontadas e VALIDATE CONSTRAINT na
-- migration 20261212310000, que falha fechado se o historico ainda
-- estiver sujo. Nenhuma correcao de saneamento roda aqui: valor
-- historico e decisao de dados do admin/empresa. As tabelas
-- nasceram da linhagem, entao nenhuma guarda de ausencia e
-- nenhuma criacao de tabela -- diferente de promotions/coupons.

ALTER TABLE public.orders
  ADD CONSTRAINT orders_items_total_not_nan
    CHECK (items_total <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT orders_delivery_fee_not_nan
    CHECK (delivery_fee <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT orders_discount_total_not_nan
    CHECK (discount_total <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT orders_order_total_not_nan
    CHECK (order_total <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT orders_platform_fee_amount_not_nan
    CHECK (platform_fee_amount IS NULL
           OR platform_fee_amount <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT orders_merchant_net_amount_not_nan
    CHECK (merchant_net_amount IS NULL
           OR merchant_net_amount <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT orders_courier_amount_not_nan
    CHECK (courier_amount IS NULL
           OR courier_amount <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_unit_price_not_nan
    CHECK (unit_price <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT order_items_addons_total_not_nan
    CHECK (addons_total <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT order_items_line_total_not_nan
    CHECK (line_total <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.pizza_sizes
  ADD CONSTRAINT pizza_sizes_base_price_not_nan
    CHECK (base_price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.pizza_flavors
  ADD CONSTRAINT pizza_flavors_base_price_not_nan
    CHECK (base_price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.pizza_edges
  ADD CONSTRAINT pizza_edges_price_not_nan
    CHECK (price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.pizza_doughs
  ADD CONSTRAINT pizza_doughs_price_adjustment_not_nan
    CHECK (price_adjustment <> 'NaN'::numeric) NOT VALID;
