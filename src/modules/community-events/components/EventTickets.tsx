/**
 * Event tickets
 * 
 * Secao de ingressos/inscricoes
 * Suporta eventos gratuitos, pagos e hibridos
 * 
 */

import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { Check, Ticket, Users, Clock, AlertCircle } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/shared/utils/cn';
import { formatBrl } from '@/shared/utils/currency';
import type { EventTicket } from '../types';

interface EventTicketsProps {
  tickets: EventTicket[];
  isFree: boolean;
  onSelectTicket: (ticketId: string) => void;
  disabled?: boolean;
  disabledLabel?: string;
  className?: string;
}

export function EventTickets({ 
  tickets, 
  isFree, 
  onSelectTicket,
  disabled = false,
  disabledLabel = 'Inscricao confirmada',
  className 
}: EventTicketsProps) {
  const hasAvailableInventory = tickets.some(
    (ticket) =>
      ticket.status === 'disponivel' &&
      (ticket.quantity_available === null || ticket.quantity_available > 0),
  );
  const hasComingSoon = tickets.some((ticket) => ticket.status === 'em_breve');

  return (
    <section className={cn("py-12", className)}>
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: MOTION_DURATION_S.deliberate }}
          className="mb-8 text-center"
        >
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-semibold text-primary">
            <Ticket className="h-4 w-4" />
            {isFree ? 'Inscricoes gratuitas' : 'Ingressos'}
          </div>
          <h2 className="text-3xl font-bold text-foreground">
            {isFree ? 'Garanta sua vaga' : 'Ingressos do evento'}
          </h2>
          <p className="mt-2 text-muted-foreground">
            {isFree
              ? hasAvailableInventory
                ? 'Selecione a opcao disponivel para confirmar sua inscricao'
                : hasComingSoon
                  ? 'As inscricoes ainda nao estao abertas'
                  : 'Inscricoes esgotadas'
              : 'A compra de ingressos pagos nao esta disponivel no app.'}
          </p>
        </motion.div>

        {/* Tickets Grid */}
        <div className="grid gap-4 md:grid-cols-2">
          {tickets.map((ticket, index) => {
            const hasKnownCapacity =
              ticket.quantity_total !== null && ticket.quantity_total > 0;
            const isAvailable =
              ticket.status === 'disponivel' &&
              (ticket.quantity_available === null || ticket.quantity_available > 0);
            const isSoldOut =
              ticket.status === 'esgotado' || ticket.quantity_available === 0;
            const isComingSoon = ticket.status === 'em_breve';
            const occupancyRate = hasKnownCapacity
              ? Math.min((ticket.quantity_sold / ticket.quantity_total!) * 100, 100)
              : null;
            const isAlmostSoldOut =
              occupancyRate !== null && occupancyRate >= 80 && !isSoldOut;
            const canSelect = isAvailable && ticket.is_free && !disabled;

            return (
              <motion.div
                key={ticket.id}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: MOTION_DURATION_S.deliberate, delay: index * 0.1 }}
                className={cn(
                  "group relative overflow-hidden rounded-2xl border-2 bg-card p-6 transition-all",
                  canSelect
                    ? "border-border hover:border-primary hover:shadow-xl cursor-pointer" 
                    : "border-border/50 opacity-60"
                )}
                onClick={() => canSelect && onSelectTicket(ticket.id)}
              >
                {/* Status Badge */}
                {isSoldOut && (
                  <div className="absolute right-4 top-4">
                    <Badge variant="destructive">Esgotado</Badge>
                  </div>
                )}
                {isComingSoon && (
                  <div className="absolute right-4 top-4">
                    <Badge variant="secondary">Nao abertas ainda</Badge>
                  </div>
                )}
                {isAlmostSoldOut && (
                  <div className="absolute right-4 top-4">
                    <Badge className="bg-amber-500 text-white border-0 animate-pulse">
                      Ultimas unidades
                    </Badge>
                  </div>
                )}

                {/* Ticket Icon */}
                <div className={cn(
                  "mb-4 flex h-12 w-12 items-center justify-center rounded-xl transition-all",
                  isAvailable 
                    ? "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground" 
                    : "bg-muted text-muted-foreground"
                )}>
                  <Ticket className="h-6 w-6" />
                </div>

                {/* Ticket Name */}
                <h3 className="mb-2 text-xl font-bold text-foreground">
                  {ticket.name}
                </h3>

                {/* Description */}
                {ticket.description && (
                  <p className="mb-4 text-sm text-muted-foreground line-clamp-2">
                    {ticket.description}
                  </p>
                )}

                {/* Price */}
                <div className="mb-4">
                  {ticket.is_free ? (
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold text-primary">Gratuito</span>
                    </div>
                  ) : (
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold text-foreground">
                        {Number.isFinite(ticket.price) && ticket.price > 0
                          ? formatBrl(ticket.price)
                          : 'Preco nao informado'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Availability Info */}
                <div className="mb-4 space-y-2">
                  {/* Quantity Available */}
                  <div className="flex items-center gap-2 text-sm">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {isAvailable ? (
                        ticket.quantity_available === null ||
                        ticket.quantity_total === null ? (
                          'Inscricoes abertas · limite nao informado'
                        ) : (
                          <>
                            <span className="font-semibold text-foreground">
                              {ticket.quantity_available}
                            </span>
                            {' '}de {ticket.quantity_total} disponiveis
                          </>
                        )
                      ) : isSoldOut ? (
                        'Esgotado'
                      ) : (
                        'Inscricoes nao abertas ainda'
                      )}
                    </span>
                  </div>

                  {/* Sales Period */}
                  {ticket.sales_end && isAvailable && (
                    <div className="flex items-center gap-2 text-sm">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">
                        Vendas ate {new Date(ticket.sales_end).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                  )}

                  {/* Min/Max per order */}
                  {ticket.max_per_order && isAvailable && (
                    <div className="flex items-center gap-2 text-sm">
                      <AlertCircle className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">
                        Max. {ticket.max_per_order} por pessoa
                      </span>
                    </div>
                  )}
                </div>

                {/* Progress Bar */}
                {isAvailable && occupancyRate !== null && (
                  <div className="mb-4">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{ width: `${occupancyRate}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1, delay: 0.3 }}
                        className={cn(
                          "h-full rounded-full",
                          occupancyRate >= 90 ? "bg-red-500" :
                          occupancyRate >= 70 ? "bg-amber-500" :
                          "bg-primary"
                        )}
                      />
                    </div>
                  </div>
                )}

                {/* CTA Button */}
                <Button
                  className={cn(
                    "w-full gap-2",
                    canSelect && "bg-primary hover:bg-primary/90"
                  )}
                  disabled={!canSelect}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canSelect) {
                      onSelectTicket(ticket.id);
                    }
                  }}
                >
                  {disabled ? (
                    disabledLabel
                  ) : isSoldOut ? (
                    'Esgotado'
                  ) : isComingSoon ? (
                    'Inscricoes nao abertas ainda'
                  ) : ticket.is_free ? (
                    <>
                      <Check className="h-4 w-4" />
                      Garantir vaga gratis
                    </>
                  ) : (
                    'Venda nao disponivel no app'
                  )}
                </Button>

                {/* Hover Effect */}
                {isAvailable && (
                  <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
                    <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-purple-500/5" />
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>

        {/* No Tickets Available */}
        {!hasAvailableInventory && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mt-8 rounded-2xl border-2 border-dashed border-border bg-muted/30 p-8 text-center"
          >
            <AlertCircle className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
            <h3 className="mb-2 text-lg font-semibold text-foreground">
              {hasComingSoon ? 'Inscricoes ainda nao abertas' : 'Ingressos indisponiveis'}
            </h3>
            <p className="text-sm text-muted-foreground">
              {hasComingSoon
                ? 'Aguarde a abertura das inscricoes informada pelo organizador.'
                : 'Nao ha ingressos com disponibilidade neste momento.'}
            </p>
          </motion.div>
        )}
      </div>
    </section>
  );
}
