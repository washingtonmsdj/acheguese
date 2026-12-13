-- Auditoria historica das CHECKs de dinheiro das entregas
-- legadas (delivery_requests) e do preco inicial dos programas
-- de educacao (somente leitura).
--
-- Contexto: a migration 20261212440000 criou 3 CHECKs NOT
-- VALID de dinheiro valido (>= 0 e anti-NaN) em
-- delivery_requests.delivery_fee/driver_payment (a tabela nao
-- tinha CHECK nenhuma) e education_programs.price_from (a
-- CHECK >= 0 da lane de educacao nao barra NaN). NOT VALID
-- protege toda escrita nova, mas nao prova as linhas que ja
-- existiam. Antes de aplicar a migration 20261212450000
-- (VALIDATE CONSTRAINT), rode esta auditoria no banco alvo
-- (Supabase SQL editor ou psql) e corrija/limpe as linhas
-- apontadas -- valor historico e decisao de dados do admin,
-- por isso o saneamento do legado e guiado por esta lista,
-- nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de
-- linhas historicas em violacao e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- No Postgres numeric, NaN = NaN e verdadeiro (caso especial),
-- e assim que a auditoria enxerga o valor que as CHECKs >= 0
-- nao viam. A violacao e NaN ou negativo. Nas colunas
-- nullable, NULL nao e violacao (a propria CHECK aceita NULL).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'delivery_requests_delivery_fee_money_valid' AS constraint_name,
         'public.delivery_requests' AS table_name,
         count(*) FILTER (WHERE delivery_fee = 'NaN'::numeric
                             OR delivery_fee < 0) AS violations,
         (array_agg(id::text)
            FILTER (WHERE delivery_fee = 'NaN'::numeric
                       OR delivery_fee < 0))[1:5] AS sample_ids
  FROM public.delivery_requests
  UNION ALL
  SELECT 'delivery_requests_driver_payment_money_valid',
         'public.delivery_requests',
         count(*) FILTER (WHERE driver_payment = 'NaN'::numeric
                             OR driver_payment < 0),
         (array_agg(id::text)
            FILTER (WHERE driver_payment = 'NaN'::numeric
                       OR driver_payment < 0))[1:5]
  FROM public.delivery_requests
  UNION ALL
  SELECT 'education_programs_price_from_money_valid',
         'public.education_programs',
         count(*) FILTER (WHERE price_from = 'NaN'::numeric
                             OR price_from < 0),
         (array_agg(id::text)
            FILTER (WHERE price_from = 'NaN'::numeric
                       OR price_from < 0))[1:5]
  FROM public.education_programs
) AS audit
ORDER BY table_name, constraint_name;
