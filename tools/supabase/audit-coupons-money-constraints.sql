-- Auditoria historica das CHECKs de desconto/contagem de coupons
-- (somente leitura).
--
-- Contexto: a migration 20261212230000 criou 4 CHECKs NOT VALID em
-- public.coupons (usos/max_usos nao negativos, usos dentro do
-- maximo e desconto valido pro tipo). NOT VALID protege toda
-- escrita nova, mas nao prova as linhas que ja existiam. Antes de
-- aplicar a migration 20261212240000 (VALIDATE CONSTRAINT), rode
-- esta auditoria no banco alvo (Supabase SQL editor ou psql) e
-- corrija/limpe as linhas apontadas -- desconto e limite de cupom
-- sao decisao de dados do admin, por isso o saneamento do legado e
-- guiado por esta lista, nao automatico.
--
-- Pre-condicao honesta: a tabela coupons nao nasceu da linhagem de
-- migrations; se ela nao existir neste banco, esta auditoria falha
-- com "relation does not exist" -- e esse o sinal de que o ambiente
-- nao tem a tabela (cria-la e decisao separada do admin).
--
-- Resultado: uma linha por constraint, com a quantidade de linhas
-- historicas que violam a regra e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids e valores da regra.
-- Os predicados espelham as CHECKs (NULL em coluna nullable nao
-- viola, igual a CHECK; max_usos = 0 e tratado como sem limite).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'coupons_usos_non_negative' AS constraint_name,
         'public.coupons' AS table_name,
         count(*) FILTER (WHERE usos < 0) AS violations,
         (array_agg(id::text)
            FILTER (WHERE usos < 0))[1:5] AS sample_ids
  FROM public.coupons
  UNION ALL
  SELECT 'coupons_max_usos_non_negative',
         'public.coupons',
         count(*) FILTER (WHERE max_usos < 0),
         (array_agg(id::text)
            FILTER (WHERE max_usos < 0))[1:5]
  FROM public.coupons
  UNION ALL
  SELECT 'coupons_usos_within_max',
         'public.coupons',
         count(*) FILTER (
           WHERE max_usos IS NOT NULL AND max_usos <> 0
             AND usos IS NOT NULL AND usos > max_usos),
         (array_agg(id::text)
            FILTER (
              WHERE max_usos IS NOT NULL AND max_usos <> 0
                AND usos IS NOT NULL AND usos > max_usos))[1:5]
  FROM public.coupons
  UNION ALL
  SELECT 'coupons_discount_valid_for_type',
         'public.coupons',
         count(*) FILTER (
           WHERE tipo IS NOT NULL
             AND lower(btrim(tipo)) IN ('porcentagem', 'valor')
             AND NOT (
               replace(
                 regexp_replace(
                   regexp_replace(btrim(desconto), '%\s*$', ''),
                   '^[Rr]\$\s*', ''),
                 ',', '.')
                 ~ '^\d+(\.\d{1,2})?$'
               AND replace(
                 regexp_replace(
                   regexp_replace(btrim(desconto), '%\s*$', ''),
                   '^[Rr]\$\s*', ''),
                 ',', '.')::numeric > 0
               AND (
                 lower(btrim(tipo)) <> 'porcentagem'
                 OR replace(
                   regexp_replace(
                     regexp_replace(btrim(desconto), '%\s*$', ''),
                     '^[Rr]\$\s*', ''),
                   ',', '.')::numeric <= 100
               )
             )),
         (array_agg(id::text)
            FILTER (
              WHERE tipo IS NOT NULL
                AND lower(btrim(tipo)) IN ('porcentagem', 'valor')
                AND NOT (
                  replace(
                    regexp_replace(
                      regexp_replace(btrim(desconto), '%\s*$', ''),
                      '^[Rr]\$\s*', ''),
                    ',', '.')
                    ~ '^\d+(\.\d{1,2})?$'
                  AND replace(
                    regexp_replace(
                      regexp_replace(btrim(desconto), '%\s*$', ''),
                      '^[Rr]\$\s*', ''),
                    ',', '.')::numeric > 0
                  AND (
                    lower(btrim(tipo)) <> 'porcentagem'
                    OR replace(
                      regexp_replace(
                        regexp_replace(btrim(desconto), '%\s*$', ''),
                        '^[Rr]\$\s*', ''),
                      ',', '.')::numeric <= 100
                  )
                )))[1:5]
  FROM public.coupons
) AS audit;
