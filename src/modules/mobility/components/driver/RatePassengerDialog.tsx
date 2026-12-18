import { useEffect, useRef, useState } from "react";
import {
  Clock,
  DollarSign,
  Loader2,
  Star,
  User,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import { cn } from "@/shared/utils/cn";

interface RatePassengerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (rating: {
    rating: number;
    behavior_rating: number;
    punctuality_rating: number;
    payment_rating: number;
    comment: string;
  }) => Promise<void>;
  passengerName: string;
}

interface StarRatingProps {
  value: number;
  onChange: (value: number) => void;
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
}

function StarRating({
  value,
  onChange,
  label,
  icon: Icon,
  disabled = false,
}: StarRatingProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <Label className="text-sm">{label}</Label>
      </div>
      <div className="flex gap-1" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => {
          const selected = star <= value;
          return (
            <button
              key={star}
              type="button"
              onClick={() => onChange(star)}
              disabled={disabled}
              className="rounded-md transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label={`${star} ${star === 1 ? "estrela" : "estrelas"} em ${label}`}
              aria-pressed={star === value}
            >
              <Star
                className={cn(
                  "h-8 w-8 transition-colors",
                  selected
                    ? "fill-warning text-warning"
                    : "text-muted-foreground/35",
                )}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RatePassengerDialog({
  open,
  onOpenChange,
  onSubmit,
  passengerName,
}: RatePassengerDialogProps) {
  // Nenhuma nota nasce escolhida: 0 = "ainda nao avaliou". Antes o
  // formulario abria 5/5/5/5 e um toque em "Enviar" gravava reputacao
  // perfeita que o motorista nunca escolheu (rating inventado).
  const [rating, setRating] = useState(0);
  const [behaviorRating, setBehaviorRating] = useState(0);
  const [punctualityRating, setPunctualityRating] = useState(0);
  const [paymentRating, setPaymentRating] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const wasOpenRef = useRef(false);

  const resetForm = () => {
    setRating(0);
    setBehaviorRating(0);
    setPunctualityRating(0);
    setPaymentRating(0);
    setComment("");
    setSubmitError(null);
  };

  // Fechamento programatico pelo pai (open=false sem passar pelo
  // onOpenChange) nao pode reaproveitar notas/comentario na proxima
  // corrida, e trocar o passageiro com o dialog aberto tambem nao:
  // cada abertura e cada passageiro comecam do zero.
  useEffect(() => {
    if (open && !wasOpenRef.current) resetForm();
    wasOpenRef.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) resetForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passengerName]);

  const allRatingsChosen =
    rating >= 1 && behaviorRating >= 1 && punctualityRating >= 1 && paymentRating >= 1;

  const handleOpenChange = (nextOpen: boolean) => {
    if (loading) return;
    onOpenChange(nextOpen);
    if (!nextOpen) resetForm();
  };

  const handleSubmit = async () => {
    // Trava sincrona: dois cliques no mesmo tick nao duplicam o envio
    // (o disabled so vale apos o render).
    if (submittingRef.current || !allRatingsChosen) return;
    submittingRef.current = true;
    setLoading(true);
    setSubmitError(null);
    try {
      await onSubmit({
        rating,
        behavior_rating: behaviorRating,
        punctuality_rating: punctualityRating,
        payment_rating: paymentRating,
        comment: comment.trim(),
      });
      onOpenChange(false);
      resetForm();
    } catch {
      // Erro nao fecha nem apaga o formulario: o motorista ve a falha
      // e pode tentar de novo com as mesmas notas/comentario.
      setSubmitError(
        "Não foi possível enviar a avaliação. Tente novamente.",
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Avaliar passageiro</DialogTitle>
          <DialogDescription>
            Como foi sua experiência com {passengerName.trim() || "passageiro"}?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <StarRating
            value={rating}
            onChange={setRating}
            label="Avaliação geral"
            icon={Star}
            disabled={loading}
          />
          <StarRating
            value={behaviorRating}
            onChange={setBehaviorRating}
            label="Comportamento"
            icon={User}
            disabled={loading}
          />
          <StarRating
            value={punctualityRating}
            onChange={setPunctualityRating}
            label="Pontualidade"
            icon={Clock}
            disabled={loading}
          />
          <StarRating
            value={paymentRating}
            onChange={setPaymentRating}
            label="Pagamento"
            icon={DollarSign}
            disabled={loading}
          />

          <div className="space-y-2">
            <Label htmlFor="comment">Comentário (opcional)</Label>
            <Textarea
              id="comment"
              placeholder="Conte como foi a experiência..."
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={3}
              maxLength={500}
              disabled={loading}
            />
            <p className="text-xs text-muted-foreground">
              {comment.length}/500 caracteres
            </p>
          </div>
        </div>

        {submitError ? (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        ) : !allRatingsChosen ? (
          <p className="text-sm text-muted-foreground">
            Selecione todas as notas para enviar a avaliação.
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={loading}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={loading || !allRatingsChosen}
          >
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            Enviar avaliação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
