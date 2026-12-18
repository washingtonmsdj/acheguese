/**
 * PassengerSearchStatus - Componente para passageiro acompanhar busca
 *
 * Demonstra uso do hook useRideSearch para acompanhar busca em tempo real.
 *
 * Honestidade de estado (onda 345B): sem status provado da corrida atual
 * o painel declara carregamento/indisponibilidade — nunca some da tela,
 * nunca exibe o status de outra corrida e nunca inventa progresso.
 */

import { useRef } from 'react';
import { Card, CardContent } from '@/shared/components/ui/card';
import {
  useRideSearch,
  type RideSearchStatus,
} from '../hooks/useRideSearch';
import { Loader2, CheckCircle, XCircle, User, HelpCircle, AlertTriangle } from 'lucide-react';
import { useToast } from '@/shared/components/ui/use-toast';

interface PassengerSearchStatusProps {
  rideId: string;
  onStatusChange?: (status: RideSearchStatus) => void;
}

const KNOWN_STATUSES: ReadonlySet<string> = new Set([
  'searching',
  'driver_found',
  'driver_accepted',
  'in_progress',
  'completed',
  'expired',
  'cancelled',
  'failed',
  // 'unknown' (onda 321B): estado não provado declarado pelo hook.
  'unknown',
]);

export function PassengerSearchStatus({
  rideId,
  onStatusChange,
}: PassengerSearchStatusProps) {
  const { toast } = useToast();
  const normalizedRideId = typeof rideId === 'string' ? rideId.trim() : '';
  // Toast terminal uma vez por corrida+status: a carga inicial e o realtime
  // podem entregar o mesmo status e não podem duplicar o aviso.
  const toastedRef = useRef<Set<string>>(new Set());

  const { searchStatus, isSearching } = useRideSearch({
    rideId: normalizedRideId,
    enabled: normalizedRideId.length > 0,
    onStatusChange: (status) => {
      // Callback tardio de outra corrida não avisa nem propaga para a página.
      if (!status || status.rideId !== normalizedRideId) return;

      const toastKey = `${status.rideId}:${status.status}`;
      if (!toastedRef.current.has(toastKey)) {
        toastedRef.current.add(toastKey);
        if (status.status === 'driver_accepted') {
          toast({
            title: 'Motorista confirmado!',
            description: 'Seu motorista está a caminho',
          });
        } else if (status.status === 'expired') {
          toast({
            title: 'Busca expirada',
            description: 'Não encontramos motorista disponível',
            variant: 'destructive',
          });
        } else if (status.status === 'failed') {
          toast({
            title: 'Corrida encerrada',
            description: 'A corrida foi encerrada por uma falha operacional',
            variant: 'destructive',
          });
        }
      }

      onStatusChange?.(status);
    },
  });

  if (!normalizedRideId) {
    return (
      <StatusShell colorClass="border-gray-300">
        <HelpCircle className="h-8 w-8 text-muted-foreground" />
        <div>
          <h3 className="text-lg font-semibold mb-1">Corrida não identificada</h3>
          <p className="text-sm text-muted-foreground">
            Não foi possível identificar a corrida para acompanhar a busca.
          </p>
        </div>
      </StatusShell>
    );
  }

  // Sem status, ou status de outra corrida (troca de rideId com resposta
  // tardia): estado desconhecido declarado, nunca o fato da corrida anterior.
  if (!searchStatus || searchStatus.rideId !== normalizedRideId) {
    return (
      <StatusShell colorClass="border-gray-300">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <div>
          <h3 className="text-lg font-semibold mb-1">Carregando status da busca</h3>
          <p className="text-sm text-muted-foreground">
            Aguardando a confirmação do estado atual da corrida.
          </p>
        </div>
      </StatusShell>
    );
  }

  const known = KNOWN_STATUSES.has(searchStatus.status);
  const message =
    typeof searchStatus.message === 'string' && searchStatus.message.trim()
      ? searchStatus.message
      : known
        ? 'Atualização de status recebida.'
        : 'Recebemos um estado que não conseguimos interpretar. Aguarde uma nova atualização.';

  return (
    <StatusShell colorClass={getStatusColor(searchStatus.status)}>
      {getIcon(searchStatus.status)}
      <div>
        <h3 className="text-lg font-semibold mb-1">
          {getStatusTitle(searchStatus.status)}
        </h3>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>

      {isSearching && known && (
        <div
          role="progressbar"
          aria-label="Busca em andamento"
          className="w-full bg-gray-200 rounded-full h-2 overflow-hidden"
        >
          {/* Indeterminado: nenhum percentual é conhecido, nenhum é exibido. */}
          <div className="bg-primary h-full w-full animate-pulse" />
        </div>
      )}
    </StatusShell>
  );
}

function StatusShell({
  colorClass,
  children,
}: {
  colorClass: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={`w-full max-w-md ${colorClass} border-2`}>
      <CardContent className="pt-6">
        <div className="flex flex-col items-center gap-4 text-center">{children}</div>
      </CardContent>
    </Card>
  );
}

function getIcon(status: RideSearchStatus['status']) {
  if ((status as string) === 'unknown') {
    return <AlertTriangle className="h-8 w-8 text-amber-600" />;
  }
  switch (status) {
    case 'searching':
      return <Loader2 className="h-8 w-8 animate-spin text-primary" />;
    case 'driver_found':
      return <User className="h-8 w-8 text-blue-600" />;
    case 'driver_accepted':
    case 'in_progress':
    case 'completed':
      return <CheckCircle className="h-8 w-8 text-green-600" />;
    case 'expired':
    case 'cancelled':
    case 'failed':
      return <XCircle className="h-8 w-8 text-red-600" />;
    default:
      return <HelpCircle className="h-8 w-8 text-muted-foreground" />;
  }
}

function getStatusColor(status: RideSearchStatus['status']): string {
  if ((status as string) === 'unknown') return 'border-amber-600';
  switch (status) {
    case 'searching':
      return 'border-primary';
    case 'driver_found':
      return 'border-blue-600';
    case 'driver_accepted':
    case 'in_progress':
    case 'completed':
      return 'border-green-600';
    case 'expired':
    case 'cancelled':
    case 'failed':
      return 'border-red-600';
    default:
      return 'border-gray-300';
  }
}

function getStatusTitle(status: RideSearchStatus['status']): string {
  if ((status as string) === 'unknown') return 'Estado não confirmado';
  switch (status) {
    case 'searching':
      return 'Procurando motorista';
    case 'driver_found':
      return 'Motorista encontrado';
    case 'driver_accepted':
      return 'Corrida confirmada';
    case 'in_progress':
      return 'Corrida em andamento';
    case 'completed':
      return 'Corrida concluída';
    case 'expired':
      return 'Busca expirada';
    case 'cancelled':
      return 'Corrida cancelada';
    case 'failed':
      return 'Corrida encerrada';
    case 'unknown':
      return 'Estado não confirmado';
    default:
      return 'Status desconhecido';
  }
}
