import { supabase, type Database } from "@/integrations/supabase";

type NotificationPreferencesRow =
  Database["public"]["Tables"]["notification_preferences"]["Row"];

export const NOTIFICATION_FREQUENCIES = [
  "immediate",
  "daily",
  "weekly",
  "never",
] as const;

export type NotificationFrequency =
  (typeof NOTIFICATION_FREQUENCIES)[number];

export interface NotificationPreferences {
  email_enabled: boolean;
  push_enabled: boolean;
  inapp_enabled: boolean;
  transactional_enabled: true;
  social_enabled: boolean;
  system_enabled: boolean;
  marketing_enabled: boolean;
  frequency: NotificationFrequency;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  quiet_hours_days: number[] | null;
}

export type NotificationChannelPatch = Pick<
  NotificationPreferences,
  "email_enabled" | "push_enabled" | "inapp_enabled"
>;

export type NotificationTopicPatch = Pick<
  NotificationPreferences,
  "social_enabled" | "system_enabled" | "marketing_enabled"
>;

export interface NotificationQuietHoursPatch {
  start: string | null;
  end: string | null;
  days?: number[] | null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email_enabled: true,
  push_enabled: true,
  inapp_enabled: true,
  transactional_enabled: true,
  social_enabled: true,
  system_enabled: true,
  marketing_enabled: false,
  frequency: "immediate",
  quiet_hours_start: null,
  quiet_hours_end: null,
  quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
};

function isNotificationFrequency(value: string): value is NotificationFrequency {
  return NOTIFICATION_FREQUENCIES.some((frequency) => frequency === value);
}

type PatchPreferencesArgs =
  Database["public"]["Functions"]["patch_current_notification_preferences"]["Args"];

// Espelha o parser do módulo compartilhado de quiet hours das Edge Functions:
// H:MM ou HH:MM, segundos opcionais, hora 0-23 e minuto/segundo 0-59.
const QUIET_HOURS_TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

export function isQuietHoursTime(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const match = QUIET_HOURS_TIME_PATTERN.exec(value.trim());
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] === undefined ? 0 : Number(match[3]);
  return hour <= 23 && minute <= 59 && second <= 59;
}

function isValidQuietHoursDays(days: unknown): days is number[] {
  return (
    Array.isArray(days) &&
    days.length >= 1 &&
    days.length <= 7 &&
    days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7) &&
    // Conjunto, não lista: [1, 1] tem cardinalidade 2 mas um dia só —
    // aceitá-lo gravaria estado que a UI nunca produz nem sabe exibir.
    new Set(days).size === days.length
  );
}

const BOOLEAN_PATCH_FIELDS = [
  "p_email_enabled",
  "p_push_enabled",
  "p_inapp_enabled",
  "p_social_enabled",
  "p_system_enabled",
  "p_marketing_enabled",
] as const;

// Portão de escrita (onda 9): o contrato já existe no banco (migration
// 20260714121000) — frequência no conjunto fechado, dias com cardinalidade
// 1-7 dentro de [1,7] e horários como TIME. Sem este juiz, valor fora do
// contrato atravessava o app e morria no erro codificado cru da RPC.
// Onda 289B: o funil é o SSOT — patchQuietHours já exigia o par, mas
// patchAll (o caminho da página) enviava meio par com p_quiet_hours_set,
// dias duplicados passavam e booleanos não-booleanos iam crus à RPC.
export function assertNotificationPreferencesWrite(
  args: PatchPreferencesArgs,
): void {
  if (args.p_frequency != null && !isNotificationFrequency(args.p_frequency)) {
    throw new Error("Frequência de notificação inválida");
  }

  for (const field of BOOLEAN_PATCH_FIELDS) {
    if (args[field] != null && typeof args[field] !== "boolean") {
      throw new Error("Preferência de notificação inválida");
    }
  }

  if (
    args.p_quiet_hours_days != null &&
    !isValidQuietHoursDays(args.p_quiet_hours_days)
  ) {
    throw new Error("Dias do horário de silêncio inválidos");
  }

  // Com p_quiet_hours_set, início/fim são um par: os dois presentes
  // (ativar) ou os dois ausentes (limpar). Meio par não é estado válido.
  if (
    args.p_quiet_hours_set &&
    (args.p_quiet_hours_start == null) !== (args.p_quiet_hours_end == null)
  ) {
    throw new Error(
      "Horário de silêncio inválido: informe início e fim, ou limpe os dois",
    );
  }

  if (
    args.p_quiet_hours_start != null &&
    !isQuietHoursTime(args.p_quiet_hours_start)
  ) {
    throw new Error("Horário de silêncio inválido: use o formato HH:MM");
  }

  if (
    args.p_quiet_hours_end != null &&
    !isQuietHoursTime(args.p_quiet_hours_end)
  ) {
    throw new Error("Horário de silêncio inválido: use o formato HH:MM");
  }
}

const BOOLEAN_ROW_FIELDS = [
  "email_enabled",
  "push_enabled",
  "inapp_enabled",
  "social_enabled",
  "system_enabled",
  "marketing_enabled",
] as const;

// Fronteira de leitura (289B + 313B): RPC sem linha (null) ou malformada
// é erro, nunca preferência fantasma/default — booleano como string ou
// ausente, silêncio pela metade e dias fora do conjunto não são estado
// salvo; adotá-los pintava toggles falsos e o salvar seguinte gravava
// por cima. Consumidores já têm erro/retry e preservam a tela.
function toPreferences(data: unknown): NotificationPreferences {
  const invalid = () =>
    new Error("Invalid notification preferences — Resposta inválida ao carregar preferências de notificação");
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw invalid();
  }
  const row = data as Partial<NotificationPreferencesRow>;

  if (
    typeof row.frequency !== "string" ||
    !isNotificationFrequency(row.frequency) ||
    row.transactional_enabled !== true
  ) {
    throw invalid();
  }
  for (const field of BOOLEAN_ROW_FIELDS) {
    if (typeof row[field] !== "boolean") throw invalid();
  }
  for (const field of ["quiet_hours_start", "quiet_hours_end"] as const) {
    if (row[field] !== null && !isQuietHoursTime(row[field])) throw invalid();
  }
  if (
    row.quiet_hours_days !== null &&
    !isValidQuietHoursDays(row.quiet_hours_days)
  ) {
    throw invalid();
  }

  const quietStart = row.quiet_hours_start;
  const quietEnd = row.quiet_hours_end;
  const quietPairValid =
    (quietStart === null && quietEnd === null) ||
    (isQuietHoursTime(quietStart) && isQuietHoursTime(quietEnd));
  const quietDays = row.quiet_hours_days;
  const quietDaysValid =
    quietDays === null ||
    (Array.isArray(quietDays) &&
      quietDays.length >= 1 &&
      quietDays.length <= 7 &&
      quietDays.every(
        (day) => Number.isInteger(day) && day >= 1 && day <= 7,
      ) &&
      new Set(quietDays).size === quietDays.length);
  if (!quietPairValid || !quietDaysValid) throw invalid();

  return {
    email_enabled: row.email_enabled as boolean,
    push_enabled: row.push_enabled as boolean,
    inapp_enabled: row.inapp_enabled as boolean,
    transactional_enabled: true,
    social_enabled: row.social_enabled as boolean,
    system_enabled: row.system_enabled as boolean,
    marketing_enabled: row.marketing_enabled as boolean,
    frequency: row.frequency,
    quiet_hours_start: row.quiet_hours_start as string | null,
    quiet_hours_end: row.quiet_hours_end as string | null,
    quiet_hours_days: row.quiet_hours_days as number[] | null,
  };
}

class NotificationPreferencesServiceClass {
  async get(): Promise<NotificationPreferences> {
    const { data, error } = await supabase.rpc(
      "get_current_notification_preferences",
    );
    if (error) throw error;
    return toPreferences(data);
  }

  async patchChannels(
    patch: Partial<NotificationChannelPatch>,
  ): Promise<NotificationPreferences> {
    return this.patch({
      p_email_enabled: patch.email_enabled,
      p_push_enabled: patch.push_enabled,
      p_inapp_enabled: patch.inapp_enabled,
    });
  }

  async patchTopics(
    patch: Partial<NotificationTopicPatch>,
  ): Promise<NotificationPreferences> {
    return this.patch({
      p_social_enabled: patch.social_enabled,
      p_system_enabled: patch.system_enabled,
      p_marketing_enabled: patch.marketing_enabled,
    });
  }

  async patchFrequency(
    frequency: NotificationFrequency,
  ): Promise<NotificationPreferences> {
    return this.patch({ p_frequency: frequency });
  }

  async patchQuietHours(
    patch: NotificationQuietHoursPatch,
  ): Promise<NotificationPreferences> {
    if ((patch.start === null) !== (patch.end === null)) {
      throw new Error("Quiet hours require both start and end");
    }

    return this.patch({
      p_quiet_hours_set: true,
      p_quiet_hours_start: patch.start ?? undefined,
      p_quiet_hours_end: patch.end ?? undefined,
      p_quiet_hours_days: patch.days ?? undefined,
    });
  }

  async patchAll(
    preferences: NotificationPreferences,
  ): Promise<NotificationPreferences> {
    return this.patch({
      p_email_enabled: preferences.email_enabled,
      p_push_enabled: preferences.push_enabled,
      p_inapp_enabled: preferences.inapp_enabled,
      p_social_enabled: preferences.social_enabled,
      p_system_enabled: preferences.system_enabled,
      p_marketing_enabled: preferences.marketing_enabled,
      p_frequency: preferences.frequency,
      p_quiet_hours_set: true,
      p_quiet_hours_start: preferences.quiet_hours_start ?? undefined,
      p_quiet_hours_end: preferences.quiet_hours_end ?? undefined,
      p_quiet_hours_days: preferences.quiet_hours_days ?? undefined,
    });
  }

  private async patch(
    args: PatchPreferencesArgs,
  ): Promise<NotificationPreferences> {
    // Onda 332B: limpar o horário de silêncio (par nulo) com nenhum dia
    // selecionado é um estado alcançável na página — desmarcar todos os
    // dias e depois apagar início/fim esconde o seletor de dias, então o
    // `[]` residual não tem como ser corrigido e derrubava todo salvamento
    // no portão de escrita. Sem horário ativo os dias não significam nada:
    // omitir o campo em vez de recusar. Com horário ativo, `[]` continua
    // inválido no assert abaixo.
    const clearingQuietHours =
      args.p_quiet_hours_set === true &&
      args.p_quiet_hours_start == null &&
      args.p_quiet_hours_end == null;
    const normalizedArgs: PatchPreferencesArgs =
      clearingQuietHours &&
      Array.isArray(args.p_quiet_hours_days) &&
      args.p_quiet_hours_days.length === 0
        ? { ...args, p_quiet_hours_days: undefined }
        : args;
    assertNotificationPreferencesWrite(normalizedArgs);
    const { data, error } = await supabase.rpc(
      "patch_current_notification_preferences",
      normalizedArgs,
    );
    if (error) throw error;
    return toPreferences(data);
  }
}

export const NotificationPreferencesService =
  new NotificationPreferencesServiceClass();
