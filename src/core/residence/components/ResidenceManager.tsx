import { ResidenceAddressFormCard } from "./ResidenceAddressFormCard";
import { ResidenceEmptyState, ResidenceLoadErrorState, ResidenceStatus } from "./ResidenceManagerChrome";
import { ResidenceSummaryCard } from "./ResidenceSummaryCard";
import { useResidenceManager } from "../hooks/useResidenceManager";

export function ResidenceManager() {
  const manager = useResidenceManager();

  if (!manager.user) {
    return <ResidenceStatus>Entre na conta para ver seu endereço.</ResidenceStatus>;
  }

  if (manager.loading) {
    return <ResidenceStatus>Carregando seu endereço…</ResidenceStatus>;
  }

  if (manager.formOpen) {
    return <ResidenceAddressFormCard {...manager.formProps} />;
  }

  if (!manager.residence) {
    return <ResidenceEmptyState onCreate={manager.openEditDialog} />;
  }

  if (manager.loadError && !manager.residence) {
    return <ResidenceLoadErrorState onRetry={manager.retryLoad} />;
  }

  return (
    <ResidenceSummaryCard
      residence={manager.residence}
      localNeighborhood={manager.residenceLocalNeighborhood}
      onEdit={manager.openEditDialog}
      onRequestVerification={manager.handleRequestVerification}
    />
  );
}
