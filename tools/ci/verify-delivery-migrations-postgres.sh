#!/usr/bin/env bash
# Prova as migrations financeiras de delivery (2026121213-18) num
# Postgres efemero: schema minimo (stub) com as tabelas/enums/funcoes
# que as migrations tocam, semeia linha historica divergente antes das
# CHECKs, prova a auditoria somente-leitura e o VALIDATE CONSTRAINT
# (falha com historico sujo, passa apos limpeza), aplica as 6 em ordem
# e exercita o RPC
# delivery_create_order com caso valido, ajuste negativo valido e
# divergencias que precisam ser recusadas (variant/base, line_total).
# Nao substitui o gate de lineage/producao: e prova de sintaxe e de
# comportamento SQL antes do push, que hoje so existia como teste
# estatico de texto.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL obrigatoria (Postgres efemero do CI)}"
cd "$(dirname "$0")/../.."

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.role() RETURNS TEXT
  LANGUAGE sql STABLE AS $$ SELECT 'service_role' $$;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID
  LANGUAGE sql STABLE AS $$ SELECT NULL::UUID $$;
CREATE OR REPLACE FUNCTION public.is_admin_from_roles(UUID) RETURNS BOOLEAN
  LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.auth_can_access_profile(UUID) RETURNS BOOLEAN
  LANGUAGE sql STABLE AS $$ SELECT true $$;

CREATE TYPE public.payment_mode AS ENUM ('direct_to_merchant', 'platform_checkout');
CREATE TYPE public.delivery_mode AS ENUM ('merchant_own_fleet', 'platform_courier');
CREATE TYPE public.financial_status AS ENUM (
  'not_applicable', 'pending_payment', 'paid', 'refunded',
  'partially_refunded', 'payout_sent'
);
CREATE TYPE public.order_source_type AS ENUM (
  'manual', 'business', 'gastronomy', 'service'
);

CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_profile_id UUID NOT NULL,
  merchant_profile_id UUID NOT NULL,
  courier_profile_id UUID,
  payment_mode public.payment_mode,
  delivery_mode public.delivery_mode,
  logistics_status TEXT,
  financial_status public.financial_status,
  items_total DECIMAL NOT NULL,
  delivery_fee DECIMAL NOT NULL DEFAULT 0,
  discount_total DECIMAL NOT NULL DEFAULT 0,
  order_total DECIMAL NOT NULL,
  platform_fee_amount DECIMAL,
  merchant_net_amount DECIMAL,
  courier_amount DECIMAL,
  source_type public.order_source_type,
  source_id TEXT,
  source_reference TEXT,
  source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  payment_method TEXT,
  external_payment_reference TEXT,
  notes TEXT
);

CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id),
  source_item_id TEXT,
  sku TEXT,
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price DECIMAL NOT NULL,
  addons_total DECIMAL NOT NULL DEFAULT 0,
  line_total DECIMAL NOT NULL,
  notes TEXT,
  item_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
SQL

# Historico sujo anterior as CHECKs: breakdown divergente, merchant_net
# maior que o total, quantity 0, addons negativo, line_total fora da
# formula, base_unit_price como texto e structured_item kind invalido.
# NOT VALID precisa aceitar a criacao das constraints com essa linha.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.orders
  (id, customer_profile_id, merchant_profile_id, items_total,
   delivery_fee, discount_total, order_total, platform_fee_amount,
   merchant_net_amount, courier_amount)
VALUES
  ('99999999-9999-9999-9999-999999999999',
   '11111111-1111-1111-1111-111111111111',
   '22222222-2222-2222-2222-222222222222',
   50, 5, 0, 999, 10, 2000, 5);
INSERT INTO public.order_items
  (order_id, name, quantity, unit_price, addons_total, line_total,
   item_snapshot)
VALUES
  ('99999999-9999-9999-9999-999999999999', 'Historico', 0, 25, -1, 123,
   '{"base_unit_price":"vinte",
     "variant":{"name":"Grande","price_adjustment":5},
     "structured_item":{"kind":"sushi","snapshot":{},
                        "price_breakdown":{}}}'::jsonb);
SQL

for migration in supabase/migrations/2026121213*.sql \
                 supabase/migrations/2026121214*.sql \
                 supabase/migrations/2026121215*.sql \
                 supabase/migrations/2026121216*.sql \
                 supabase/migrations/2026121217*.sql; do
  echo "applying $migration"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration"
done

# Auditoria historica somente-leitura enxerga a linha suja em todas as
# frentes sem quebrar no cast do snapshot (base como texto).
audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-delivery-financial-constraints.sql)"
echo "$audit_output"
for expected in \
  'orders_order_total_matches_breakdown|public.orders|1|' \
  'orders_merchant_net_within_total|public.orders|1|' \
  'orders_merchant_net_consistent|public.orders|1|' \
  'order_items_addons_total_non_negative|public.order_items|1|' \
  'order_items_line_total_matches_formula|public.order_items|1|' \
  'order_items_quantity_within_range|public.order_items|1|' \
  'order_items_snapshot_variant_matches_unit_price|public.order_items|1|' \
  'order_items_structured_item_matches_charged|public.order_items|1|' \
  'orders_items_total_non_negative|public.orders|0|'; do
  if ! grep -qF "$expected" <<<"$audit_output"; then
    echo "auditoria nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao deixa
# nada meio-validado (rollback da migration).
validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212180000_validate_delivery_financial_constraints.sql \
     >"$validate_log" 2>&1; then
  echo "VALIDATE aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-delivery-financial-constraints.sql' "$validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND t.relname IN ('orders', 'order_items')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 17/17 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.orders
   SET order_total = 55, merchant_net_amount = 40
 WHERE id = '99999999-9999-9999-9999-999999999999';
UPDATE public.order_items
   SET quantity = 1, addons_total = 0, line_total = 25,
       item_snapshot = '{}'::jsonb
 WHERE order_id = '99999999-9999-9999-9999-999999999999';
SQL
echo "applying supabase/migrations/20261212180000_validate_delivery_financial_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212180000_validate_delivery_financial_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND t.relname IN ('orders', 'order_items')")"
if [ "$validated" != "17" ]; then
  echo "esperava 17 constraints validadas, veio $validated" >&2
  exit 1
fi
# Reaplicar VALIDATE e no-op.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212180000_validate_delivery_financial_constraints.sql

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE
  v_customer UUID := '11111111-1111-1111-1111-111111111111';
  v_merchant UUID := '22222222-2222-2222-2222-222222222222';
  v_order public.orders;
BEGIN
  -- Valido: base 20 + ajuste 5 = unit 25; 2*25 + addons 6 = 56.
  v_order := public.delivery_create_order(
    v_customer, v_merchant, NULL,
    'direct_to_merchant', 'merchant_own_fleet', 'pending_payment',
    56, 5, 0, 61, NULL, NULL, NULL,
    'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
    '[{"name":"Prato","quantity":2,"unit_price":25,"addons_total":6,
       "line_total":56,
       "item_snapshot":{"base_unit_price":20,
         "variant":{"variant_id":"v1","name":"Grande","price_adjustment":5},
         "addons":[{"name":"Queijo","unit_price":3,"quantity":2,
                     "total_price":6}]}}]'::jsonb,
    'pix', NULL, NULL, v_customer
  );
  IF v_order.order_total <> 61 THEN
    RAISE EXCEPTION 'order_total esperado 61, veio %', v_order.order_total;
  END IF;

  -- Valido: ajuste negativo (base 30 - 5 = unit 25).
  PERFORM public.delivery_create_order(
    v_customer, v_merchant, NULL,
    'direct_to_merchant', 'merchant_own_fleet', 'not_applicable',
    25, 0, 0, 25, NULL, NULL, NULL,
    'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
    '[{"name":"Prato","quantity":1,"unit_price":25,"addons_total":0,
       "line_total":25,
       "item_snapshot":{"base_unit_price":30,
         "variant":{"variant_id":"v2","name":"Pequeno",
                     "price_adjustment":-5},"addons":[]}}]'::jsonb,
    'cash', NULL, NULL, v_customer
  );

  -- Divergente: base 20 + ajuste 5 <> unit 24 precisa recusar.
  BEGIN
    PERFORM public.delivery_create_order(
      v_customer, v_merchant, NULL,
      'direct_to_merchant', 'merchant_own_fleet', 'pending_payment',
      24, 0, 0, 24, NULL, NULL, NULL,
      'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
      '[{"name":"Prato","quantity":1,"unit_price":24,"addons_total":0,
         "line_total":24,
         "item_snapshot":{"base_unit_price":20,
           "variant":{"variant_id":"v1","name":"Grande",
                       "price_adjustment":5},"addons":[]}}]'::jsonb,
      'pix', NULL, NULL, v_customer
    );
    RAISE EXCEPTION 'variant divergente foi aceita';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%price_adjustment divergente de unit_price%' THEN
      RAISE;
    END IF;
  END;

  -- Variante sem base precisa recusar.
  BEGIN
    PERFORM public.delivery_create_order(
      v_customer, v_merchant, NULL,
      'direct_to_merchant', 'merchant_own_fleet', 'pending_payment',
      25, 0, 0, 25, NULL, NULL, NULL,
      'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
      '[{"name":"Prato","quantity":1,"unit_price":25,"addons_total":0,
         "line_total":25,
         "item_snapshot":{"variant":{"variant_id":"v1","name":"Grande",
                                     "price_adjustment":5},
                           "addons":[]}}]'::jsonb,
      'pix', NULL, NULL, v_customer
    );
    RAISE EXCEPTION 'variant sem base foi aceita';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%variant do snapshot invalida%' THEN
      RAISE;
    END IF;
  END;

  -- CHECK direta: insert fora do RPC com snapshot divergente recusa.
  BEGIN
    INSERT INTO public.order_items
      (order_id, name, quantity, unit_price, addons_total, line_total,
       item_snapshot)
    VALUES
      (v_order.id, 'Prato', 1, 24, 0, 24,
       '{"base_unit_price":20,
         "variant":{"name":"Grande","price_adjustment":5}}'::jsonb);
    RAISE EXCEPTION 'CHECK de variant nao recusou insert divergente';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;


  -- Valido structured_item pizza: size 10 + flavor 12 (media ponderada
  -- de 10/14 meio a meio) + edge 2 + dough 1 = unit 25;
  -- 2*25 + addons 6 = 56.
  PERFORM public.delivery_create_order(
    v_customer, v_merchant, NULL,
    'direct_to_merchant', 'merchant_own_fleet', 'pending_payment',
    56, 0, 0, 56, NULL, NULL, NULL,
    'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
    '[{"name":"Pizza Grande - 2 sabores","quantity":2,"unit_price":25,
       "addons_total":6,"line_total":56,
       "item_snapshot":{"base_unit_price":25,
         "addons":[{"name":"Queijo","unit_price":3,"quantity":2,
                     "total_price":6}],
         "structured_item":{"kind":"pizza",
           "snapshot":{"item_id":"i1","item_name":"Pizza","niche_key":"pizza",
             "size":{"size_id":"s1","name":"Grande","base_price":10,
                     "max_flavors":2},
             "flavors":[
               {"flavor_id":"f1","name":"Mussarela","fraction":0.5,
                "unit_price_at_purchase":10},
               {"flavor_id":"f2","name":"Calabresa","fraction":0.5,
                "unit_price_at_purchase":14}],
             "flavor_count":2,"price_rule":"weighted_average",
             "flavor_unit_price":12,
             "edge":{"edge_id":"e1","name":"Catupiry","price":2},
             "dough":{"dough_id":"d1","name":"Tradicional",
                      "price_adjustment":1},
             "addons":[{"addon_id":"a1","name":"Queijo","price":3,
                        "quantity":2}],
             "quantity":2,"unit_price":25,"line_total":56},
           "price_breakdown":{"size_price":10,"flavor_price":12,
             "dough_price":1,"edge_price":2,"addons_total":6,
             "unit_price":25,"line_total":56}}}}]'::jsonb,
    'pix', NULL, NULL, v_customer
  );

  -- structured_item divergente do cobrado precisa recusar.
  BEGIN
    PERFORM public.delivery_create_order(
      v_customer, v_merchant, NULL,
      'direct_to_merchant', 'merchant_own_fleet', 'pending_payment',
      25, 0, 0, 25, NULL, NULL, NULL,
      'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
      '[{"name":"Pizza","quantity":1,"unit_price":25,"addons_total":0,
         "line_total":25,
         "item_snapshot":{"base_unit_price":25,"addons":[],
           "structured_item":{"kind":"pizza",
             "snapshot":{"item_name":"Pizza","niche_key":"pizza",
               "size":{"name":"Grande","base_price":10,"max_flavors":1},
               "flavors":[{"name":"Mussarela","fraction":1,
                           "unit_price_at_purchase":12}],
               "flavor_count":1,"price_rule":"weighted_average",
               "flavor_unit_price":12,"edge":null,"dough":null,
               "addons":[],"quantity":1,"unit_price":25,"line_total":25},
             "price_breakdown":{"size_price":10,"flavor_price":12,
               "dough_price":0,"edge_price":0,"addons_total":0,
               "unit_price":22,"line_total":25}}}}]'::jsonb,
      'pix', NULL, NULL, v_customer
    );
    RAISE EXCEPTION 'structured_item divergente foi aceito';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%structured_item divergente de unit_price%' THEN
      RAISE;
    END IF;
  END;

  -- kind desconhecido precisa recusar.
  BEGIN
    PERFORM public.delivery_create_order(
      v_customer, v_merchant, NULL,
      'direct_to_merchant', 'merchant_own_fleet', 'pending_payment',
      25, 0, 0, 25, NULL, NULL, NULL,
      'gastronomy', 'biz-1', 'Loja', '{}'::jsonb,
      '[{"name":"Item","quantity":1,"unit_price":25,"addons_total":0,
         "line_total":25,
         "item_snapshot":{"addons":[],
           "structured_item":{"kind":"sushi","snapshot":{},
                              "price_breakdown":{}}}}]'::jsonb,
      'pix', NULL, NULL, v_customer
    );
    RAISE EXCEPTION 'structured_item kind desconhecido foi aceito';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%structured_item invalido ou divergente%' THEN
      RAISE;
    END IF;
  END;

  -- CHECK direta: insert fora do RPC com structured_item divergente.
  BEGIN
    INSERT INTO public.order_items
      (order_id, name, quantity, unit_price, addons_total, line_total,
       item_snapshot)
    VALUES
      (v_order.id, 'Pizza', 1, 25, 0, 25,
       '{"structured_item":{"kind":"pizza",
          "snapshot":{"quantity":1,"unit_price":25,"line_total":25},
          "price_breakdown":{"size_price":10,"flavor_price":12,
            "dough_price":0,"edge_price":0,"addons_total":0,
            "unit_price":22,"line_total":25}}}'::jsonb);
    RAISE EXCEPTION 'CHECK de structured_item nao recusou insert divergente';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  RAISE NOTICE 'delivery migrations postgres: OK';
END;
$$;
SQL

echo "delivery migrations postgres: OK"
