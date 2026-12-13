-- Consistencia do breakdown financeiro de public.orders.
--
-- Causa raiz: a regra existia so no cliente (SettlementContextService /
-- PaymentContextService). A edge delivery-rpc repassava os valores e a
-- tabela nao tinha nenhuma CHECK financeira, entao cliente autenticado
-- chamando a edge direto gravava merchant_net_amount maior que o
-- order_total, order_total divergente de items+delivery-discount, etc.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se houver
-- linha historica divergente; VALIDATE CONSTRAINT fica para depois da
-- auditoria/limpeza dos dados existentes.

ALTER TABLE public.orders
  ADD CONSTRAINT orders_items_total_non_negative
    CHECK (items_total >= 0) NOT VALID,
  ADD CONSTRAINT orders_delivery_fee_non_negative
    CHECK (delivery_fee >= 0) NOT VALID,
  ADD CONSTRAINT orders_discount_total_non_negative
    CHECK (discount_total >= 0) NOT VALID,
  ADD CONSTRAINT orders_order_total_non_negative
    CHECK (order_total >= 0) NOT VALID,
  ADD CONSTRAINT orders_order_total_matches_breakdown
    CHECK (order_total = items_total + delivery_fee - discount_total) NOT VALID,
  ADD CONSTRAINT orders_platform_fee_non_negative
    CHECK (platform_fee_amount IS NULL OR platform_fee_amount >= 0) NOT VALID,
  ADD CONSTRAINT orders_merchant_net_non_negative
    CHECK (merchant_net_amount IS NULL OR merchant_net_amount >= 0) NOT VALID,
  ADD CONSTRAINT orders_courier_amount_non_negative
    CHECK (courier_amount IS NULL OR courier_amount >= 0) NOT VALID,
  ADD CONSTRAINT orders_platform_fee_within_total
    CHECK (platform_fee_amount IS NULL OR platform_fee_amount <= order_total) NOT VALID,
  ADD CONSTRAINT orders_merchant_net_within_total
    CHECK (merchant_net_amount IS NULL OR merchant_net_amount <= order_total) NOT VALID,
  ADD CONSTRAINT orders_courier_amount_within_total
    CHECK (courier_amount IS NULL OR courier_amount <= order_total) NOT VALID,
  ADD CONSTRAINT orders_merchant_net_consistent
    CHECK (
      merchant_net_amount IS NULL
      OR platform_fee_amount IS NULL
      OR courier_amount IS NULL
      OR merchant_net_amount = order_total - platform_fee_amount - courier_amount
    ) NOT VALID;
