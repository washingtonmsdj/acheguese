import { formatPublicPostDate } from "@/core/community-feed/components/communityOverviewHelpers";

/** Nome curto do tipo, na fala do bairro. Conversa comum não leva etiqueta. */
const TYPE_LABELS: ReadonlyMap<string, { tag: string; filter: string }> =
  new Map([
    ["favor", { tag: "Ajuda", filter: "Ajuda" }],
    ["pergunta", { tag: "Pergunta", filter: "Perguntas" }],
    ["alerta", { tag: "Alerta", filter: "Alertas" }],
    ["civic_report", { tag: "Zeladoria", filter: "Zeladoria" }],
    ["recomendacao", { tag: "Indicação", filter: "Indicações" }],
    ["enquete", { tag: "Enquete", filter: "Enquetes" }],
    ["evento", { tag: "Evento", filter: "Eventos" }],
    ["desapego", { tag: "Desapego", filter: "Desapegos" }],
    ["achados", { tag: "Achados", filter: "Achados" }],
  ]);

export function getPostTypeTag(type: string | null | undefined): string | null {
  return TYPE_LABELS.get(type ?? "")?.tag ?? null;
}

export const ALL_POST_TYPES = "todos";

export interface PostSubject {
  id: string;
  label: string;
  count: number;
}

/** Só entra o assunto que existe no mural carregado, na ordem fixa acima. */
export function getPostSubjects(
  posts: ReadonlyArray<{ type?: string | null }>,
): PostSubject[] {
  const counts = new Map<string, number>();
  for (const { type } of posts) {
    if (type) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...TYPE_LABELS].flatMap(([id, { filter }]) => {
    const count = counts.get(id);
    return count ? [{ id, label: filter, count }] : [];
  });
}

export interface SubjectInvite {
  title: string;
  description: string;
  action: string;
}

/** O que a faixa do assunto diz e o convite que ela faz. */
const SUBJECT_INVITES: ReadonlyMap<string, SubjectInvite> = new Map([
  [
    "favor",
    {
      title: "Pedidos de ajuda",
      description: "Coisa rápida, de vizinho para vizinho",
      action: "Pedir",
    },
  ],
  [
    "pergunta",
    {
      title: "Perguntas",
      description: "Alguém aqui do bairro sabe",
      action: "Perguntar",
    },
  ],
  [
    "alerta",
    {
      title: "Alertas",
      description: "Um vizinho avisa, o outro confirma",
      action: "Avisar",
    },
  ],
  [
    "civic_report",
    {
      title: "Zeladoria",
      description: "O que precisa de conserto na rua",
      action: "Relatar",
    },
  ],
  [
    "recomendacao",
    {
      title: "Indicações",
      description: "Quem já usou conta como foi",
      action: "Indicar",
    },
  ],
  [
    "enquete",
    {
      title: "Enquetes",
      description: "Vote e veja o que o bairro acha",
      action: "Criar",
    },
  ],
  [
    "evento",
    {
      title: "Eventos",
      description: "O que vai acontecer por aqui",
      action: "Marcar",
    },
  ],
  [
    "desapego",
    {
      title: "Desapegos",
      description: "Combine em lugar público",
      action: "Anunciar",
    },
  ],
  [
    "achados",
    {
      title: "Achados e perdidos",
      description: "Ajude a coisa a voltar para o dono",
      action: "Avisar",
    },
  ],
]);

export function getSubjectInvite(id: string): SubjectInvite | null {
  return SUBJECT_INVITES.get(id) ?? null;
}

/** "há 18 min", "há 2 h", "agora" ou a data, quando passa de uma semana. */
export function formatPostAge(value: string | null | undefined): string {
  const label = formatPublicPostDate(value);
  return /^\d+ (min|h|d)$/.test(label) ? `há ${label}` : label;
}

export function getAvatarTint(name: string): number {
  let total = 0;
  for (const letter of name) total += letter.charCodeAt(0);
  return total % 4;
}
