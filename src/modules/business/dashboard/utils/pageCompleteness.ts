import type { Business } from "@/core/business/types/Business";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";

/** Em qual das três etapas de "Editar empresa" o campo mora. */
export const EDIT_STEP_PARAM = "etapa";

export interface PagePart {
  id: "description" | "contact" | "address" | "hours" | "logo" | "cover";
  /** O que falta, dito como tarefa. */
  task: string;
  reason: string;
  done: boolean;
  to: string;
}

type PageData = Partial<
  Pick<
    Business,
    | "description"
    | "phone"
    | "whatsapp"
    | "business_address"
    | "address"
    | "horario_funcionamento"
    | "logo_url"
    | "banner_url"
  >
>;

/** As partes da página pública que o dono preenche, na ordem do que mais ajuda. */
export function getPageParts(business: PageData, businessId: string): PagePart[] {
  const editStep = (step: number) =>
    `${businessManagementRoutes.edit(businessId)}?${EDIT_STEP_PARAM}=${step}`;

  return [
    {
      id: "contact",
      task: "Coloque um WhatsApp ou telefone",
      reason: "É por onde o cliente fala com você.",
      done: Boolean(business.whatsapp?.trim() || business.phone?.trim()),
      to: editStep(2),
    },
    {
      id: "hours",
      task: "Diga quando você abre",
      reason: "Quem procura quer saber se está aberto.",
      done: Object.keys(business.horario_funcionamento ?? {}).length > 0,
      to: businessManagementRoutes.hours(businessId),
    },
    {
      id: "address",
      task: "Informe o endereço",
      reason: "Assim o ponto no mapa fica no lugar certo.",
      done: Boolean(business.business_address?.trim() || business.address?.street?.trim()),
      to: businessManagementRoutes.location(businessId),
    },
    {
      id: "logo",
      task: "Adicione sua logo",
      reason: "Ela aparece na lista, na busca e na sua página.",
      done: Boolean(business.logo_url),
      to: editStep(1),
    },
    {
      id: "cover",
      task: "Escolha uma foto de capa",
      reason: "É a primeira coisa que se vê na sua página.",
      done: Boolean(business.banner_url),
      to: editStep(3),
    },
    {
      id: "description",
      task: "Conte o que você faz",
      reason: "Uma ou duas frases já ajudam.",
      done: Boolean(business.description?.trim()),
      to: editStep(1),
    },
  ];
}
