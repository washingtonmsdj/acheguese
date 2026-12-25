import { useEffect } from "react";

import "@/core/community-feed/styles/communityIdentity.css";

/**
 * Leva a identidade para o `body` enquanto a tela está aberta. Janelas, menus
 * e listas suspensas são montados direto nele, fora da raiz da tela, e sem
 * isto apareceriam com as cores antigas.
 */
export function useDocumentIdentity(subject?: string) {
  useEffect(() => {
    const { body } = document;
    const classes = subject
      ? ["community-scope", "community-subject"]
      : ["community-scope"];
    const added = classes.filter((name) => !body.classList.contains(name));
    const previousSubject = body.dataset.subject;
    body.classList.add(...added);
    if (subject) body.dataset.subject = subject;

    return () => {
      body.classList.remove(...added);
      if (!subject) return;
      if (previousSubject === undefined) delete body.dataset.subject;
      else body.dataset.subject = previousSubject;
    };
  }, [subject]);
}
