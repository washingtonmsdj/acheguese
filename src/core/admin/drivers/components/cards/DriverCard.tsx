/**
 * DriverCard
 *
 * Card de motorista na lista. O estado online e somente informativo: o Admin
 * modera elegibilidade, mas nao forja presenca operacional do motorista.
 */

import { Card, CardContent } from "@/shared/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import {
  CheckCircle,
  XCircle,
  Clock,
  Shield,
  MapPin,
  Calendar,
  CarFront,
  Star,
  Eye,
  AlertTriangle,
  History,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { DriverCardProps } from "../../sections/types";
import {
  formatDate,
  getDriverInitials,
  isDriverPending,
  isDriverSuspended,
  isDriverApproved,
  isDriverOnline,
} from "../../utils";

/** Texto só é afirmado quando presente (string não-vazia após trim). */
function provenText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function DriverCard({ driver, actions }: DriverCardProps) {
  const isPending = isDriverPending(driver);
  const isSuspended = isDriverSuspended(driver);
  const isApproved = isDriverApproved(driver);
  const isRejected = driver.verification_status === "rejected";
  // Suspensão desconhecida (fora do contrato) não afirma status nem
  // libera ação de moderação: fail-closed até a leitura provar o estado.
  const suspensionKnown = typeof driver.is_suspended === "boolean";
  const statusKnown =
    suspensionKnown && (isSuspended || isRejected || isApproved || isPending);
  const name = provenText(driver.name);
  const neighborhood = provenText(driver.neighborhood);
  const city = provenText(driver.city);
  const vehicleModel = provenText(driver.vehicle_model);
  const vehiclePlate = provenText(driver.vehicle_plate);
  const ratingKnown =
    typeof driver.rating === "number" &&
    Number.isFinite(driver.rating) &&
    driver.rating >= 0 &&
    driver.rating <= 5;
  const ridesKnown =
    typeof driver.total_rides === "number" &&
    Number.isInteger(driver.total_rides) &&
    driver.total_rides >= 0;

  return (
    <Card
      className={cn(
        "hover:shadow-md transition-all",
        isPending && driver.total_rides === 0 && "border-yellow-500/30 bg-yellow-500/5",
      )}
    >
      <CardContent className="p-5">
        <div className="flex items-start gap-4">
          <Avatar className="h-14 w-14 border-2 border-background">
            <AvatarImage src={provenText(driver.avatar_url) ?? undefined} />
            <AvatarFallback className="bg-secondary text-secondary-foreground font-bold">
              {getDriverInitials(driver.name)}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-lg">{name ?? "Nome não informado"}</h3>
                  {isSuspended ? (
                    <Badge className="bg-destructive text-destructive-foreground hover:bg-destructive">
                      <XCircle className="w-3 h-3 mr-1" /> Suspenso
                    </Badge>
                  ) : isRejected ? (
                    <Badge className="bg-destructive text-destructive-foreground hover:bg-destructive">
                      <XCircle className="w-3 h-3 mr-1" /> Rejeitado
                    </Badge>
                  ) : isApproved && suspensionKnown ? (
                    <Badge className="bg-success text-success-foreground hover:bg-success">
                      <Shield className="w-3 h-3 mr-1" /> Verificado
                    </Badge>
                  ) : isPending ? (
                    <Badge className="bg-warning text-warning-foreground hover:bg-warning">
                      <Clock className="w-3 h-3 mr-1" /> Pendente
                    </Badge>
                  ) : (
                    <Badge variant="outline">
                      <AlertTriangle className="w-3 h-3 mr-1" /> Status indisponível
                    </Badge>
                  )}
                  {isDriverOnline(driver) && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Badge className="bg-info text-info-foreground hover:bg-info">
                          <div className="w-1.5 h-1.5 rounded-full bg-info-foreground animate-pulse mr-1" />
                          Online
                        </Badge>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Presença operacional informada pelo motorista.</p>
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
                <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1">
                  {neighborhood && (
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {city ? `${neighborhood}, ${city}` : neighborhood}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDate(driver.created_at)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 p-3 rounded-lg bg-secondary/50 mb-3">
              <CarFront className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {vehicleModel ?? "Modelo não informado"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Placa: {vehiclePlate ?? "não informada"}
                </p>
              </div>
              {ratingKnown && driver.rating > 0 ? (
                <div className="flex items-center gap-1">
                  <Star className="h-4 w-4 text-yellow-500 fill-yellow-500" />
                  <span className="text-sm font-semibold">
                    {driver.rating.toFixed(1)}
                  </span>
                </div>
              ) : !ratingKnown ? (
                <span className="text-xs text-muted-foreground">Nota indisponível</span>
              ) : null}
              {ridesKnown && driver.total_rides > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {driver.total_rides} corridas
                </span>
              ) : !ridesKnown ? (
                <span className="text-xs text-muted-foreground">Corridas indisponíveis</span>
              ) : null}
            </div>

            <div className="flex gap-2 flex-wrap">
              {isPending && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button size="sm" onClick={() => actions.onReview(driver)}>
                      <Eye className="h-4 w-4 mr-1" /> Revisar Cadastro
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Analisar cadastro e aprovar/rejeitar o motorista</p>
                  </TooltipContent>
                </Tooltip>
              )}
              {isSuspended ? (
                <>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-success hover:bg-success/10"
                        onClick={() => actions.onReactivate(driver)}
                      >
                        <CheckCircle className="h-4 w-4 mr-1" /> Reativar
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Remover a suspensão; o motorista decide quando voltar a ficar online</p>
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => actions.onViewHistory(driver.profile_id)}
                      >
                        <History className="h-4 w-4 mr-1" /> Histórico
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Ver histórico completo de suspensões e reativações</p>
                    </TooltipContent>
                  </Tooltip>
                </>
              ) : (
                isApproved && statusKnown && driver.is_suspended === false && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => actions.onSuspend(driver)}
                      >
                        <AlertTriangle className="h-4 w-4 mr-1" /> Suspender
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Suspender a elegibilidade do motorista para novas operações</p>
                    </TooltipContent>
                  </Tooltip>
                )
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
