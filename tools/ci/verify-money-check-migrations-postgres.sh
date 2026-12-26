#!/usr/bin/env bash
# Prova as migrations de CHECK de dinheiro fora de delivery
# (2026121219-20) e de promotions (2026121221-22, onda 23) num
# Postgres efemero: schema minimo (stub) com as tabelas que as
# migrations tocam, semeia linha historica divergente antes das
# CHECKs, prova a auditoria somente-leitura, a recusa de escrita
# (a secao da onda 26, anti-NaN de delivery/pizzaria, esta no fim)
# nova divergente ja com NOT VALID, e o VALIDATE CONSTRAINT (falha
# com historico sujo, passa apos limpeza, 5/5 convalidated em cada
# ciclo; a secao da onda 27, anti-NaN de mobilidade, e a da onda
# 28, anti-NaN de campanhas/promocoes/cupons/classificados/
# eventos, estao no fim).
# Para promotions prova ainda que o banco sem a tabela (caso de
# producao, medido em 26/12/2026) e pulado com aviso, sem travar a
# fila (a tabela nao nasceu da linhagem).
# Nao substitui o gate de lineage/producao: e prova de sintaxe e de
# comportamento SQL antes do push, espelho do script de delivery.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL obrigatoria (Postgres efemero do CI)}"
cd "$(dirname "$0")/../.."

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.billing_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE public.catalog_pricing_policy (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_cents INTEGER NOT NULL DEFAULT 0,
  setup_fee_cents INTEGER DEFAULT 0
);

CREATE TABLE public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_cents INTEGER
);

CREATE TABLE public.ad_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  budget_spent NUMERIC(12,2) NOT NULL DEFAULT 0
);
SQL

# Historico sujo anterior as CHECKs: preco negativo em plano, catalogo
# e assinatura, setup fee negativo e gasto de campanha acima do
# orcamento. NOT VALID precisa aceitar a criacao das constraints com
# essas linhas presentes.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.billing_plans (id, price_cents)
VALUES ('99999999-9999-9999-9999-999999999991', -100);
INSERT INTO public.catalog_pricing_policy (id, price_cents, setup_fee_cents)
VALUES ('99999999-9999-9999-9999-999999999992', -50, -10);
INSERT INTO public.user_subscriptions (id, price_cents)
VALUES ('99999999-9999-9999-9999-999999999993', -1);
INSERT INTO public.ad_campaigns (id, budget_total, budget_spent)
VALUES ('99999999-9999-9999-9999-999999999994', 100, 150);
SQL

echo "applying supabase/migrations/20261212190000_money_columns_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212190000_money_columns_check_constraints.sql

# Escrita nova divergente ja e recusada com a CHECK NOT VALID.
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.billing_plans (price_cents) VALUES (-1)" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou preco negativo novo em billing_plans" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.ad_campaigns (budget_total, budget_spent)
   VALUES (10, 11)" >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou gasto acima do orcamento" >&2
  exit 1
fi

# Auditoria historica somente-leitura enxerga cada linha suja.
audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-money-check-constraints.sql)"
echo "$audit_output"
for expected in \
  'billing_plans_price_cents_non_negative|public.billing_plans|1|' \
  'catalog_pricing_policy_price_cents_non_negative|public.catalog_pricing_policy|1|' \
  'catalog_pricing_policy_setup_fee_cents_non_negative|public.catalog_pricing_policy|1|' \
  'user_subscriptions_price_cents_non_negative|public.user_subscriptions|1|' \
  'ad_campaigns_budget_spent_within_total|public.ad_campaigns|1|'; do
  if ! grep -qF "$expected" <<<"$audit_output"; then
    echo "auditoria nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao deixa
# nada meio-validado (rollback da migration).
validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212200000_validate_money_check_constraints.sql \
     >"$validate_log" 2>&1; then
  echo "VALIDATE aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-money-check-constraints.sql' "$validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'billing_plans_price_cents_non_negative', \
        'catalog_pricing_policy_price_cents_non_negative', \
        'catalog_pricing_policy_setup_fee_cents_non_negative', \
        'user_subscriptions_price_cents_non_negative', \
        'ad_campaigns_budget_spent_within_total')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico (o saneamento que o admin faria guiado pela
# auditoria) e VALIDATE de verdade: 5/5 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.billing_plans SET price_cents = 0
 WHERE id = '99999999-9999-9999-9999-999999999991';
UPDATE public.catalog_pricing_policy
   SET price_cents = 0, setup_fee_cents = 0
 WHERE id = '99999999-9999-9999-9999-999999999992';
UPDATE public.user_subscriptions SET price_cents = NULL
 WHERE id = '99999999-9999-9999-9999-999999999993';
UPDATE public.ad_campaigns SET budget_spent = 100
 WHERE id = '99999999-9999-9999-9999-999999999994';
SQL
echo "applying supabase/migrations/20261212200000_validate_money_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212200000_validate_money_check_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'billing_plans_price_cents_non_negative', \
        'catalog_pricing_policy_price_cents_non_negative', \
        'catalog_pricing_policy_setup_fee_cents_non_negative', \
        'user_subscriptions_price_cents_non_negative', \
        'ad_campaigns_budget_spent_within_total')")"
if [ "$validated" != "5" ]; then
  echo "esperava 5 constraints validadas, veio $validated" >&2
  exit 1
fi
echo "5 constraints validadas"

# Reaplicar VALIDATE e no-op; escrita valida segue passando (inclusive
# NULL nas colunas nullable e gasto igual ao orcamento).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212200000_validate_money_check_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.billing_plans (price_cents) VALUES (4990);
INSERT INTO public.catalog_pricing_policy (price_cents, setup_fee_cents)
VALUES (4990, NULL);
INSERT INTO public.user_subscriptions (price_cents) VALUES (NULL);
INSERT INTO public.ad_campaigns (budget_total, budget_spent)
VALUES (100, 100);
SQL

# ------------------------------------------------------------------
# Onda 23: CHECKs de dinheiro de public.promotions (2026121221-22).
# A tabela nao nasceu da linhagem de migrations: primeiro prova que
# as duas migrations avisam e seguem num banco sem a tabela, depois
# o ciclo completo com stub minimo no banco principal.

no_promotions_url="${DATABASE_URL%/*}/acheguese_ci_sem_promotions"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE acheguese_ci_sem_promotions"
absence_log="$(mktemp)"
psql "$no_promotions_url" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212210000_promotions_money_check_constraints.sql \
  -f supabase/migrations/20261212220000_validate_promotions_money_constraints.sql \
  >"$absence_log" 2>&1
grep -q 'public.promotions ausente' "$absence_log"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID,
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  description TEXT,
  type TEXT NOT NULL DEFAULT 'fixed',
  discount_value NUMERIC(12,2),
  min_purchase NUMERIC(12,2),
  max_discount NUMERIC(12,2),
  usage_limit INTEGER,
  usage_count INTEGER DEFAULT 0,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
SQL

# Historico sujo anterior as CHECKs: desconto negativo, compra
# minima e desconto maximo negativos e uso acima do limite numa
# linha (...995); percentual acima de 100 noutra (...996) -- nenhuma
# linha sozinha viola desconto >= 0 e teto <= 100 ao mesmo tempo
# (correcao da prova no CI, run 49068736315: a auditoria esperava 1
# violacao de percentual e a linha unica, com -10, nao violava o
# teto). NOT VALID precisa aceitar a criacao das constraints com
# essas linhas presentes.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.promotions (id, type, discount_value, min_purchase, max_discount, usage_limit, usage_count)
VALUES ('99999999-9999-9999-9999-999999999995', 'percentage', -10, -5, -1, 10, 11);
INSERT INTO public.promotions (id, type, discount_value, min_purchase, max_discount, usage_limit, usage_count)
VALUES ('99999999-9999-9999-9999-999999999996', 'percentage', 150, 0, NULL, NULL, 0);
SQL

echo "applying supabase/migrations/20261212210000_promotions_money_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212210000_promotions_money_check_constraints.sql

# Escrita nova divergente ja e recusada com a CHECK NOT VALID.
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.promotions (type, discount_value) VALUES ('fixed', -1)" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou desconto negativo novo em promotions" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.promotions (type, discount_value) VALUES ('percentage', 150)" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou percentual acima de 100 em promotions" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.promotions (type, discount_value, usage_limit, usage_count)
   VALUES ('fixed', 10, 5, 6)" >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou uso acima do limite em promotions" >&2
  exit 1
fi

# Auditoria historica somente-leitura enxerga cada violacao semeada
# (a linha ...995 viola 4 regras; a ...996, o teto de percentual).
promotions_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-promotions-money-constraints.sql)"
echo "$promotions_audit_output"
for expected in \
  'promotions_discount_value_non_negative|public.promotions|1|' \
  'promotions_percentage_discount_within_100|public.promotions|1|' \
  'promotions_min_purchase_non_negative|public.promotions|1|' \
  'promotions_max_discount_non_negative|public.promotions|1|' \
  'promotions_usage_count_within_limit|public.promotions|1|'; do
  if ! grep -qF "$expected" <<<"$promotions_audit_output"; then
    echo "auditoria de promotions nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado (rollback da migration).
promotions_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212220000_validate_promotions_money_constraints.sql \
     >"$promotions_validate_log" 2>&1; then
  echo "VALIDATE de promotions aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-promotions-money-constraints.sql' "$promotions_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'promotions_discount_value_non_negative', \
        'promotions_percentage_discount_within_100', \
        'promotions_min_purchase_non_negative', \
        'promotions_max_discount_non_negative', \
        'promotions_usage_count_within_limit')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho de promotions deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico (o saneamento que o admin faria guiado pela
# auditoria) e VALIDATE de verdade: 5/5 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.promotions
   SET discount_value = 10, min_purchase = 0, max_discount = NULL,
       usage_count = 10
 WHERE id = '99999999-9999-9999-9999-999999999995';
UPDATE public.promotions
   SET discount_value = 50
 WHERE id = '99999999-9999-9999-9999-999999999996';
SQL
echo "applying supabase/migrations/20261212220000_validate_promotions_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212220000_validate_promotions_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'promotions_discount_value_non_negative', \
        'promotions_percentage_discount_within_100', \
        'promotions_min_purchase_non_negative', \
        'promotions_max_discount_non_negative', \
        'promotions_usage_count_within_limit')")"
if [ "$validated" != "5" ]; then
  echo "esperava 5 constraints de promotions validadas, veio $validated" >&2
  exit 1
fi
echo "5 constraints de promotions validadas"

# Reaplicar VALIDATE e no-op; escrita valida segue passando
# (percentual no teto, desconto fixo acima de 100, NULL nas colunas
# nullable e uso igual ao limite).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212220000_validate_promotions_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.promotions (type, discount_value, min_purchase, max_discount, usage_limit, usage_count)
VALUES ('percentage', 100, 50, 30, 10, 10);
INSERT INTO public.promotions (type, discount_value)
VALUES ('fixed', 150);
INSERT INTO public.promotions (type, discount_value, min_purchase, max_discount, usage_limit, usage_count)
VALUES ('freebie', NULL, NULL, NULL, NULL, NULL);
SQL

echo "promotions money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 24: CHECKs de desconto/contagem de public.coupons
# (2026121223-24). A tabela tambem nao nasceu da linhagem de
# migrations: primeiro prova que a migration falha nomeando a
# ausencia num banco sem a tabela, depois o ciclo completo com stub
# minimo no banco principal.

no_coupons_url="${DATABASE_URL%/*}/acheguese_ci_sem_coupons"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE acheguese_ci_sem_coupons"
coupons_absence_log="$(mktemp)"
if psql "$no_coupons_url" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212230000_coupons_money_check_constraints.sql \
     >"$coupons_absence_log" 2>&1; then
  echo "migration de coupons aceitou banco sem a tabela coupons" >&2
  exit 1
fi
grep -q 'public.coupons ausente' "$coupons_absence_log"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL DEFAULT '',
  description TEXT,
  desconto TEXT NOT NULL DEFAULT '',
  tipo TEXT,
  max_usos INTEGER,
  usos INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT true,
  validade TIMESTAMPTZ,
  business_name TEXT,
  business_logo TEXT,
  neighborhood TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
SQL

# Historico sujo anterior as CHECKs: percentual acima de 100 com
# usos e maximo negativos numa linha, e usos acima do maximo noutra.
# NOT VALID precisa aceitar a criacao das constraints com essas
# linhas presentes.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.coupons (id, codigo, desconto, tipo, usos, max_usos)
VALUES ('99999999-9999-9999-9999-999999999996', 'SUJO1', '150', 'porcentagem', -5, -1);
INSERT INTO public.coupons (id, codigo, desconto, tipo, usos, max_usos)
VALUES ('99999999-9999-9999-9999-999999999997', 'SUJO2', '10', 'porcentagem', 11, 10);
SQL

echo "applying supabase/migrations/20261212230000_coupons_money_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212230000_coupons_money_check_constraints.sql

# Escrita nova divergente ja e recusada com a CHECK NOT VALID.
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.coupons (codigo, desconto, tipo) VALUES ('NOVO1', '150', 'porcentagem')" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou percentual acima de 100 em coupons" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.coupons (codigo, desconto, tipo) VALUES ('NOVO2', '-20', 'valor')" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou valor negativo em coupons" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.coupons (codigo, desconto, tipo, usos) VALUES ('NOVO3', '10', 'porcentagem', -1)" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou usos negativo em coupons" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO public.coupons (codigo, desconto, tipo, usos, max_usos) VALUES ('NOVO4', '10', 'porcentagem', 11, 10)" \
  >/dev/null 2>&1; then
  echo "CHECK NOT VALID aceitou usos acima do maximo em coupons" >&2
  exit 1
fi

# Auditoria historica somente-leitura enxerga cada violacao (a
# primeira linha suja viola desconto, usos e maximo de uma vez; a
# segunda viola usos dentro do maximo).
coupons_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-coupons-money-constraints.sql)"
echo "$coupons_audit_output"
for expected in \
  'coupons_usos_non_negative|public.coupons|1|' \
  'coupons_max_usos_non_negative|public.coupons|1|' \
  'coupons_usos_within_max|public.coupons|1|' \
  'coupons_discount_valid_for_type|public.coupons|1|'; do
  if ! grep -qF "$expected" <<<"$coupons_audit_output"; then
    echo "auditoria de coupons nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado (rollback da migration).
coupons_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212240000_validate_coupons_money_constraints.sql \
     >"$coupons_validate_log" 2>&1; then
  echo "VALIDATE de coupons aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-coupons-money-constraints.sql' "$coupons_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'coupons_usos_non_negative', \
        'coupons_max_usos_non_negative', \
        'coupons_usos_within_max', \
        'coupons_discount_valid_for_type')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho de coupons deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico (o saneamento que o admin faria guiado pela
# auditoria) e VALIDATE de verdade: 4/4 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.coupons
   SET desconto = '10', usos = 0, max_usos = 10
 WHERE id = '99999999-9999-9999-9999-999999999996';
UPDATE public.coupons
   SET usos = 10
 WHERE id = '99999999-9999-9999-9999-999999999997';
SQL
echo "applying supabase/migrations/20261212240000_validate_coupons_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212240000_validate_coupons_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'coupons_usos_non_negative', \
        'coupons_max_usos_non_negative', \
        'coupons_usos_within_max', \
        'coupons_discount_valid_for_type')")"
if [ "$validated" != "4" ]; then
  echo "esperava 4 constraints de coupons validadas, veio $validated" >&2
  exit 1
fi
echo "4 constraints de coupons validadas"

# Reaplicar VALIDATE e no-op; escrita valida segue passando
# (percentual com %, valor com R$ e virgula, brinde com texto livre,
# usos igual ao maximo e max_usos NULL/0 como sem limite).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212240000_validate_coupons_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.coupons (codigo, desconto, tipo, usos, max_usos)
VALUES ('OK1', '10%', 'porcentagem', 10, 10);
INSERT INTO public.coupons (codigo, desconto, tipo)
VALUES ('OK2', 'R$ 20,50', 'valor');
INSERT INTO public.coupons (codigo, desconto, tipo, usos, max_usos)
VALUES ('OK3', 'Vale um brinde', 'brinde', 3, 0);
INSERT INTO public.coupons (codigo, desconto, tipo, usos, max_usos)
VALUES ('OK4', '15', 'porcentagem', 99, NULL);
SQL

echo "coupons money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 25: CHECKs anti-NaN de dinheiro de cardapio (2026121225-26).
# As tabelas nasceram da linhagem, entao o stub minimo basta:
# prova que NaN passava pelas CHECKs >= 0 antigas, que a NOT VALID
# nova recusa NaN em escrita nova, que a auditoria aponta o
# historico e que o VALIDATE fecha o ciclo.

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_price DECIMAL(10,2) NOT NULL CHECK (base_price >= 0)
);
CREATE TABLE public.menu_item_addons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price DECIMAL(10,2) NOT NULL CHECK (price >= 0)
);
CREATE TABLE public.menu_item_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_adjustment DECIMAL(10,2) NOT NULL DEFAULT 0
);
SQL

# Historico sujo: NaN passa pela CHECK >= 0 antiga (no Postgres
# numeric, NaN e maior que qualquer numero) e pela ausencia de
# CHECK da variacao.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.menu_items (id, base_price)
VALUES ('99999999-9999-9999-9999-999999999991', 'NaN');
INSERT INTO public.menu_item_addons (id, price)
VALUES ('99999999-9999-9999-9999-999999999992', 'NaN');
INSERT INTO public.menu_item_variants (id, price_adjustment)
VALUES ('99999999-9999-9999-9999-999999999993', 'NaN');
SQL

echo "applying supabase/migrations/20261212250000_menu_money_not_nan_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212250000_menu_money_not_nan_check_constraints.sql

# Escrita nova com NaN ja e recusada com a CHECK NOT VALID.
for stmt in \
  "INSERT INTO public.menu_items (base_price) VALUES ('NaN')" \
  "INSERT INTO public.menu_item_addons (price) VALUES ('NaN')" \
  "INSERT INTO public.menu_item_variants (price_adjustment) VALUES ('NaN')"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou NaN em cardapio: $stmt" >&2
    exit 1
  fi
done

menu_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-menu-money-constraints.sql)"
echo "$menu_audit_output"
for expected in \
  'menu_items_base_price_not_nan|public.menu_items|1|' \
  'menu_item_addons_price_not_nan|public.menu_item_addons|1|' \
  'menu_item_variants_price_adjustment_not_nan|public.menu_item_variants|1|'; do
  if ! grep -qF "$expected" <<<"$menu_audit_output"; then
    echo "auditoria de cardapio nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado.
menu_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212260000_validate_menu_money_constraints.sql \
     >"$menu_validate_log" 2>&1; then
  echo "VALIDATE de cardapio aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-menu-money-constraints.sql' "$menu_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'menu_items_base_price_not_nan', \
        'menu_item_addons_price_not_nan', \
        'menu_item_variants_price_adjustment_not_nan')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho de cardapio deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 3/3 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.menu_items SET base_price = 10 WHERE id = '99999999-9999-9999-9999-999999999991';
UPDATE public.menu_item_addons SET price = 5 WHERE id = '99999999-9999-9999-9999-999999999992';
UPDATE public.menu_item_variants SET price_adjustment = -5 WHERE id = '99999999-9999-9999-9999-999999999993';
SQL
echo "applying supabase/migrations/20261212260000_validate_menu_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212260000_validate_menu_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'menu_items_base_price_not_nan', \
        'menu_item_addons_price_not_nan', \
        'menu_item_variants_price_adjustment_not_nan')")"
if [ "$validated" != "3" ]; then
  echo "esperava 3 constraints de cardapio validadas, veio $validated" >&2
  exit 1
fi
echo "3 constraints de cardapio validadas"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (preco zero, ajuste negativo de desconto e ajuste positivo).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212260000_validate_menu_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.menu_items (base_price) VALUES (0);
INSERT INTO public.menu_item_addons (price) VALUES (2.50);
INSERT INTO public.menu_item_variants (price_adjustment) VALUES (-5);
INSERT INTO public.menu_item_variants (price_adjustment) VALUES (5.25);
SQL

echo "menu money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 26: CHECKs anti-NaN de dinheiro de delivery e pizzaria
# (2026121230-31). As tabelas nasceram da linhagem, entao o stub
# minimo basta: prova que NaN passava pelas CHECKs >= 0 antigas de
# orders/order_items e das 4 tabelas de pizzaria, que a NOT VALID
# nova recusa NaN em escrita nova, que a auditoria aponta o
# historico e que o VALIDATE fecha o ciclo (14/14).

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  items_total DECIMAL(10,2) NOT NULL CHECK (items_total >= 0),
  delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  discount_total DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  order_total DECIMAL(10,2) NOT NULL CHECK (order_total >= 0),
  platform_fee_amount DECIMAL(10,2) CHECK (platform_fee_amount >= 0),
  merchant_net_amount DECIMAL(10,2) CHECK (merchant_net_amount >= 0),
  courier_amount DECIMAL(10,2) CHECK (courier_amount >= 0)
);
CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_price DECIMAL(10,2) NOT NULL CHECK (unit_price >= 0),
  addons_total DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (addons_total >= 0),
  line_total DECIMAL(10,2) NOT NULL CHECK (line_total >= 0)
);
CREATE TABLE public.pizza_sizes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_price DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (base_price >= 0)
);
CREATE TABLE public.pizza_flavors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_price DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (base_price >= 0)
);
CREATE TABLE public.pizza_edges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0)
);
CREATE TABLE public.pizza_doughs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_adjustment DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (price_adjustment >= 0)
);
SQL

# Historico sujo: NaN passa por todas as CHECKs >= 0 antigas (no
# Postgres numeric, NaN e maior que qualquer numero).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.orders
  (id, items_total, delivery_fee, discount_total, order_total,
   platform_fee_amount, merchant_net_amount, courier_amount)
VALUES ('99999999-9999-9999-9999-999999999980',
        'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN');
INSERT INTO public.order_items (id, unit_price, addons_total, line_total)
VALUES ('99999999-9999-9999-9999-999999999981', 'NaN', 'NaN', 'NaN');
INSERT INTO public.pizza_sizes (id, base_price)
VALUES ('99999999-9999-9999-9999-999999999982', 'NaN');
INSERT INTO public.pizza_flavors (id, base_price)
VALUES ('99999999-9999-9999-9999-999999999983', 'NaN');
INSERT INTO public.pizza_edges (id, price)
VALUES ('99999999-9999-9999-9999-999999999984', 'NaN');
INSERT INTO public.pizza_doughs (id, price_adjustment)
VALUES ('99999999-9999-9999-9999-999999999985', 'NaN');
SQL

echo "applying supabase/migrations/20261212300000_delivery_pizza_money_not_nan_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212300000_delivery_pizza_money_not_nan_check_constraints.sql

# Escrita nova com NaN ja e recusada com a CHECK NOT VALID.
for stmt in \
  "INSERT INTO public.orders (items_total, delivery_fee, discount_total, order_total) VALUES ('NaN', 0, 0, 0)" \
  "INSERT INTO public.orders (items_total, delivery_fee, discount_total, order_total, platform_fee_amount) VALUES (10, 0, 0, 10, 'NaN')" \
  "INSERT INTO public.order_items (unit_price, addons_total, line_total) VALUES ('NaN', 0, 0)" \
  "INSERT INTO public.order_items (unit_price, addons_total, line_total) VALUES (10, 'NaN', 10)" \
  "INSERT INTO public.order_items (unit_price, addons_total, line_total) VALUES (10, 0, 'NaN')" \
  "INSERT INTO public.pizza_sizes (base_price) VALUES ('NaN')" \
  "INSERT INTO public.pizza_flavors (base_price) VALUES ('NaN')" \
  "INSERT INTO public.pizza_edges (price) VALUES ('NaN')" \
  "INSERT INTO public.pizza_doughs (price_adjustment) VALUES ('NaN')"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou NaN em delivery/pizzaria: $stmt" >&2
    exit 1
  fi
done

delivery_pizza_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-delivery-pizza-money-constraints.sql)"
echo "$delivery_pizza_audit_output"
for expected in \
  'orders_items_total_not_nan|public.orders|1|' \
  'orders_delivery_fee_not_nan|public.orders|1|' \
  'orders_discount_total_not_nan|public.orders|1|' \
  'orders_order_total_not_nan|public.orders|1|' \
  'orders_platform_fee_amount_not_nan|public.orders|1|' \
  'orders_merchant_net_amount_not_nan|public.orders|1|' \
  'orders_courier_amount_not_nan|public.orders|1|' \
  'order_items_unit_price_not_nan|public.order_items|1|' \
  'order_items_addons_total_not_nan|public.order_items|1|' \
  'order_items_line_total_not_nan|public.order_items|1|' \
  'pizza_sizes_base_price_not_nan|public.pizza_sizes|1|' \
  'pizza_flavors_base_price_not_nan|public.pizza_flavors|1|' \
  'pizza_edges_price_not_nan|public.pizza_edges|1|' \
  'pizza_doughs_price_adjustment_not_nan|public.pizza_doughs|1|'; do
  if ! grep -qF "$expected" <<<"$delivery_pizza_audit_output"; then
    echo "auditoria de delivery/pizzaria nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado.
delivery_pizza_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212310000_validate_delivery_pizza_money_constraints.sql \
     >"$delivery_pizza_validate_log" 2>&1; then
  echo "VALIDATE de delivery/pizzaria aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-delivery-pizza-money-constraints.sql' "$delivery_pizza_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'orders_items_total_not_nan', \
        'orders_delivery_fee_not_nan', \
        'orders_discount_total_not_nan', \
        'orders_order_total_not_nan', \
        'orders_platform_fee_amount_not_nan', \
        'orders_merchant_net_amount_not_nan', \
        'orders_courier_amount_not_nan', \
        'order_items_unit_price_not_nan', \
        'order_items_addons_total_not_nan', \
        'order_items_line_total_not_nan', \
        'pizza_sizes_base_price_not_nan', \
        'pizza_flavors_base_price_not_nan', \
        'pizza_edges_price_not_nan', \
        'pizza_doughs_price_adjustment_not_nan')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho de delivery/pizzaria deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 14/14 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.orders
   SET items_total = 50, delivery_fee = 5, discount_total = 0,
       order_total = 55, platform_fee_amount = NULL,
       merchant_net_amount = 40, courier_amount = 5
 WHERE id = '99999999-9999-9999-9999-999999999980';
UPDATE public.order_items
   SET unit_price = 25, addons_total = 0, line_total = 25
 WHERE id = '99999999-9999-9999-9999-999999999981';
UPDATE public.pizza_sizes SET base_price = 30
 WHERE id = '99999999-9999-9999-9999-999999999982';
UPDATE public.pizza_flavors SET base_price = 12
 WHERE id = '99999999-9999-9999-9999-999999999983';
UPDATE public.pizza_edges SET price = 8
 WHERE id = '99999999-9999-9999-9999-999999999984';
UPDATE public.pizza_doughs SET price_adjustment = 0
 WHERE id = '99999999-9999-9999-9999-999999999985';
SQL
echo "applying supabase/migrations/20261212310000_validate_delivery_pizza_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212310000_validate_delivery_pizza_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'orders_items_total_not_nan', \
        'orders_delivery_fee_not_nan', \
        'orders_discount_total_not_nan', \
        'orders_order_total_not_nan', \
        'orders_platform_fee_amount_not_nan', \
        'orders_merchant_net_amount_not_nan', \
        'orders_courier_amount_not_nan', \
        'order_items_unit_price_not_nan', \
        'order_items_addons_total_not_nan', \
        'order_items_line_total_not_nan', \
        'pizza_sizes_base_price_not_nan', \
        'pizza_flavors_base_price_not_nan', \
        'pizza_edges_price_not_nan', \
        'pizza_doughs_price_adjustment_not_nan')")"
if [ "$validated" != "14" ]; then
  echo "esperava 14 constraints de delivery/pizzaria validadas, veio $validated" >&2
  exit 1
fi
echo "14 constraints de delivery/pizzaria validadas"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (zeros, NULL nas colunas nullable de orders e precos positivos).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212310000_validate_delivery_pizza_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.orders
  (items_total, delivery_fee, discount_total, order_total,
   platform_fee_amount, merchant_net_amount, courier_amount)
VALUES (0, 0, 0, 0, NULL, NULL, NULL);
INSERT INTO public.order_items (unit_price, addons_total, line_total)
VALUES (25, 6, 56);
INSERT INTO public.pizza_sizes (base_price) VALUES (0);
INSERT INTO public.pizza_flavors (base_price) VALUES (12.50);
INSERT INTO public.pizza_edges (price) VALUES (8);
INSERT INTO public.pizza_doughs (price_adjustment) VALUES (3);
SQL

echo "delivery pizza money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 27: CHECKs anti-NaN de dinheiro de mobilidade (2026121234-35).
# As tabelas nasceram da linhagem, entao o stub minimo basta: prova
# que NaN passava pelas CHECKs de comparacao antigas de
# pricing_rules/pricing_additional_fees/mobility_price_quotes/
# ride_requests/driver_routes, que a NOT VALID nova recusa NaN em
# escrita nova, que a auditoria aponta o historico e que o
# VALIDATE fecha o ciclo (10/10).

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_fare NUMERIC(10,2) NOT NULL CHECK (base_fare >= 0),
  price_per_km NUMERIC(10,2) NOT NULL CHECK (price_per_km >= 0),
  price_per_minute NUMERIC(10,2) NOT NULL CHECK (price_per_minute >= 0),
  minimum_fare NUMERIC(10,2) NOT NULL CHECK (minimum_fare >= 0),
  maximum_fare NUMERIC(10,2)
    CHECK (maximum_fare IS NULL OR maximum_fare >= minimum_fare)
);
CREATE TABLE public.pricing_additional_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0)
);
CREATE TABLE public.mobility_price_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0)
);
CREATE TABLE public.ride_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  suggested_price DECIMAL(10,2) CHECK (suggested_price >= 0),
  final_price DECIMAL(10,2) CHECK (final_price >= 0)
);
CREATE TABLE public.driver_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_per_seat DECIMAL(10,2) NOT NULL CHECK (price_per_seat >= 0)
);
SQL

# Historico sujo: NaN passa por todas as CHECKs de comparacao
# antigas (no Postgres numeric, NaN e maior que qualquer numero e
# NaN >= NaN e verdadeiro).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.pricing_rules
  (id, base_fare, price_per_km, price_per_minute, minimum_fare,
   maximum_fare)
VALUES ('99999999-9999-9999-9999-999999999990',
        'NaN', 'NaN', 'NaN', 'NaN', 'NaN');
INSERT INTO public.pricing_additional_fees (id, amount)
VALUES ('99999999-9999-9999-9999-999999999991', 'NaN');
INSERT INTO public.mobility_price_quotes (id, amount)
VALUES ('99999999-9999-9999-9999-999999999992', 'NaN');
INSERT INTO public.ride_requests (id, suggested_price, final_price)
VALUES ('99999999-9999-9999-9999-999999999993', 'NaN', 'NaN');
INSERT INTO public.driver_routes (id, price_per_seat)
VALUES ('99999999-9999-9999-9999-999999999994', 'NaN');
SQL

echo "applying supabase/migrations/20261212340000_mobility_money_not_nan_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212340000_mobility_money_not_nan_check_constraints.sql

# Escrita nova com NaN ja e recusada com a CHECK NOT VALID.
for stmt in \
  "INSERT INTO public.pricing_rules (base_fare, price_per_km, price_per_minute, minimum_fare) VALUES ('NaN', 1, 1, 1)" \
  "INSERT INTO public.pricing_rules (base_fare, price_per_km, price_per_minute, minimum_fare) VALUES (1, 'NaN', 1, 1)" \
  "INSERT INTO public.pricing_rules (base_fare, price_per_km, price_per_minute, minimum_fare) VALUES (1, 1, 'NaN', 1)" \
  "INSERT INTO public.pricing_rules (base_fare, price_per_km, price_per_minute, minimum_fare) VALUES (1, 1, 1, 'NaN')" \
  "INSERT INTO public.pricing_rules (base_fare, price_per_km, price_per_minute, minimum_fare, maximum_fare) VALUES (1, 1, 1, 1, 'NaN')" \
  "INSERT INTO public.pricing_additional_fees (amount) VALUES ('NaN')" \
  "INSERT INTO public.mobility_price_quotes (amount) VALUES ('NaN')" \
  "INSERT INTO public.ride_requests (suggested_price) VALUES ('NaN')" \
  "INSERT INTO public.ride_requests (final_price) VALUES ('NaN')" \
  "INSERT INTO public.driver_routes (price_per_seat) VALUES ('NaN')"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou NaN em mobilidade: $stmt" >&2
    exit 1
  fi
done

mobility_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-mobility-money-constraints.sql)"
echo "$mobility_audit_output"
for expected in \
  'pricing_rules_base_fare_not_nan|public.pricing_rules|1|' \
  'pricing_rules_price_per_km_not_nan|public.pricing_rules|1|' \
  'pricing_rules_price_per_minute_not_nan|public.pricing_rules|1|' \
  'pricing_rules_minimum_fare_not_nan|public.pricing_rules|1|' \
  'pricing_rules_maximum_fare_not_nan|public.pricing_rules|1|' \
  'pricing_additional_fees_amount_not_nan|public.pricing_additional_fees|1|' \
  'mobility_price_quotes_amount_not_nan|public.mobility_price_quotes|1|' \
  'ride_requests_suggested_price_not_nan|public.ride_requests|1|' \
  'ride_requests_final_price_not_nan|public.ride_requests|1|' \
  'driver_routes_price_per_seat_not_nan|public.driver_routes|1|'; do
  if ! grep -qF "$expected" <<<"$mobility_audit_output"; then
    echo "auditoria de mobilidade nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado.
mobility_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212350000_validate_mobility_money_constraints.sql \
     >"$mobility_validate_log" 2>&1; then
  echo "VALIDATE de mobilidade aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-mobility-money-constraints.sql' "$mobility_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'pricing_rules_base_fare_not_nan', \
        'pricing_rules_price_per_km_not_nan', \
        'pricing_rules_price_per_minute_not_nan', \
        'pricing_rules_minimum_fare_not_nan', \
        'pricing_rules_maximum_fare_not_nan', \
        'pricing_additional_fees_amount_not_nan', \
        'mobility_price_quotes_amount_not_nan', \
        'ride_requests_suggested_price_not_nan', \
        'ride_requests_final_price_not_nan', \
        'driver_routes_price_per_seat_not_nan')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho de mobilidade deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 10/10 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.pricing_rules
   SET base_fare = 5, price_per_km = 2, price_per_minute = 0.5,
       minimum_fare = 8, maximum_fare = NULL
 WHERE id = '99999999-9999-9999-9999-999999999990';
UPDATE public.pricing_additional_fees SET amount = 3
 WHERE id = '99999999-9999-9999-9999-999999999991';
UPDATE public.mobility_price_quotes SET amount = 25
 WHERE id = '99999999-9999-9999-9999-999999999992';
UPDATE public.ride_requests
   SET suggested_price = 20, final_price = NULL
 WHERE id = '99999999-9999-9999-9999-999999999993';
UPDATE public.driver_routes SET price_per_seat = 15
 WHERE id = '99999999-9999-9999-9999-999999999994';
SQL
echo "applying supabase/migrations/20261212350000_validate_mobility_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212350000_validate_mobility_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'pricing_rules_base_fare_not_nan', \
        'pricing_rules_price_per_km_not_nan', \
        'pricing_rules_price_per_minute_not_nan', \
        'pricing_rules_minimum_fare_not_nan', \
        'pricing_rules_maximum_fare_not_nan', \
        'pricing_additional_fees_amount_not_nan', \
        'mobility_price_quotes_amount_not_nan', \
        'ride_requests_suggested_price_not_nan', \
        'ride_requests_final_price_not_nan', \
        'driver_routes_price_per_seat_not_nan')")"
if [ "$validated" != "10" ]; then
  echo "esperava 10 constraints de mobilidade validadas, veio $validated" >&2
  exit 1
fi
echo "10 constraints de mobilidade validadas"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (zeros, NULL nas colunas nullable e precos positivos).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212350000_validate_mobility_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.pricing_rules
  (base_fare, price_per_km, price_per_minute, minimum_fare,
   maximum_fare)
VALUES (0, 0, 0, 0, NULL);
INSERT INTO public.pricing_rules
  (base_fare, price_per_km, price_per_minute, minimum_fare,
   maximum_fare)
VALUES (5, 2.5, 0.5, 8, 100);
INSERT INTO public.pricing_additional_fees (amount) VALUES (0);
INSERT INTO public.mobility_price_quotes (amount) VALUES (12.50);
INSERT INTO public.ride_requests (suggested_price, final_price)
VALUES (NULL, NULL);
INSERT INTO public.ride_requests (suggested_price, final_price)
VALUES (20, 22.50);
INSERT INTO public.driver_routes (price_per_seat) VALUES (0);
SQL

echo "mobility money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 28: CHECKs anti-NaN de dinheiro de campanhas, promocoes,
# cupons, classificados e eventos (2026121236-37). promotions e
# coupons nao nasceram da linhagem: primeiro prova que a migration
# falha sem coupons e que so promotions ausente (caso de producao)
# e pulada, protegendo as demais. No banco
# principal os stubs de ad_campaigns (onda 21), promotions (onda
# 23) e coupons (onda 24) ja existem; menu_promotions, classifieds
# e events ganham stub minimo aqui. Ciclo: NaN passava pelas
# CHECKs de comparacao antigas, a NOT VALID nova recusa NaN em
# escrita nova, a auditoria aponta o historico (8 constraints com
# 1 violacao; as 2 de coupons apontam 0 porque no stub -- como no
# desenho provado da linhagem -- usos/max_usos sao INTEGER, onde
# NaN nem existe: a CHECK anti-NaN ali e protecao inocua) e o
# VALIDATE fecha 10/10.

no_tables_url="${DATABASE_URL%/*}/acheguese_ci_sem_promocoes_cupons"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE acheguese_ci_sem_promocoes_cupons"
onda28_absence_log="$(mktemp)"
if psql "$no_tables_url" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212360000_campaigns_promotions_coupons_classifieds_money_not_nan_check_constraints.sql \
     >"$onda28_absence_log" 2>&1; then
  echo "migration da onda 28 aceitou banco sem coupons" >&2
  exit 1
fi
grep -q 'public.coupons ausente' "$onda28_absence_log"

# Producao: tudo existe, menos promotions. Aplica e valida as 7 das
# outras tabelas.
psql "$no_tables_url" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.coupons (id UUID, usos INTEGER, max_usos INTEGER);
CREATE TABLE public.ad_campaigns (id UUID, budget_total NUMERIC(12,2), budget_spent NUMERIC(12,2));
CREATE TABLE public.menu_promotions (id UUID, discount_value DECIMAL(10,2));
CREATE TABLE public.classifieds (id UUID, price DECIMAL(10,2));
CREATE TABLE public.events (id UUID, price DECIMAL(10,2));
SQL
psql "$no_tables_url" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212360000_campaigns_promotions_coupons_classifieds_money_not_nan_check_constraints.sql \
  -f supabase/migrations/20261212370000_validate_campaigns_promotions_coupons_classifieds_money_constraints.sql \
  >"$onda28_absence_log" 2>&1
grep -q 'public.promotions ausente' "$onda28_absence_log"
without_promotions="$(psql "$no_tables_url" -v ON_ERROR_STOP=1 -t -A \
  -c "SELECT count(*) FROM pg_constraint WHERE conname LIKE '%_not_nan' AND convalidated")"
if [[ "$without_promotions" != "7" ]]; then
  echo "esperava 7 constraints da onda 28 sem promotions, veio $without_promotions" >&2
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.menu_promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID,
  discount_value DECIMAL(10,2) NOT NULL CHECK (discount_value >= 0)
);
CREATE TABLE public.classifieds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price DECIMAL(10,2) CHECK (price >= 0)
);
CREATE TABLE public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price DECIMAL(10,2) CHECK (price >= 0)
);
SQL

# Historico sujo: NaN passa por todas as CHECKs de comparacao
# antigas (no Postgres numeric, NaN e maior que qualquer numero e
# NaN = NaN e verdadeiro -- ate a relacional spent <= total da
# onda 21 aceita o par em NaN). Em promotions o tipo e 'fixed'
# para a CHECK percentual da onda 23 nao recusar a linha suja
# antes da hora (NaN <= 100 seria falso).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.ad_campaigns (id, budget_total, budget_spent)
VALUES ('99999999-9999-9999-9999-999999999980', 'NaN', 'NaN');
INSERT INTO public.promotions (id, type, discount_value, min_purchase, max_discount)
VALUES ('99999999-9999-9999-9999-999999999981', 'fixed', 'NaN', 'NaN', 'NaN');
INSERT INTO public.menu_promotions (id, discount_value)
VALUES ('99999999-9999-9999-9999-999999999982', 'NaN');
INSERT INTO public.classifieds (id, price)
VALUES ('99999999-9999-9999-9999-999999999983', 'NaN');
INSERT INTO public.events (id, price)
VALUES ('99999999-9999-9999-9999-999999999984', 'NaN');
SQL

echo "applying supabase/migrations/20261212360000_campaigns_promotions_coupons_classifieds_money_not_nan_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212360000_campaigns_promotions_coupons_classifieds_money_not_nan_check_constraints.sql

# Escrita nova com NaN ja e recusada com a CHECK NOT VALID.
for stmt in \
  "INSERT INTO public.ad_campaigns (budget_total, budget_spent) VALUES ('NaN', 0)" \
  "INSERT INTO public.ad_campaigns (budget_total, budget_spent) VALUES (10, 'NaN')" \
  "INSERT INTO public.promotions (type, discount_value) VALUES ('fixed', 'NaN')" \
  "INSERT INTO public.promotions (type, discount_value, min_purchase) VALUES ('fixed', 10, 'NaN')" \
  "INSERT INTO public.promotions (type, discount_value, max_discount) VALUES ('fixed', 10, 'NaN')" \
  "INSERT INTO public.menu_promotions (discount_value) VALUES ('NaN')" \
  "INSERT INTO public.classifieds (price) VALUES ('NaN')" \
  "INSERT INTO public.events (price) VALUES ('NaN')"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou NaN na onda 28: $stmt" >&2
    exit 1
  fi
done

onda28_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-campaigns-classifieds-money-constraints.sql)"
echo "$onda28_audit_output"
for expected in \
  'ad_campaigns_budget_total_not_nan|public.ad_campaigns|1|' \
  'ad_campaigns_budget_spent_not_nan|public.ad_campaigns|1|' \
  'promotions_discount_value_not_nan|public.promotions|1|' \
  'promotions_min_purchase_not_nan|public.promotions|1|' \
  'promotions_max_discount_not_nan|public.promotions|1|' \
  'menu_promotions_discount_value_not_nan|public.menu_promotions|1|' \
  'coupons_usos_not_nan|public.coupons|0|' \
  'coupons_max_usos_not_nan|public.coupons|0|' \
  'classifieds_price_not_nan|public.classifieds|1|' \
  'events_price_not_nan|public.events|1|'; do
  if ! grep -qF "$expected" <<<"$onda28_audit_output"; then
    echo "auditoria da onda 28 nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado.
onda28_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212370000_validate_campaigns_promotions_coupons_classifieds_money_constraints.sql \
     >"$onda28_validate_log" 2>&1; then
  echo "VALIDATE da onda 28 aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-campaigns-classifieds-money-constraints.sql' "$onda28_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'ad_campaigns_budget_total_not_nan', \
        'ad_campaigns_budget_spent_not_nan', \
        'promotions_discount_value_not_nan', \
        'promotions_min_purchase_not_nan', \
        'promotions_max_discount_not_nan', \
        'menu_promotions_discount_value_not_nan', \
        'coupons_usos_not_nan', \
        'coupons_max_usos_not_nan', \
        'classifieds_price_not_nan', \
        'events_price_not_nan')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho da onda 28 deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 10/10 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.ad_campaigns SET budget_total = 100, budget_spent = 0
 WHERE id = '99999999-9999-9999-9999-999999999980';
UPDATE public.promotions
   SET discount_value = 10, min_purchase = NULL, max_discount = NULL
 WHERE id = '99999999-9999-9999-9999-999999999981';
UPDATE public.menu_promotions SET discount_value = 15
 WHERE id = '99999999-9999-9999-9999-999999999982';
UPDATE public.classifieds SET price = 250
 WHERE id = '99999999-9999-9999-9999-999999999983';
UPDATE public.events SET price = NULL
 WHERE id = '99999999-9999-9999-9999-999999999984';
SQL
echo "applying supabase/migrations/20261212370000_validate_campaigns_promotions_coupons_classifieds_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212370000_validate_campaigns_promotions_coupons_classifieds_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'ad_campaigns_budget_total_not_nan', \
        'ad_campaigns_budget_spent_not_nan', \
        'promotions_discount_value_not_nan', \
        'promotions_min_purchase_not_nan', \
        'promotions_max_discount_not_nan', \
        'menu_promotions_discount_value_not_nan', \
        'coupons_usos_not_nan', \
        'coupons_max_usos_not_nan', \
        'classifieds_price_not_nan', \
        'events_price_not_nan')")"
if [ "$validated" != "10" ]; then
  echo "esperava 10 constraints da onda 28 validadas, veio $validated" >&2
  exit 1
fi
echo "10 constraints da onda 28 validadas"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (zeros, NULL nas colunas nullable e valores positivos).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212370000_validate_campaigns_promotions_coupons_classifieds_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.ad_campaigns (budget_total, budget_spent) VALUES (0, 0);
INSERT INTO public.ad_campaigns (budget_total, budget_spent) VALUES (500, 125.50);
INSERT INTO public.promotions (type, discount_value, min_purchase, max_discount)
VALUES ('percentage', 20, NULL, NULL);
INSERT INTO public.menu_promotions (discount_value) VALUES (0);
INSERT INTO public.coupons (codigo, desconto, tipo, usos, max_usos)
VALUES ('ONDA28', '10', 'porcentagem', 0, NULL);
INSERT INTO public.classifieds (price) VALUES (NULL);
INSERT INTO public.classifieds (price) VALUES (99.90);
INSERT INTO public.events (price) VALUES (NULL);
INSERT INTO public.events (price) VALUES (50);
SQL

echo "campaigns classifieds money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 29: CHECKs de dinheiro de perfis de gastronomia, taxas de
# entrega por area/bairro, catalogo comercial (produtos/
# servicos), metricas de analytics e custo de IA (2026121242-43).
# Todas as tabelas nasceram da linhagem (sem guarda de ausencia).
# delivery_areas/delivery_neighborhoods ja tinham CHECK >= 0 --
# a onda prova que o NaN a atravessava e que a anti-NaN nova
# recusa; as outras 5 tabelas nao tinham CHECK nenhuma -- a onda
# prova que NaN e negativo passavam e que a CHECK combinada
# (>= 0 + anti-NaN) recusa os dois. Ciclo: auditoria aponta o
# historico, VALIDATE falha com historico sujo, limpeza,
# VALIDATE fecha 12/12.

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.delivery_areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  name TEXT NOT NULL,
  delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
  minimum_order_value DECIMAL(10,2),
  CONSTRAINT valid_fee CHECK (delivery_fee >= 0),
  CONSTRAINT valid_minimum
    CHECK (minimum_order_value IS NULL OR minimum_order_value >= 0)
);
CREATE TABLE public.delivery_neighborhoods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_area_id UUID NOT NULL,
  custom_delivery_fee DECIMAL(10,2),
  custom_minimum_order DECIMAL(10,2),
  CONSTRAINT valid_custom_fee
    CHECK (custom_delivery_fee IS NULL OR custom_delivery_fee >= 0),
  CONSTRAINT valid_custom_minimum
    CHECK (custom_minimum_order IS NULL OR custom_minimum_order >= 0)
);
CREATE TABLE public.gastronomy_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  delivery_fee DECIMAL(10,2),
  minimum_order DECIMAL(10,2)
);
CREATE TABLE public.business_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  preco DECIMAL(10,2),
  preco_promocional DECIMAL(10,2)
);
CREATE TABLE public.business_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price DECIMAL(10,2)
);
CREATE TABLE public.analytics_daily_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  total_order_value DECIMAL(10,2) NOT NULL DEFAULT 0,
  total_delivery_fees DECIMAL(10,2) NOT NULL DEFAULT 0
);
CREATE TABLE public.ai_usage_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cost_estimate NUMERIC(12,6)
);
SQL

# Historico sujo: NaN atravessa as CHECKs >= 0 das taxas de
# entrega (NaN e maior que qualquer numero); nas tabelas sem
# CHECK, NaN e negativo sempre passaram.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.delivery_areas
  (id, business_id, name, delivery_fee, minimum_order_value)
VALUES ('99999999-9999-9999-9999-999999999990',
        '99999999-9999-9999-9999-999999999900', 'suja', 'NaN', 'NaN');
INSERT INTO public.delivery_neighborhoods
  (id, delivery_area_id, custom_delivery_fee, custom_minimum_order)
VALUES ('99999999-9999-9999-9999-999999999991',
        '99999999-9999-9999-9999-999999999990', 'NaN', 'NaN');
INSERT INTO public.gastronomy_profiles
  (id, business_id, delivery_fee, minimum_order)
VALUES ('99999999-9999-9999-9999-999999999992',
        '99999999-9999-9999-9999-999999999900', 'NaN', 'NaN');
INSERT INTO public.gastronomy_profiles
  (id, business_id, delivery_fee, minimum_order)
VALUES ('99999999-9999-9999-9999-999999999993',
        '99999999-9999-9999-9999-999999999900', -5, NULL);
INSERT INTO public.business_products (id, preco, preco_promocional)
VALUES ('99999999-9999-9999-9999-999999999994', 'NaN', 'NaN');
INSERT INTO public.business_products (id, preco, preco_promocional)
VALUES ('99999999-9999-9999-9999-999999999995', -1, NULL);
INSERT INTO public.business_services (id, price)
VALUES ('99999999-9999-9999-9999-999999999996', 'NaN');
INSERT INTO public.business_services (id, price)
VALUES ('99999999-9999-9999-9999-999999999997', -2);
INSERT INTO public.analytics_daily_metrics
  (id, total_order_value, total_delivery_fees)
VALUES ('99999999-9999-9999-9999-999999999998', 'NaN', 'NaN');
INSERT INTO public.analytics_daily_metrics
  (id, total_order_value, total_delivery_fees)
VALUES ('99999999-9999-9999-9999-999999999999', -3, 0);
INSERT INTO public.ai_usage_log (id, cost_estimate)
VALUES ('99999999-9999-9999-9999-999999999989', 'NaN');
INSERT INTO public.ai_usage_log (id, cost_estimate)
VALUES ('99999999-9999-9999-9999-999999999988', -0.5);
SQL

echo "applying supabase/migrations/20261212420000_profiles_catalog_analytics_money_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212420000_profiles_catalog_analytics_money_check_constraints.sql

# Escrita nova invalida ja e recusada com a CHECK NOT VALID:
# NaN em qualquer das 12 colunas e negativo nas 8 sem CHECK
# antiga.
for stmt in \
  "INSERT INTO public.delivery_areas (business_id, name, delivery_fee) VALUES ('99999999-9999-9999-9999-999999999900', 'x', 'NaN')" \
  "INSERT INTO public.delivery_areas (business_id, name, minimum_order_value) VALUES ('99999999-9999-9999-9999-999999999900', 'x', 'NaN')" \
  "INSERT INTO public.delivery_neighborhoods (delivery_area_id, custom_delivery_fee) VALUES ('99999999-9999-9999-9999-999999999990', 'NaN')" \
  "INSERT INTO public.delivery_neighborhoods (delivery_area_id, custom_minimum_order) VALUES ('99999999-9999-9999-9999-999999999990', 'NaN')" \
  "INSERT INTO public.gastronomy_profiles (business_id, delivery_fee) VALUES ('99999999-9999-9999-9999-999999999900', 'NaN')" \
  "INSERT INTO public.gastronomy_profiles (business_id, minimum_order) VALUES ('99999999-9999-9999-9999-999999999900', 'NaN')" \
  "INSERT INTO public.gastronomy_profiles (business_id, delivery_fee) VALUES ('99999999-9999-9999-9999-999999999900', -1)" \
  "INSERT INTO public.business_products (preco) VALUES ('NaN')" \
  "INSERT INTO public.business_products (preco_promocional) VALUES ('NaN')" \
  "INSERT INTO public.business_products (preco) VALUES (-1)" \
  "INSERT INTO public.business_services (price) VALUES ('NaN')" \
  "INSERT INTO public.business_services (price) VALUES (-1)" \
  "INSERT INTO public.analytics_daily_metrics (total_order_value) VALUES ('NaN')" \
  "INSERT INTO public.analytics_daily_metrics (total_delivery_fees) VALUES ('NaN')" \
  "INSERT INTO public.analytics_daily_metrics (total_order_value) VALUES (-1)" \
  "INSERT INTO public.ai_usage_log (cost_estimate) VALUES ('NaN')" \
  "INSERT INTO public.ai_usage_log (cost_estimate) VALUES (-1)"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou escrita invalida na onda 29: $stmt" >&2
    exit 1
  fi
done

onda29_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-profiles-catalog-analytics-money-constraints.sql)"
echo "$onda29_audit_output"
for expected in \
  'delivery_areas_delivery_fee_not_nan|public.delivery_areas|1|' \
  'delivery_areas_minimum_order_value_not_nan|public.delivery_areas|1|' \
  'delivery_neighborhoods_custom_delivery_fee_not_nan|public.delivery_neighborhoods|1|' \
  'delivery_neighborhoods_custom_minimum_order_not_nan|public.delivery_neighborhoods|1|' \
  'gastronomy_profiles_delivery_fee_money_valid|public.gastronomy_profiles|2|' \
  'gastronomy_profiles_minimum_order_money_valid|public.gastronomy_profiles|1|' \
  'business_products_preco_money_valid|public.business_products|2|' \
  'business_products_preco_promocional_money_valid|public.business_products|1|' \
  'business_services_price_money_valid|public.business_services|2|' \
  'analytics_daily_metrics_total_order_value_money_valid|public.analytics_daily_metrics|2|' \
  'analytics_daily_metrics_total_delivery_fees_money_valid|public.analytics_daily_metrics|1|' \
  'ai_usage_log_cost_estimate_money_valid|public.ai_usage_log|2|'; do
  if ! grep -qF "$expected" <<<"$onda29_audit_output"; then
    echo "auditoria da onda 29 nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado.
onda29_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212430000_validate_profiles_catalog_analytics_money_constraints.sql \
     >"$onda29_validate_log" 2>&1; then
  echo "VALIDATE da onda 29 aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-profiles-catalog-analytics-money-constraints.sql' "$onda29_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'delivery_areas_delivery_fee_not_nan', \
        'delivery_areas_minimum_order_value_not_nan', \
        'delivery_neighborhoods_custom_delivery_fee_not_nan', \
        'delivery_neighborhoods_custom_minimum_order_not_nan', \
        'gastronomy_profiles_delivery_fee_money_valid', \
        'gastronomy_profiles_minimum_order_money_valid', \
        'business_products_preco_money_valid', \
        'business_products_preco_promocional_money_valid', \
        'business_services_price_money_valid', \
        'analytics_daily_metrics_total_order_value_money_valid', \
        'analytics_daily_metrics_total_delivery_fees_money_valid', \
        'ai_usage_log_cost_estimate_money_valid')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho da onda 29 deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 12/12 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.delivery_areas
   SET delivery_fee = 10, minimum_order_value = 20
 WHERE id = '99999999-9999-9999-9999-999999999990';
UPDATE public.delivery_neighborhoods
   SET custom_delivery_fee = NULL, custom_minimum_order = NULL
 WHERE id = '99999999-9999-9999-9999-999999999991';
UPDATE public.gastronomy_profiles
   SET delivery_fee = 5, minimum_order = 15
 WHERE id = '99999999-9999-9999-9999-999999999992';
UPDATE public.gastronomy_profiles SET delivery_fee = 0
 WHERE id = '99999999-9999-9999-9999-999999999993';
UPDATE public.business_products
   SET preco = 30, preco_promocional = NULL
 WHERE id = '99999999-9999-9999-9999-999999999994';
UPDATE public.business_products SET preco = 25
 WHERE id = '99999999-9999-9999-9999-999999999995';
UPDATE public.business_services SET price = 80
 WHERE id = '99999999-9999-9999-9999-999999999996';
UPDATE public.business_services SET price = 0
 WHERE id = '99999999-9999-9999-9999-999999999997';
UPDATE public.analytics_daily_metrics
   SET total_order_value = 0, total_delivery_fees = 0
 WHERE id = '99999999-9999-9999-9999-999999999998';
UPDATE public.analytics_daily_metrics SET total_order_value = 100
 WHERE id = '99999999-9999-9999-9999-999999999999';
UPDATE public.ai_usage_log SET cost_estimate = 0.01
 WHERE id = '99999999-9999-9999-9999-999999999989';
UPDATE public.ai_usage_log SET cost_estimate = NULL
 WHERE id = '99999999-9999-9999-9999-999999999988';
SQL
echo "applying supabase/migrations/20261212430000_validate_profiles_catalog_analytics_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212430000_validate_profiles_catalog_analytics_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'delivery_areas_delivery_fee_not_nan', \
        'delivery_areas_minimum_order_value_not_nan', \
        'delivery_neighborhoods_custom_delivery_fee_not_nan', \
        'delivery_neighborhoods_custom_minimum_order_not_nan', \
        'gastronomy_profiles_delivery_fee_money_valid', \
        'gastronomy_profiles_minimum_order_money_valid', \
        'business_products_preco_money_valid', \
        'business_products_preco_promocional_money_valid', \
        'business_services_price_money_valid', \
        'analytics_daily_metrics_total_order_value_money_valid', \
        'analytics_daily_metrics_total_delivery_fees_money_valid', \
        'ai_usage_log_cost_estimate_money_valid')")"
if [ "$validated" != "12" ]; then
  echo "esperava 12 constraints da onda 29 validadas, veio $validated" >&2
  exit 1
fi
echo "12 constraints da onda 29 validadas"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (zeros, NULL nas colunas nullable e valores positivos).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212430000_validate_profiles_catalog_analytics_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.delivery_areas
  (business_id, name, delivery_fee, minimum_order_value)
VALUES ('99999999-9999-9999-9999-999999999900', 'ok', 0, NULL);
INSERT INTO public.delivery_neighborhoods
  (delivery_area_id, custom_delivery_fee, custom_minimum_order)
VALUES ('99999999-9999-9999-9999-999999999990', 7.5, 30);
INSERT INTO public.gastronomy_profiles
  (business_id, delivery_fee, minimum_order)
VALUES ('99999999-9999-9999-9999-999999999900', NULL, 0);
INSERT INTO public.business_products (preco, preco_promocional)
VALUES (49.90, 39.90);
INSERT INTO public.business_services (price) VALUES (NULL);
INSERT INTO public.analytics_daily_metrics
  (total_order_value, total_delivery_fees) VALUES (0, 12.5);
INSERT INTO public.ai_usage_log (cost_estimate) VALUES (0);
SQL

echo "profiles catalog analytics money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 30: CHECKs de dinheiro das entregas legadas
# (delivery_requests) e do preco inicial dos programas de
# educacao (2026121244-45). delivery_requests foi aposentada pela
# linhagem: sem ela (caso de producao) o bloco e pulado e so a de
# educacao e protegida. delivery_requests nasceu sem nenhuma
# CHECK de dinheiro -- NaN e negativo sempre passaram;
# education_programs.price_from nao tinha CHECK na linhagem
# base (a CHECK >= 0 da lane de educacao nao barra NaN, e nao
# faz parte deste script). Ciclo: auditoria aponta o historico,
# VALIDATE falha com historico sujo, limpeza, VALIDATE fecha
# 3/3.

psql "$no_tables_url" -v ON_ERROR_STOP=1 \
  -c "CREATE TABLE public.education_programs (id UUID, price_from DECIMAL(10,2))"
psql "$no_tables_url" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212440000_delivery_requests_education_money_check_constraints.sql \
  -f supabase/migrations/20261212450000_validate_delivery_requests_education_money_constraints.sql

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.delivery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
  driver_payment DECIMAL(10,2)
);
CREATE TABLE public.education_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_from DECIMAL(10,2)
);
SQL

# Historico sujo: sem CHECK nenhuma, NaN e negativo sempre
# passaram na escrita direta.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.delivery_requests
  (id, delivery_fee, driver_payment)
VALUES ('99999999-9999-9999-9999-999999999970', 'NaN', 'NaN');
INSERT INTO public.delivery_requests
  (id, delivery_fee, driver_payment)
VALUES ('99999999-9999-9999-9999-999999999971', -5, -1);
INSERT INTO public.education_programs (id, price_from)
VALUES ('99999999-9999-9999-9999-999999999972', 'NaN');
INSERT INTO public.education_programs (id, price_from)
VALUES ('99999999-9999-9999-9999-999999999973', -10);
SQL

echo "applying supabase/migrations/20261212440000_delivery_requests_education_money_check_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212440000_delivery_requests_education_money_check_constraints.sql

# Escrita nova invalida ja e recusada com a CHECK NOT VALID:
# NaN e negativo nas 3 colunas.
for stmt in \
  "INSERT INTO public.delivery_requests (delivery_fee) VALUES ('NaN')" \
  "INSERT INTO public.delivery_requests (delivery_fee) VALUES (-1)" \
  "INSERT INTO public.delivery_requests (driver_payment) VALUES ('NaN')" \
  "INSERT INTO public.delivery_requests (driver_payment) VALUES (-1)" \
  "INSERT INTO public.education_programs (price_from) VALUES ('NaN')" \
  "INSERT INTO public.education_programs (price_from) VALUES (-1)"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou escrita invalida na onda 30: $stmt" >&2
    exit 1
  fi
done

onda30_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-delivery-requests-education-money-constraints.sql)"
echo "$onda30_audit_output"
for expected in \
  'delivery_requests_delivery_fee_money_valid|public.delivery_requests|2|' \
  'delivery_requests_driver_payment_money_valid|public.delivery_requests|2|' \
  'education_programs_price_from_money_valid|public.education_programs|2|'; do
  if ! grep -qF "$expected" <<<"$onda30_audit_output"; then
    echo "auditoria da onda 30 nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e nao
# deixa nada meio-validado.
onda30_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212450000_validate_delivery_requests_education_money_constraints.sql \
     >"$onda30_validate_log" 2>&1; then
  echo "VALIDATE da onda 30 aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-delivery-requests-education-money-constraints.sql' "$onda30_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'delivery_requests_delivery_fee_money_valid', \
        'delivery_requests_driver_payment_money_valid', \
        'education_programs_price_from_money_valid')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho da onda 30 deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 3/3 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.delivery_requests
   SET delivery_fee = 10, driver_payment = 25
 WHERE id = '99999999-9999-9999-9999-999999999970';
UPDATE public.delivery_requests
   SET delivery_fee = 0, driver_payment = NULL
 WHERE id = '99999999-9999-9999-9999-999999999971';
UPDATE public.education_programs SET price_from = 100
 WHERE id = '99999999-9999-9999-9999-999999999972';
UPDATE public.education_programs SET price_from = NULL
 WHERE id = '99999999-9999-9999-9999-999999999973';
SQL
echo "applying supabase/migrations/20261212450000_validate_delivery_requests_education_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212450000_validate_delivery_requests_education_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'delivery_requests_delivery_fee_money_valid', \
        'delivery_requests_driver_payment_money_valid', \
        'education_programs_price_from_money_valid')")"
if [ "$validated" != "3" ]; then
  echo "esperava 3 constraints da onda 30 validadas, veio $validated" >&2
  exit 1
fi
echo "3 constraints da onda 30 validadas"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (zeros, NULL nas colunas nullable e valores positivos).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212450000_validate_delivery_requests_education_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.delivery_requests (delivery_fee, driver_payment)
VALUES (0, NULL);
INSERT INTO public.delivery_requests (delivery_fee, driver_payment)
VALUES (12.50, 8);
INSERT INTO public.education_programs (price_from) VALUES (NULL);
INSERT INTO public.education_programs (price_from) VALUES (0);
INSERT INTO public.education_programs (price_from) VALUES (49.90);
SQL

echo "delivery requests education money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 31: CHECK de nao-negatividade do valor do ledger de
# billing (billing_transactions.amount_cents, 2026121248-49).
# A tabela nasceu da linhagem (sem guarda de ausencia) com
# CHECK de conjunto fechado em tipo/status, mas nenhuma no
# valor: negativo sempre passou. Inteiro nao tem NaN -- o
# buraco e so o sinal. A exclusao da onda 30 tratava a coluna
# como ingestao crua do provedor; a re-auditoria provou que o
# unico escritor vivo (log_billing_transaction via
# billing-webhook) grava valores do app, sempre >= 0 ou NULL.
# Ciclo: auditoria aponta o historico, VALIDATE falha com
# historico sujo, limpeza, VALIDATE fecha 1/1.

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.billing_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  amount_cents INTEGER
);
SQL

# Historico sujo: sem CHECK no valor, negativo sempre passou
# na escrita direta.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.billing_transactions (id, amount_cents)
VALUES ('99999999-9999-9999-9999-999999999980', -1500);
INSERT INTO public.billing_transactions (id, amount_cents)
VALUES ('99999999-9999-9999-9999-999999999981', -1);
SQL

echo "applying supabase/migrations/20261212480000_billing_transactions_amount_cents_non_negative.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212480000_billing_transactions_amount_cents_non_negative.sql

# Escrita nova invalida ja e recusada com a CHECK NOT VALID:
# negativo no valor.
for stmt in \
  "INSERT INTO public.billing_transactions (amount_cents) VALUES (-1)" \
  "INSERT INTO public.billing_transactions (amount_cents) VALUES (-99999)"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou escrita invalida na onda 31: $stmt" >&2
    exit 1
  fi
done

onda31_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-billing-transactions-money-constraints.sql)"
echo "$onda31_audit_output"
for expected in \
  'billing_transactions_amount_cents_non_negative|public.billing_transactions|2|'; do
  if ! grep -qF "$expected" <<<"$onda31_audit_output"; then
    echo "auditoria da onda 31 nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint e
# nao deixa nada meio-validado.
onda31_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212490000_validate_billing_transactions_money_constraints.sql \
     >"$onda31_validate_log" 2>&1; then
  echo "VALIDATE da onda 31 aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-billing-transactions-money-constraints.sql' "$onda31_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'billing_transactions_amount_cents_non_negative')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho da onda 31 deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 1/1 convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.billing_transactions SET amount_cents = 1500
 WHERE id = '99999999-9999-9999-9999-999999999980';
UPDATE public.billing_transactions SET amount_cents = NULL
 WHERE id = '99999999-9999-9999-9999-999999999981';
SQL
echo "applying supabase/migrations/20261212490000_validate_billing_transactions_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212490000_validate_billing_transactions_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'billing_transactions_amount_cents_non_negative')")"
if [ "$validated" != "1" ]; then
  echo "esperava 1 constraint da onda 31 validada, veio $validated" >&2
  exit 1
fi
echo "1 constraint da onda 31 validada"

# Reaplicar VALIDATE e no-op; escritas validas seguem passando
# (NULL do cancelamento, zero e valores positivos).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212490000_validate_billing_transactions_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.billing_transactions (amount_cents) VALUES (NULL);
INSERT INTO public.billing_transactions (amount_cents) VALUES (0);
INSERT INTO public.billing_transactions (amount_cents) VALUES (4990);
SQL

echo "billing transactions money check migrations postgres: OK"

# ------------------------------------------------------------------
# Onda 32: CHECK de validade do dinheiro embutido no
# snapshot de contrato (user_subscriptions.contract_snapshot
# -> catalog_item -> catalog_pricing_policy -> price_cents,
# 2026121250-51). A coluna de origem tem CHECK desde a
# onda 19, mas a copia dentro do JSONB nao tinha juiz:
# escrita direta gravava price_cents negativo, fracionario
# ou texto no registro imutavel do contrato. Ciclo:
# auditoria aponta o historico, VALIDATE falha com
# historico sujo, limpeza, VALIDATE fecha 1/1.
#
# O stub de user_subscriptions ja existe neste banco efemero:
# a secao da onda 19 o criou no formato (id, price_cents).
# Sem derrubar o stub anterior, o CREATE TABLE desta secao
# morre com 'relation "user_subscriptions" already exists'
# antes de aplicar as migrations 2026121250-51 (correcao da
# prova no CI, run 49072836077). O ciclo da onda 19 ja fechou
# na propria secao e nenhuma secao seguinte usa a tabela, por
# isso ela e recriada aqui no formato (id, contract_snapshot).

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
DROP TABLE IF EXISTS public.user_subscriptions;
CREATE TABLE public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_snapshot JSONB
);
SQL

# Historico sujo: sem CHECK no JSONB, o dinheiro embutido
# entrava em qualquer forma -- negativo em array (a forma
# real do embed um-para-muitos), fracionario em array e
# negativo em objeto.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.user_subscriptions (id, contract_snapshot)
VALUES ('99999999-9999-9999-9999-999999999982',
        '{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":[{"price_cents":-4990,"currency":"BRL","billing_period":"monthly"}]}}'::jsonb);
INSERT INTO public.user_subscriptions (id, contract_snapshot)
VALUES ('99999999-9999-9999-9999-999999999983',
        '{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":[{"price_cents":49.9,"currency":"BRL"}]}}'::jsonb);
INSERT INTO public.user_subscriptions (id, contract_snapshot)
VALUES ('99999999-9999-9999-9999-999999999984',
        '{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":{"price_cents":-1,"currency":"BRL"}}}'::jsonb);
SQL

echo "applying supabase/migrations/20261212500000_user_subscriptions_snapshot_price_cents_check.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212500000_user_subscriptions_snapshot_price_cents_check.sql

# Escrita nova invalida ja e recusada com a CHECK NOT
# VALID: negativo em array, fracionario em objeto e
# texto em array.
for stmt in \
  "INSERT INTO public.user_subscriptions (contract_snapshot) VALUES ('{\"catalog_item\":{\"catalog_pricing_policy\":[{\"price_cents\":-1}]}}'::jsonb)" \
  "INSERT INTO public.user_subscriptions (contract_snapshot) VALUES ('{\"catalog_item\":{\"catalog_pricing_policy\":{\"price_cents\":10.5}}}'::jsonb)" \
  "INSERT INTO public.user_subscriptions (contract_snapshot) VALUES ('{\"catalog_item\":{\"catalog_pricing_policy\":[{\"price_cents\":\"4990\"}]}}'::jsonb)"; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$stmt" >/dev/null 2>&1; then
    echo "CHECK NOT VALID aceitou escrita invalida na onda 32: $stmt" >&2
    exit 1
  fi
done

onda32_audit_output="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A \
  -f tools/supabase/audit-user-subscriptions-snapshot-money-constraints.sql)"
echo "$onda32_audit_output"
for expected in \
  'user_subscriptions_contract_snapshot_price_cents_valid|public.user_subscriptions|3|'; do
  if ! grep -qF "$expected" <<<"$onda32_audit_output"; then
    echo "auditoria da onda 32 nao apontou: $expected" >&2
    exit 1
  fi
done

# VALIDATE com historico sujo falha nomeando a constraint
# e nao deixa nada meio-validado.
onda32_validate_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
     -f supabase/migrations/20261212510000_validate_user_subscriptions_snapshot_money_constraints.sql \
     >"$onda32_validate_log" 2>&1; then
  echo "VALIDATE da onda 32 aceitou historico divergente" >&2
  exit 1
fi
grep -q 'audit-user-subscriptions-snapshot-money-constraints.sql' "$onda32_validate_log"
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'user_subscriptions_contract_snapshot_price_cents_valid')")"
if [ "$validated" != "0" ]; then
  echo "VALIDATE falho da onda 32 deixou $validated constraints validadas" >&2
  exit 1
fi

# Limpeza do historico e VALIDATE de verdade: 1/1
# convalidated.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public.user_subscriptions
   SET contract_snapshot = '{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":[{"price_cents":4990,"currency":"BRL","billing_period":"monthly"}]}}'::jsonb
 WHERE id = '99999999-9999-9999-9999-999999999982';
UPDATE public.user_subscriptions
   SET contract_snapshot = '{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":[{"price_cents":4990,"currency":"BRL"}]}}'::jsonb
 WHERE id = '99999999-9999-9999-9999-999999999983';
UPDATE public.user_subscriptions
   SET contract_snapshot = '{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":{"price_cents":0,"currency":"BRL"}}}'::jsonb
 WHERE id = '99999999-9999-9999-9999-999999999984';
SQL
echo "applying supabase/migrations/20261212510000_validate_user_subscriptions_snapshot_money_constraints.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212510000_validate_user_subscriptions_snapshot_money_constraints.sql
validated="$(psql "$DATABASE_URL" -t -A -c \
  "SELECT count(*) FROM pg_constraint c \
     JOIN pg_class t ON t.oid = c.conrelid \
     JOIN pg_namespace n ON n.oid = t.relnamespace \
    WHERE n.nspname = 'public' AND c.contype = 'c' AND c.convalidated \
      AND c.conname IN ( \
        'user_subscriptions_contract_snapshot_price_cents_valid')")"
if [ "$validated" != "1" ]; then
  echo "esperava 1 constraint da onda 32 validada, veio $validated" >&2
  exit 1
fi
echo "1 constraint da onda 32 validada"

# Reaplicar VALIDATE e no-op; escritas validas seguem
# passando (NULL, snapshot legado sem catalog_item,
# pricing vazio, zero e valores positivos nas duas
# formas).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261212510000_validate_user_subscriptions_snapshot_money_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.user_subscriptions (contract_snapshot) VALUES (NULL);
INSERT INTO public.user_subscriptions (contract_snapshot)
VALUES ('{"migrated_from":"gastronomy_subscriptions","original_plan_tier":"pro"}'::jsonb);
INSERT INTO public.user_subscriptions (contract_snapshot)
VALUES ('{"catalog_item":{"item_code":"base-free","catalog_pricing_policy":[]}}'::jsonb);
INSERT INTO public.user_subscriptions (contract_snapshot)
VALUES ('{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":[{"price_cents":0,"currency":"BRL"}]}}'::jsonb);
INSERT INTO public.user_subscriptions (contract_snapshot)
VALUES ('{"catalog_item":{"item_code":"base-pro","catalog_pricing_policy":[{"price_cents":4990,"currency":"BRL"}]}}'::jsonb);
SQL

echo "user subscriptions snapshot money check migrations postgres: OK"
echo "money check migrations postgres: OK"
