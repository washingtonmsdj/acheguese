import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { mobilityScopeProps } from "@/modules/mobility/components/identity";
import type { CreateRideRequestData } from "@/modules/mobility/hooks/useMobilidade";
import { RideRequestForm } from "./ride-request/RideRequestForm";

interface CreateRideModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Devolver `false` mantém o pedido aberto e preenchido. */
  onSubmit: (data: CreateRideRequestData) => Promise<void | boolean>;
}

/** Casca do pedido de corrida. O formulário tem um dono só: RideRequestForm. */
export function CreateRideModal({
  open,
  onOpenChange,
  onSubmit,
}: CreateRideModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        {...mobilityScopeProps(
          "carro",
          "bottom-0 top-auto max-h-[92dvh] max-w-md translate-y-0 content-start overflow-y-auto rounded-t-3xl bg-card pb-4 sm:bottom-auto sm:top-[50%] sm:translate-y-[-50%] sm:rounded-3xl",
        )}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="text-base font-semibold">Pedir corrida</DialogTitle>
          <DialogDescription className="sr-only">
            Informe saída e destino. O preço vem da cotação oficial do servidor.
          </DialogDescription>
        </DialogHeader>
        <RideRequestForm
          onSubmit={async (data) => {
            const result = await onSubmit(data);
            if (result !== false) onOpenChange(false);
            return result;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
