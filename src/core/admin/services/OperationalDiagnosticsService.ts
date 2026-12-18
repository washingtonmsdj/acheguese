import { getErrorDetails } from "@/shared/utils/friendlyError";
import { supabase } from "@/integrations/supabase";

export type TableHealthState = "ok" | "missing" | "error" | "not_provisioned";

export interface OperationalTable {
  table: string;
  label: string;
  required: boolean;
}

export interface OperationalTableResult extends OperationalTable {
  state: TableHealthState;
  detail: string | null;
}

// 42P01 = undefined_table (Postgres); PGRST205 = tabela fora do schema
// cache (PostgREST). PGRST116 é "nenhuma/múltiplas linhas" numa resposta
// singular — não prova tabela ausente e nem ocorre num head count.
const TABLE_NOT_FOUND_CODES = new Set(["42P01", "PGRST205"]);

interface QueryResult {
  error: { message?: string | null; code?: string | null; details?: string | null } | null;
  count?: number | null;
}

interface QueryBuilder extends PromiseLike<QueryResult> {
  select: (
    columns: string,
    options?: { head?: boolean; count?: "exact" },
  ) => QueryBuilder;
}

interface DiagnosticsDbClient {
  from: (table: string) => QueryBuilder;
}

const diagnosticsDb = supabase as unknown as DiagnosticsDbClient;

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const { code, message, details } = getErrorDetails(error);
  if (code && TABLE_NOT_FOUND_CODES.has(code)) return true;

  // Só frases que provam ausência da tabela. Substrings soltas como
  // "relation" ou "not found" classificavam "permission denied for
  // relation locations" e 'column "x" does not exist' como tabela
  // ausente — a tabela existe, o problema é outro.
  const haystack = `${message} ${details}`.toLowerCase();
  return (
    /relation\s+"?[^"\s]+"?\s+does not exist/.test(haystack) ||
    haystack.includes("could not find the table")
  );
}

function missingResult(definition: OperationalTable): OperationalTableResult {
  return definition.required
    ? { ...definition, state: "missing", detail: "Tabela ausente no schema atual" }
    : {
        ...definition,
        state: "not_provisioned",
        detail: "Tabela opcional não provisionada no schema atual",
      };
}

function errorDetail(error: unknown): string {
  const { message } = getErrorDetails(error);
  return message.trim() || "Erro ao consultar tabela";
}

function validateDefinitions(definitions: OperationalTable[]): void {
  const seen = new Set<string>();
  for (const definition of definitions) {
    if (
      !definition ||
      typeof definition.table !== "string" ||
      !definition.table.trim() ||
      typeof definition.label !== "string" ||
      !definition.label.trim() ||
      typeof definition.required !== "boolean"
    ) {
      throw new Error("Definição de tabela operacional inválida");
    }
    // Duplicada contaria duas vezes nas métricas do painel.
    if (seen.has(definition.table)) {
      throw new Error(`Tabela operacional duplicada: ${definition.table}`);
    }
    seen.add(definition.table);
  }
}

class OperationalDiagnosticsService {
  async checkTables(definitions: OperationalTable[]): Promise<OperationalTableResult[]> {
    validateDefinitions(definitions);

    // Cada tabela é isolada: uma rejeição (rede/timeout) vira estado
    // "error" daquela tabela, sem derrubar o diagnóstico das demais.
    return Promise.all(
      definitions.map(async (definition): Promise<OperationalTableResult> => {
        try {
          const { error, count } = await diagnosticsDb
            .from(definition.table)
            .select("*", { head: true, count: "exact" });

          if (!error) {
            // Count exato foi pedido: nulo/inválido é desconhecido,
            // nunca "0 registros" inventado nem "ok" confirmado.
            if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
              return {
                ...definition,
                state: "error",
                detail: "Contagem exata indisponível para esta tabela",
              };
            }
            return {
              ...definition,
              state: "ok",
              detail: `${count} registros`,
            };
          }

          if (isMissingTable(error)) return missingResult(definition);

          return {
            ...definition,
            state: "error",
            detail: errorDetail(error),
          };
        } catch (error) {
          if (isMissingTable(error)) return missingResult(definition);
          return {
            ...definition,
            state: "error",
            detail: errorDetail(error),
          };
        }
      }),
    );
  }
}

export const operationalDiagnosticsService = new OperationalDiagnosticsService();
