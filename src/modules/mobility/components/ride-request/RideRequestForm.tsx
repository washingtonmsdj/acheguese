/**
 * Pedido de corrida: o trajeto em cima e os ajustes em linhas discretas.
 *
 * Os ajustes já vêm preenchidos; quem está com pressa só informa o destino.
 * Entregas pertencem ao fluxo Motoboy, e o preço é sempre emitido pelo
 * servidor depois que os endereços existem.
 *
 * @module mobility/components/ride-request/RideRequestForm
 */
import React, { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { AddressService } from '@/core/address/services/AddressService';
import { geocodingService } from '@/core/maps/services/MapGeocodingAdapter';
import {
  getRideScheduleWindow,
  resolveDepartureTimeIso,
  toLocalDateTimeInputValue,
} from '@/core/mobility/utils/departureTime';
import { TripOptionRow, TripPath } from '@/modules/mobility/components/identity';
import type { GeolocationCoordinates } from '@/modules/mobility/hooks/useGeolocation';
import type { CreateRideRequestData } from '@/modules/mobility/hooks/useMobilidade';
import { useRideRequestForm } from '@/modules/mobility/hooks/useRideRequestForm';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { getPaymentMethodLabel, PAYMENT_METHOD } from '@/shared/types/constants';
import { cn } from '@/shared/utils/cn';
import { getFriendlyErrorMessage } from '@/shared/utils/friendlyError';
import { logger } from '@/shared/utils/logger';
import { BoardingPointsPanel, type BoardingPoint } from '../BoardingPointsPanel';
import { AddressInput } from './AddressInput';

type OptionKey = 'modo' | 'quando' | 'pagamento' | 'condutor' | 'recado';

export interface RideRequestFormProps {
  /** Devolver `false` mantém o pedido preenchido (a pessoa quis mudar algo). */
  onSubmit: (data: CreateRideRequestData) => void | boolean | Promise<void | boolean>;
  className?: string;
}

const EMPTY_ADDRESS = {
  text: '',
  coords: null,
  locationId: '',
  isValid: false,
  isLoading: false,
} as const;

const PAYMENT_OPTIONS = [
  PAYMENT_METHOD.PIX,
  PAYMENT_METHOD.DINHEIRO,
  PAYMENT_METHOD.CARTAO,
] as const;

const OBSERVATION_MAX_LENGTH = 200;

function formatScheduled(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Escolher';
  const day = date.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}

function Choice({
  selected,
  onSelect,
  title,
  description,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'min-h-12 w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors',
        selected ? 'border-primary bg-accent' : 'border-border hover:bg-muted',
      )}
    >
      <span className="block text-base font-medium text-foreground">{title}</span>
      {description ? (
        <span className="block text-sm text-muted-foreground">{description}</span>
      ) : null}
    </button>
  );
}

export const RideRequestForm = memo<RideRequestFormProps>(function RideRequestForm({
  onSubmit,
  className,
}) {
  const { state, actions, validation } = useRideRequestForm();
  // `isSubmitting` só trava o botão depois do render: sem esta guarda, dois
  // toques no mesmo instante criariam dois pedidos.
  const submittingRef = useRef(false);
  const addressService = useMemo(() => new AddressService(), []);
  const formId = useId();
  const originId = `${formId}-origem`;
  const destinationId = `${formId}-destino`;
  const [openOption, setOpenOption] = useState<OptionKey | null>(null);
  const [showBoardingPoints, setShowBoardingPoints] = useState(false);
  const [resolvingPoint, setResolvingPoint] = useState(false);
  const [originKey, setOriginKey] = useState(0);

  const optionProps = (option: OptionKey) => ({
    id: `${formId}-${option}`,
    expanded: openOption === option,
    onToggle: () =>
      setOpenOption((current) => (current === option ? null : option)),
  });

  const createAddress = useCallback(
    async (
      locationId: string,
      street: string,
      coords: GeolocationCoordinates,
    ): Promise<string> => {
      const hasText = street.trim().length > 0;
      const address = await addressService.createAddress({
        location_id: locationId,
        street: hasText ? street : null,
        address_type: hasText ? 'approximate' : 'gps_only',
        latitude: coords.latitude,
        longitude: coords.longitude,
        geocoding_source: 'gps',
      });
      return address.id;
    },
    [addressService],
  );

  /**
   * O ponto de embarque tem endereço, não coordenada. Sem localizar o ponto, o
   * pedido sairia com o nome dele e a posição do GPS da pessoa: o motorista
   * iria para outro lugar.
   */
  const handleBoardingPoint = async (point: BoardingPoint) => {
    setResolvingPoint(true);
    try {
      const results = await geocodingService.geocode(point.address);
      const match = results.find((result) => result.locationId);
      if (!match?.locationId) {
        toast.error('Não achamos esse ponto no mapa. Escolha outro ou digite o endereço.');
        return;
      }
      actions.setBoardingPoint(point);
      actions.setOrigin({
        text: `${point.name} - ${point.address}`,
        coords: { latitude: match.latitude, longitude: match.longitude, accuracy: 0 },
        locationId: match.locationId,
        isValid: true,
        isLoading: false,
      });
      setShowBoardingPoints(false);
    } catch (error) {
      logger.error('RideRequestForm.handleBoardingPoint', error as Error);
      toast.error('Não deu para localizar o ponto agora. Tente de novo.');
    } finally {
      setResolvingPoint(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;

    if (!validation.canSubmit || !state.origin.coords || !state.destination.coords) {
      if (!state.origin.isValid) document.getElementById(originId)?.focus();
      else if (!state.destination.isValid) {
        document.getElementById(destinationId)?.focus();
      } else if (state.type === 'agendada') setOpenOption('quando');
      else if (state.type === 'carona_compartilhada') setOpenOption('modo');
      toast.error(validation.errors[0] || 'Falta completar o pedido');
      return;
    }

    const { origin, destination } = state;
    const originCoords = state.origin.coords;
    const destinationCoords = state.destination.coords;
    submittingRef.current = true;
    actions.setSubmitting(true);

    try {
      const [pickupAddressId, dropoffAddressId] = await Promise.all([
        createAddress(origin.locationId, origin.text, originCoords),
        createAddress(destination.locationId, destination.text, destinationCoords),
      ]);

      const observation = [
        state.observation.trim(),
        state.trustPreference === 'vizinho' ? '[Preferência: Vizinho do Bairro]' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const result = await onSubmit({
        origin: origin.text,
        destination: destination.text,
        departure_time: resolveDepartureTimeIso(
          state.type === 'agendada',
          state.departureTime,
        ),
        type: state.type,
        payment_method: state.paymentMethod,
        observation: observation || undefined,
        available_seats:
          state.type === 'carona_compartilhada' ? state.seats : undefined,
        origin_lat: originCoords.latitude,
        origin_lng: originCoords.longitude,
        destination_lat: destinationCoords.latitude,
        destination_lng: destinationCoords.longitude,
        search_radius_km: 5,
        pickup_address_id: pickupAddressId,
        dropoff_address_id: dropoffAddressId,
        pickup_location_id: origin.locationId,
        dropoff_location_id: destination.locationId,
      });

      if (result !== false) actions.reset();
    } catch (error: unknown) {
      logger.error('RideRequestForm.handleSubmit', error);
      toast.error(
        getFriendlyErrorMessage(error, 'Não deu para pedir a corrida. Tente de novo.'),
      );
    } finally {
      submittingRef.current = false;
      actions.setSubmitting(false);
    }
  };

  const isShared = state.type === 'carona_compartilhada';
  const isScheduled = state.type === 'agendada';
  const scheduleWindow = getRideScheduleWindow();

  return (
    <form onSubmit={handleSubmit} className={cn('space-y-4', className)} noValidate>
      <div>
        <TripPath complete={state.origin.isValid && state.destination.isValid}>
          {state.selectedBoardingPoint ? (
            <div>
              <p className="text-sm text-muted-foreground">Saindo de</p>
              <button
                type="button"
                className="block w-full truncate text-left text-base font-medium text-foreground"
                onClick={() => setShowBoardingPoints(true)}
              >
                {state.selectedBoardingPoint.name}
              </button>
            </div>
          ) : null}
          {/* Fica montado para não perder o texto nem refazer o GPS. */}
          <AddressInput
            key={originKey}
            id={originId}
            className={state.selectedBoardingPoint ? 'hidden' : undefined}
            plain
            label="Saindo de"
            placeholder="Rua, número e bairro"
            showGPS
            autoCaptureGPS={originKey === 0}
            onValidated={(result) => {
              actions.setBoardingPoint(null);
              actions.setOrigin({
                text: result.text,
                coords: result.coords,
                locationId: result.locationId,
                isValid: true,
                isLoading: false,
              });
            }}
            onInvalidated={() => {
              actions.setBoardingPoint(null);
              actions.setOrigin(EMPTY_ADDRESS);
            }}
          />
          <AddressInput
            id={destinationId}
            plain
            label="Indo para"
            placeholder="Rua, número e bairro"
            showGPS={false}
            onValidated={(result) =>
              actions.setDestination({
                text: result.text,
                coords: result.coords,
                locationId: result.locationId,
                isValid: true,
                isLoading: false,
              })
            }
            onInvalidated={() => actions.setDestination(EMPTY_ADDRESS)}
          />
        </TripPath>
        <button
          type="button"
          className="mt-1 min-h-11 text-[0.9375rem] font-medium text-primary"
          aria-expanded={showBoardingPoints}
          disabled={resolvingPoint}
          onClick={() => setShowBoardingPoints((current) => !current)}
        >
          {resolvingPoint
            ? 'Localizando o ponto...'
            : showBoardingPoints
              ? 'Fechar pontos de embarque'
              : 'Sair de um ponto de embarque'}
        </button>
        {showBoardingPoints ? (
          <div className="space-y-2">
            {state.selectedBoardingPoint ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl"
                onClick={() => {
                  // O endereço digitado antes não volta sozinho: a posição
                  // guardada é a do ponto, então a saída é informada de novo.
                  actions.setBoardingPoint(null);
                  actions.setOrigin(EMPTY_ADDRESS);
                  setOriginKey((current) => current + 1);
                  setShowBoardingPoints(false);
                }}
              >
                Digitar um endereço
              </Button>
            ) : null}
            <BoardingPointsPanel
              selectable
              selectedId={state.selectedBoardingPoint?.id}
              onSelect={(point: BoardingPoint) => void handleBoardingPoint(point)}
            />
          </div>
        ) : null}
      </div>

      <div className="border-b border-border">
        <TripOptionRow label="Quando" value={isScheduled ? formatScheduled(state.departureTime) : 'Agora'} {...optionProps('quando')}>
          <div role="radiogroup" aria-label="Quando" className="space-y-2">
            <Choice
              title="Agora"
              selected={!isScheduled}
              onSelect={() => {
                if (isScheduled) actions.setRideType('viagem');
                setOpenOption(null);
              }}
            />
            <Choice
              title="Agendar"
              description="De 2 horas até 7 dias à frente."
              selected={isScheduled}
              onSelect={() => actions.setRideType('agendada')}
            />
            {isScheduled ? (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor={`${formId}-horario`}>Dia e hora</Label>
                <Input
                  id={`${formId}-horario`}
                  type="datetime-local"
                  min={toLocalDateTimeInputValue(scheduleWindow.min)}
                  max={toLocalDateTimeInputValue(scheduleWindow.max)}
                  value={state.departureTime}
                  onChange={(event) => actions.setDepartureTime(event.target.value)}
                  className="h-12 text-base"
                />
              </div>
            ) : null}
          </div>
        </TripOptionRow>
        <TripOptionRow label="Viagem" value={isShared ? 'Dividida' : 'Só minha'} {...optionProps('modo')}>
          <div role="radiogroup" aria-label="Tipo de corrida" className="space-y-2">
            <Choice
              title="Ir de carro"
              description="O carro só para você e quem estiver junto."
              selected={!isShared}
              onSelect={() => {
                if (isShared) actions.setRideType('viagem');
                setOpenOption(null);
              }}
            />
            <Choice
              title="Dividir a viagem"
              description="Outras pessoas podem ir no mesmo carro."
              selected={isShared}
              onSelect={() => actions.setRideType('carona_compartilhada')}
            />
            {isShared ? (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor={`${formId}-vagas`}>Lugares para dividir</Label>
                <Input
                  id={`${formId}-vagas`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={4}
                  value={state.seats || ''}
                  onChange={(event) => actions.setSeats(Number(event.target.value))}
                  className="h-12 text-base"
                />
              </div>
            ) : null}
          </div>
        </TripOptionRow>
        <TripOptionRow label="Motorista" value={state.trustPreference === 'vizinho' ? 'De preferência, vizinho' : 'Verificado'} {...optionProps('condutor')}>
          <div role="radiogroup" aria-label="Condutor" className="space-y-2">
            <Choice
              title="Condutor verificado"
              description="Todos têm documento e carteira conferidos."
              selected={state.trustPreference === 'verificado'}
              onSelect={() => {
                actions.setTrustPreference('verificado');
                setOpenOption(null);
              }}
            />
            <Choice
              title="De preferência, um vizinho"
              description="Seu pedido vai com esse aviso. Pode vir alguém de outro bairro."
              selected={state.trustPreference === 'vizinho'}
              onSelect={() => {
                actions.setTrustPreference('vizinho');
                setOpenOption(null);
              }}
            />
          </div>
        </TripOptionRow>
        <TripOptionRow label="Pagamento" value={getPaymentMethodLabel(state.paymentMethod) ?? state.paymentMethod} {...optionProps('pagamento')}>
          <div role="radiogroup" aria-label="Pagamento" className="space-y-2">
            {PAYMENT_OPTIONS.map((method) => (
              <Choice
                key={method}
                title={getPaymentMethodLabel(method) ?? method}
                selected={state.paymentMethod === method}
                onSelect={() => {
                  actions.setPaymentMethod(method);
                  setOpenOption(null);
                }}
              />
            ))}
          </div>
        </TripOptionRow>
        <TripOptionRow label="Recado" value={state.observation.trim() || 'Nenhum'} {...optionProps('recado')}>
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-recado`}>Recado para quem vai dirigir</Label>
            <Textarea
              id={`${formId}-recado`}
              rows={2}
              maxLength={OBSERVATION_MAX_LENGTH}
              placeholder="Ex.: estou com carrinho de bebê"
              value={state.observation}
              onChange={(event) => actions.setObservation(event.target.value)}
              className="text-base"
            />
            <p className="text-sm text-muted-foreground">
              Não escreva telefone nem documento aqui.
            </p>
          </div>
        </TripOptionRow>
      </div>

      <div className="sticky bottom-0 bg-card pb-1 pt-2">
        <Button
          type="submit"
          disabled={state.isSubmitting}
          className="h-12 w-full rounded-xl text-base font-semibold"
        >
          {state.isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Calculando o valor...
            </>
          ) : (
            'Ver o valor'
          )}
        </Button>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Você vê o preço antes de pedir.
        </p>
      </div>
    </form>
  );
});

RideRequestForm.displayName = 'RideRequestForm';
