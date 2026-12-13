-- Onda classificados 8: faixa/modo salarial e quantidade de vagas no banco.
--
-- Ate aqui a coerencia salario x modo vivia so no cliente
-- (assertValidVagaWrite/mergeVagaSalaryWrite, ondas 6-7): faixa invertida
-- (salario_min > salario_max), "fixed"/"range" sem salario gravado,
-- "a_combinar" com salario gravado, salario negativo e quantidade
-- zero/negativa so eram recusados se a escrita passasse pelo servico.
-- Qualquer outro escritor (RPC, admin direto, importacao) gravava o dado
-- sujo, e a corrida leitura->escrita do update parcial tambem escapava.
-- NOT VALID protege as escritas novas sem travar em linhas historicas
-- sujas; a auditoria/VALIDATE posterior fecha o ciclo (padrao das CHECKs
-- financeiras de delivery e das CHECKs de intervalo de eventos).

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_salario_valores_validos
    CHECK (
      (salario_min IS NULL OR salario_min >= 0)
      AND (salario_max IS NULL OR salario_max >= 0)
    ) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_salario_faixa_coerente
    CHECK (salario_min IS NULL OR salario_max IS NULL OR salario_min <= salario_max) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_salario_modo_coerente
    CHECK (
      salary_mode IS NULL
      OR (salary_mode = 'a_combinar' AND salario_min IS NULL AND salario_max IS NULL)
      OR (salary_mode = 'fixed' AND salario_min IS NOT NULL
          AND (salario_max IS NULL OR salario_max = salario_min))
      OR (salary_mode = 'range' AND salario_min IS NOT NULL AND salario_max IS NOT NULL)
    ) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_quantidade_positiva
    CHECK (vagas_quantidade IS NULL OR vagas_quantidade >= 1) NOT VALID;

COMMENT ON CONSTRAINT vagas_salario_valores_validos ON public.vagas
  IS 'Salario da vaga, quando informado, nao pode ser negativo (espelha assertValidVagaWrite).';

COMMENT ON CONSTRAINT vagas_salario_faixa_coerente ON public.vagas
  IS 'Faixa salarial da vaga nao pode ser invertida (minimo maior que maximo).';

COMMENT ON CONSTRAINT vagas_salario_modo_coerente ON public.vagas
  IS 'Modo salarial coerente com o salario gravado: a_combinar sem salario, fixed exige salario, range exige minimo e maximo.';

COMMENT ON CONSTRAINT vagas_quantidade_positiva ON public.vagas
  IS 'Quantidade de vagas, quando informada, deve ser pelo menos 1.';
