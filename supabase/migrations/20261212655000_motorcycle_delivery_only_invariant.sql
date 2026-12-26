-- Moto so faz entrega; passageiro so viaja de carro.
--
-- Decisao de produto (2026-12-22): moto nunca transporta passageiro no
-- Achegue-se. Ate aqui `can_do_rides` era independente de `vehicle_type`:
-- um condutor cadastrado de moto com can_do_rides = true entrava no quadro
-- de disponiveis, recebia oferta e conseguia aceitar corrida.
--
-- Correcao na origem do dado, e nao em cada leitor: todas as funcoes que
-- decidem elegibilidade (mobility_list_driver_offers, accept_ride_atomic,
-- mobility_offer_driver_atomic, quadro de disponiveis e presenca) ja exigem
-- driver_data.can_do_rides = true. Com o invariante na tabela, nenhuma delas
-- precisa ser republicada e nenhuma funcao futura consegue esquecer a regra.
--
--   1. trigger BEFORE: veiculo que nao e carro derruba can_do_rides para
--      false. Cobre troca de veiculo por update_owned_driver_data e o
--      default TRUE da coluna no cadastro;
--   2. CHECK: ultima barreira. Condutor sem veiculo informado (bootstrap
--      administrativo) continua permitido, desde que nao esteja verificado
--      para levar passageiro.
--
-- Ordem: roda ANTES de 20261212660000, que cria CHECKs NOT VALID de
-- habilitacao. Linha antiga com habilitacao fora do formato e aceita ate o
-- primeiro UPDATE; se o UPDATE abaixo viesse depois, ela derrubaria esta
-- migration inteira (um caso medido em producao em 26/12/2026).
--
-- can_do_delivery nao muda: entrega pode ser feita de moto ou de carro.
-- Entregas em curso nao sao afetadas. Reversao: remover trigger, funcao e
-- constraint; os can_do_rides derrubados exigem revisao manual, de proposito.

CREATE OR REPLACE FUNCTION private.mobility_enforce_passenger_vehicle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
  IF NEW.can_do_rides IS NOT FALSE
     AND NEW.vehicle_type IS NOT NULL
     AND NEW.vehicle_type <> 'car' THEN
    NEW.can_do_rides := false;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.mobility_enforce_passenger_vehicle()
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION private.mobility_enforce_passenger_vehicle() IS
  'Passenger rides are car-only. Any other vehicle_type forces can_do_rides = false; delivery capability is untouched.';

-- O nome comeca com "zz_" para rodar depois dos demais triggers BEFORE da
-- tabela (o Postgres dispara em ordem alfabetica).
DROP TRIGGER IF EXISTS zz_mobility_enforce_passenger_vehicle ON public.driver_data;
CREATE TRIGGER zz_mobility_enforce_passenger_vehicle
  BEFORE INSERT OR UPDATE ON public.driver_data
  FOR EACH ROW
  EXECUTE FUNCTION private.mobility_enforce_passenger_vehicle();

-- Linhas existentes: sem isto a constraint barraria qualquer UPDATE futuro
-- nelas (inclusive de avaliacao), mesmo sendo NOT VALID.
UPDATE public.driver_data
SET can_do_rides = false
WHERE can_do_rides IS NOT FALSE
  AND (
    (vehicle_type IS NOT NULL AND vehicle_type <> 'car')
    OR (vehicle_type IS NULL AND is_verified IS TRUE)
  );

ALTER TABLE public.driver_data
  DROP CONSTRAINT IF EXISTS driver_data_passenger_rides_car_only;
ALTER TABLE public.driver_data
  ADD CONSTRAINT driver_data_passenger_rides_car_only
    CHECK (
      can_do_rides IS FALSE
      OR vehicle_type IS NOT DISTINCT FROM 'car'
      OR (vehicle_type IS NULL AND is_verified IS NOT TRUE)
    );
