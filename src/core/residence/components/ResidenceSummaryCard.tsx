import type { UserResidenceWithRelations } from "@/core/residence/services/ResidenceService";
import { Button } from "@/shared/components/ui/button";

interface ResidenceSummaryCardProps {
  residence: UserResidenceWithRelations;
  localNeighborhood: string | null;
  onEdit: () => void;
  onRequestVerification: () => void;
}

export function ResidenceSummaryCard({
  residence,
  localNeighborhood,
  onEdit,
  onRequestVerification,
}: ResidenceSummaryCardProps) {
  const { address } = residence;
  const inReview = !residence.is_verified && residence.verification_requested_at;
  const status = residence.is_verified
    ? "Endereço confirmado"
    : inReview
      ? "Confirmação em análise"
      : "Endereço ainda não confirmado";

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <h2 className="mb-0 mt-0 text-lg font-semibold">Minha residência</h2>
        <button
          type="button"
          onClick={onEdit}
          className="-mt-2 px-2 font-semibold text-territory-brand"
        >
          Editar
        </button>
      </div>
      <p className="mb-0 mt-1">
        {address?.street}, {address?.number}
        {address?.complement ? `, ${address.complement}` : null}
      </p>
      <p className="mb-0 text-territory-muted-strong">
        {[localNeighborhood, residence.location?.name].filter(Boolean).join(", ")}
      </p>
      {address?.postal_code ? (
        <p className="mb-0 text-territory-muted-strong">CEP {address.postal_code}</p>
      ) : null}
      <p
        className={
          residence.is_verified
            ? "mb-0 mt-3 font-medium text-territory-success"
            : "mb-0 mt-3 text-territory-muted-strong"
        }
      >
        {status}
      </p>
      {!residence.is_verified && !inReview ? (
        <Button
          variant="outline"
          className="mt-3 min-h-12 rounded-full px-6"
          onClick={onRequestVerification}
        >
          Pedir confirmação
        </Button>
      ) : null}
    </div>
  );
}
