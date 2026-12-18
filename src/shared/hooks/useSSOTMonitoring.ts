import { useState, useEffect, useCallback } from "react";
import { SSOTValidators } from "@/shared/types/constants";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
interface SSOTViolation {
  table: string;
  column: string;
  value: string;
  recordId: string;
  timestamp: string;
}

interface SSOTMonitoringData {
  violations: SSOTViolation[];
  totalRecords: number;
  /**
   * Percentual de valores efetivamente validados sem violacao.
   * `null` = nada foi medido ainda (sem analise ou sem valores
   * validaveis): conformidade desconhecida, nunca 100% inventado.
   */
  complianceRate: number | null;
  /** ISO da ultima analise; `null` = nenhuma analise executada. */
  lastCheck: string | null;
}

/**
 * Hook para monitoramento SSOT em tempo real
 * Verifica conformidade de dados retornados por queries
 */
export function useSSOTMonitoring() {
  const [data, setData] = useState<SSOTMonitoringData>({
    violations: [],
    totalRecords: 0,
    complianceRate: null,
    lastCheck: null,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Valida um conjunto de registros contra regras SSOT
   */
  const validateRecords = useCallback(
    (
      records: Record<string, unknown>[],
      table: string,
      validations: { column: string; validator: (val: string) => boolean }[],
    ): SSOTViolation[] => {
      const violations: SSOTViolation[] = [];

      for (const record of records) {
        for (const { column, validator } of validations) {
          const value = Object.entries(record).find(([key]) => key === column)?.[1];
          if (value && typeof value === "string" && !validator(value)) {
            const recordId = Object.entries(record).find(([key]) => key === "id")?.[1];
            violations.push({
              table,
              column,
              value,
              recordId: String(recordId || "unknown"),
              timestamp: new Date().toISOString(),
            });
          }
        }
      }

      return violations;
    },
    [],
  );

  /**
   * Analisa dados já carregados para detectar violações SSOT
   * Não faz queries diretas — recebe dados de Services
   */
  const analyzeData = useCallback(
    (
      datasets: {
        table: string;
        records: Record<string, unknown>[];
        validations: { column: string; validator: (val: string) => boolean }[];
      }[],
    ) => {
      setLoading(true);
      setError(null);

      try {
        const allViolations: SSOTViolation[] = [];
        let totalRecords = 0;
        // Denominador honesto: valores que o validador realmente
        // examinou (string nao vazia). Registro sem o campo nao e
        // "conforme" — simplesmente nao foi medido. Contar registros
        // inflava a taxa e permitia taxa negativa quando um registro
        // violava mais de uma coluna.
        let checkedValues = 0;

        for (const dataset of datasets) {
          totalRecords += dataset.records.length;
          for (const record of dataset.records) {
            for (const { column } of dataset.validations) {
              const value = record[column];
              if (typeof value === "string" && value) checkedValues += 1;
            }
          }
          const violations = validateRecords(
            dataset.records,
            dataset.table,
            dataset.validations,
          );
          allViolations.push(...violations);
        }

        const complianceRate =
          checkedValues > 0
            ? Math.round(
                ((checkedValues - allViolations.length) / checkedValues) * 100,
              )
            : null;

        setData({
          violations: allViolations,
          totalRecords,
          complianceRate,
          lastCheck: new Date().toISOString(),
        });
      } catch (err) {
        setError(getFriendlyErrorMessage(err, "Erro desconhecido"));
      } finally {
        setLoading(false);
      }
    },
    [validateRecords],
  );

  /**
   * Atalho: validações padrão SSOT
   */
  const defaultValidations = {
    rideRequests: [
      { column: "status", validator: SSOTValidators.isValidRideStatus },
      {
        column: "payment_method",
        validator: SSOTValidators.isValidPaymentMethod,
      },
    ],
    profiles: [{ column: "role", validator: SSOTValidators.isValidUserRole }],
    reports: [
      { column: "status", validator: SSOTValidators.isValidReportStatus },
    ],
  };

  return {
    data,
    loading,
    error,
    analyzeData,
    validateRecords,
    defaultValidations,
  };
}
