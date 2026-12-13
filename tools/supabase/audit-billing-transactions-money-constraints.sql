-- Auditoria historica da CHECK de dinheiro do ledger de
-- billing (somente leitura).
--
-- Contexto: a migration 20261212480000 criou a CHECK NOT
-- VALID billing_transactions_amount_cents_non_negative
-- (amount_cents >= 0, NULL valido) na unica coluna inteira
-- de dinheiro da linhagem sem protecao de sinal. NOT VALID
-- protege toda escrita nova, mas nao prova as linhas que ja
-- existiam. Antes de aplicar a migration 20261212490000
-- (VALIDATE CONSTRAINT), rode esta auditoria no banco alvo
-- (Supabase SQL editor ou psql) e corrija/limpe as linhas
-- apontadas -- valor historico e decisao de dados do admin,
-- por isso o saneamento do legado e guiado por esta lista,
-- nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de
-- linhas historicas em violacao e ate 5 ids de exemplo para
-- a correcao. violations = 0 = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- A violacao e amount_cents negativo. NULL nao e violacao
-- (a propria CHECK aceita NULL: cancelamento nao tem valor).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'billing_transactions_amount_cents_non_negative' AS constraint_name,
         'public.billing_transactions' AS table_name,
         count(*) FILTER (WHERE amount_cents < 0) AS violations,
         (array_agg(id::text)
            FILTER (WHERE amount_cents < 0))[1:5] AS sample_ids
  FROM public.billing_transactions
) AS audit
ORDER BY table_name, constraint_name;
