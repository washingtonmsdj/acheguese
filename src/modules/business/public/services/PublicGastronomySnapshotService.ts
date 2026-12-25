import { BusinessHoursService } from "@/core/business/BusinessHoursService";
import type {
  PublicGastronomySnapshot,
  PublicSlugRouteParams,
} from "@/core/business/types/publicSnapshots";
import { PublicSnapshotRpcService } from "@/core/business/services/PublicSnapshotRpcService";
import { businessHoursRowsToSchedule } from "@/core/business/utils/openingHoursHelpers";

export class PublicGastronomySnapshotService {
  static async getByTerritorySlug(
    params: PublicSlugRouteParams,
  ): Promise<PublicGastronomySnapshot | null> {
    const snapshot =
      await PublicSnapshotRpcService.getGastronomySnapshotBySlug(params);
    if (!snapshot) return null;

    // Ponte de horario: a RPC devolve a sombra JSON de business_data,
    // que nem toda edicao de horario atualiza. O SSOT e a tabela
    // business_hours — o detalhe le dela, igual a lista e ao filtro
    // aberto-agora. Erro de leitura propaga (erro != horario vazio).
    const businessDataId = snapshot.gastronomy.business.business_data_id;
    const { data: rows, error } =
      await BusinessHoursService.listHours(businessDataId);
    if (error) {
      throw new Error(error);
    }

    const horarioFuncionamento = businessHoursRowsToSchedule(rows ?? []);
    return {
      ...snapshot,
      institutional: {
        ...snapshot.institutional,
        business: {
          ...snapshot.institutional.business,
          horario_funcionamento: horarioFuncionamento,
        },
      },
      gastronomy: {
        ...snapshot.gastronomy,
        business: {
          ...snapshot.gastronomy.business,
          horario_funcionamento: horarioFuncionamento,
        },
      },
    };
  }
}
