import { useCallback, useEffect, useRef, useState } from "react";
import { createSearchRequestGate } from "@/shared/utils/searchRequestGate";
import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { aiOrchestratorService } from "../orchestrator/AIOrchestratorService";
import type {
  AIActionResult,
  AIExecutableIntentType,
  AISearchContext,
} from "../domain/types";

interface UseAISearchOptions {
  allowedIntentTypes: readonly AIExecutableIntentType[];
}

interface AISearchState {
  result: AIActionResult | null;
  loading: boolean;
  error: string | null;
}

export function useAISearch({ allowedIntentTypes }: UseAISearchOptions) {
  const [state, setState] = useState<AISearchState>({
    result: null,
    loading: false,
    error: null,
  });

  // Portão anti-obsoleto: a busca assistida dispara buscas concorrentes
  // (submit manual × busca automática quando o território resolve/muda).
  // Sem portão, a busca lenta — com o contexto do território anterior —
  // resolvia depois da atual e sobrescrevia o estado: a página exibia
  // resultado do território antigo sob o rótulo do território novo.
  const gateRef = useRef(createSearchRequestGate());

  // Desmontar invalida a busca em voo: a resposta tardia não aplica estado.
  useEffect(() => {
    const gate = gateRef.current;
    return () => {
      gate.invalidate();
    };
  }, []);

  const search = useCallback(async (query: string, context: AISearchContext) => {
    const trimmed = query.trim();
    if (!trimmed) return;

    const token = gateRef.current.begin();
    setState((current) => ({ ...current, loading: true, error: null }));

    try {
      const result = await aiOrchestratorService.search({
        query: trimmed,
        context,
        allowedIntentTypes,
      });
      if (!gateRef.current.isCurrent(token)) return;
      setState({ result, loading: false, error: null });
    } catch (error) {
      if (!gateRef.current.isCurrent(token)) return;
      setState({
        result: null,
        loading: false,
        error: extractErrorMessage(error, "Erro inesperado na busca."),
      });
    }
  }, [allowedIntentTypes]);

  return {
    ...state,
    search,
  };
}
