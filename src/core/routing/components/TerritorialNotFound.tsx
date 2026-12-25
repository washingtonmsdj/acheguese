/**
 * TerritorialNotFound
 *
 * Território inexistente falha à vista: sem cair em Salvador e sem redirecionar
 * em silêncio.
 */
import { NoticePage } from "@/shared/components/states/NoticePage";

interface Props {
  message?: string;
}

export function TerritorialNotFound({ message }: Props) {
  return (
    <NoticePage
      title="Território não encontrado"
      primary={{ label: "Voltar para o início", to: "/" }}
    >
      {message}
    </NoticePage>
  );
}
