-- Auditoria historica da CHECK de dinheiro do snapshot
-- de contrato de assinaturas (somente leitura).
--
-- Contexto: a migration 20261212500000 criou a CHECK NOT
-- VALID user_subscriptions_contract_snapshot_price_cents_valid
-- sobre o dinheiro embutido em JSONB: todo price_cents em
-- contract_snapshot -> catalog_item ->
-- catalog_pricing_policy precisa ser numero inteiro
-- >= 0 (a coluna de origem tem CHECK desde a onda 19;
-- a copia no snapshot nao tinha juiz). NOT VALID protege
-- toda escrita nova, mas nao prova as linhas que ja
-- existiam. Antes de aplicar a migration 20261212510000
-- (VALIDATE CONSTRAINT), rode esta auditoria no banco
-- alvo (Supabase SQL editor ou psql) e corrija/limpe as
-- linhas apontadas -- valor historico e decisao de
-- dados do admin, por isso o saneamento do legado e
-- guiado por esta lista, nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade
-- de linhas historicas em violacao e ate 5 ids de
-- exemplo para a correcao. violations = 0 = seguro
-- validar.
-- Nenhum dado pessoal e lido: so ids.
-- A violacao e price_cents embutido que nao e numero
-- inteiro >= 0 (negativo, fracionario, texto ou nulo).
-- Snapshot NULL ou sem pricing (legado migrado) nao e
-- violacao: ausencia nunca vira valor inventado.

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'user_subscriptions_contract_snapshot_price_cents_valid' AS constraint_name,
         'public.user_subscriptions' AS table_name,
         count(*) FILTER (
           WHERE contract_snapshot IS NOT NULL
             AND (
               jsonb_path_exists(
                 contract_snapshot,
                 '$.catalog_item.catalog_pricing_policy[*].price_cents ? (@.type() != "number" || @ < 0 || @ != @.floor())'
               )
               OR jsonb_path_exists(
                 contract_snapshot,
                 '$.catalog_item.catalog_pricing_policy.price_cents ? (@.type() != "number" || @ < 0 || @ != @.floor())'
               )
             )
         ) AS violations,
         (array_agg(id::text)
            FILTER (
              WHERE contract_snapshot IS NOT NULL
                AND (
                  jsonb_path_exists(
                    contract_snapshot,
                    '$.catalog_item.catalog_pricing_policy[*].price_cents ? (@.type() != "number" || @ < 0 || @ != @.floor())'
                  )
                  OR jsonb_path_exists(
                    contract_snapshot,
                    '$.catalog_item.catalog_pricing_policy.price_cents ? (@.type() != "number" || @ < 0 || @ != @.floor())'
                  )
                )
            ))[1:5] AS sample_ids
  FROM public.user_subscriptions
) AS audit
ORDER BY table_name, constraint_name;
