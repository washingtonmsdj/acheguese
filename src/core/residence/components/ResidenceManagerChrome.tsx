import type { ReactNode } from "react";

import { Button } from "@/shared/components/ui/button";

interface ResidenceEmptyStateProps {
  onCreate: () => void;
}

export function ResidenceEmptyState({ onCreate }: ResidenceEmptyStateProps) {
  return (
    <div className="rounded-2xl bg-territory-raised p-5">
      <p className="mb-0 font-semibold">Onde você mora?</p>
      <p className="mb-0 mt-1 text-territory-muted-strong">
        O endereço confirma o seu bairro. Só você vê a rua e o número.
      </p>
      <Button onClick={onCreate} className="mt-4 min-h-12 rounded-full px-6">
        Cadastrar endereço
      </Button>
    </div>
  );
}

export function ResidenceStatus({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mb-0 py-4 text-territory-muted-strong">
      {children}
    </p>
  );
}

interface ResidenceLoadErrorStateProps {
  onRetry: () => void;
}

export function ResidenceLoadErrorState({ onRetry }: ResidenceLoadErrorStateProps) {
  return (
    <div role="alert" className="rounded-2xl bg-territory-raised p-5">
      <p className="mb-0 font-semibold">Não foi possível carregar seu endereço</p>
      <p className="mb-0 mt-1 text-territory-muted-strong">
        Isso não quer dizer que você não tenha um cadastrado.
      </p>
      <Button onClick={onRetry} className="mt-4 min-h-12 rounded-full px-6">
        Tentar novamente
      </Button>
    </div>
  );
}
