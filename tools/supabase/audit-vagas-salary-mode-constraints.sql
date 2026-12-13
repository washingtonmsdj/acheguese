-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE das
-- CHECKs salariais de modo/faixa da onda 8 de classificados (migration
-- 20261212200000, VALIDATE na migration 20261212250000). Uma linha por
-- constraint: quantas linhas violam e ate 5 ids de exemplo. Os predicados
-- sao a NEGACAO exata de cada CHECK. Nao altera nada: corrigir salario
-- legado e decisao de dados do admin/dono da vaga.
SELECT 'vagas_salario_valores_validos' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE salario_min < 0 OR salario_max < 0 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE salario_min < 0 OR salario_max < 0
UNION ALL
SELECT 'vagas_salario_faixa_coerente',
       count(*),
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE salario_min > salario_max LIMIT 5) e)
FROM public.vagas WHERE salario_min > salario_max
UNION ALL
SELECT 'vagas_salario_modo_coerente',
       count(*),
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE NOT (
          salary_mode IS NULL
          OR (salary_mode = 'a_combinar' AND salario_min IS NULL AND salario_max IS NULL)
          OR (salary_mode = 'fixed' AND salario_min IS NOT NULL
              AND (salario_max IS NULL OR salario_max = salario_min))
          OR (salary_mode = 'range' AND salario_min IS NOT NULL AND salario_max IS NOT NULL)
        ) LIMIT 5) e)
FROM public.vagas WHERE NOT (
  salary_mode IS NULL
  OR (salary_mode = 'a_combinar' AND salario_min IS NULL AND salario_max IS NULL)
  OR (salary_mode = 'fixed' AND salario_min IS NOT NULL
      AND (salario_max IS NULL OR salario_max = salario_min))
  OR (salary_mode = 'range' AND salario_min IS NOT NULL AND salario_max IS NOT NULL)
);
