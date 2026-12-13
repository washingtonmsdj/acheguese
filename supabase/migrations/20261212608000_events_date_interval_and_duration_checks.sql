-- Onda eventos 8: intervalo de datas e duração de eventos validados no banco.
--
-- Até aqui `events` tinha CHECK de preço/capacidade (base + G6), mas nada
-- impedia `end_date < date` nem `duration_minutes <= 0`: o serviço gravava
-- direto e o mapper de leitura tratava o fim inválido como nulo, então um
-- evento "em andamento" podia nascer já encerrado ou sem fim legível.
-- NOT VALID protege as escritas novas sem travar em linhas históricas
-- sujas; a auditoria/VALIDATE posterior fecha o ciclo (padrão das CHECKs
-- financeiras de delivery).

ALTER TABLE public.events
  ADD CONSTRAINT events_end_date_not_before_start
    CHECK (end_date IS NULL OR end_date >= date) NOT VALID;

ALTER TABLE public.events
  ADD CONSTRAINT events_duration_minutes_positive
    CHECK (duration_minutes IS NULL OR duration_minutes > 0) NOT VALID;

COMMENT ON CONSTRAINT events_end_date_not_before_start ON public.events
  IS 'Evento nao pode terminar antes de comecar (intervalo validado tambem no EventMutationService).';

COMMENT ON CONSTRAINT events_duration_minutes_positive ON public.events
  IS 'Duracao do evento, quando informada, deve ser positiva.';
