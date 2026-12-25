import { useState } from "react";

/**
 * Foto que falhou ao carregar (404, rede, arquivo removido) não pode
 * ficar como imagem quebrada na tela: quem exibe troca pelo mesmo
 * placeholder de "sem foto". O erro é chaveado pela URL — trocar a
 * foto limpa a falha sozinho, sem efeito nem reset manual, e voltar
 * para a URL que já falhou não tenta de novo à toa.
 */
export function useImageLoadFailure(src: string | null | undefined) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return {
    failed: !!src && failedSrc === src,
    onError: () => {
      if (src) setFailedSrc(src);
    },
  };
}
