import { useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bell,
  ChevronDown,
  ChevronRight,
  Clock3,
  Loader2,
  Mail,
  MessageCircleMore,
  MonitorSmartphone,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Smartphone,
  Tag,
  UsersRound,
} from "lucide-react";

import { PushNotificationSettings } from "@/app/components/notifications/PushNotificationSettings";
import { useAuth } from "@/core/auth/hooks/useAuth";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NotificationPreferencesService,
  type NotificationPreferences,
} from "@/core/notifications/services";
import { PushService } from "@/core/notifications/services/PushService";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { AccountSettingsShell } from "@/modules/profile/components/AccountSettingsShell";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Switch } from "@/shared/components/ui/switch";
import { useToast } from "@/shared/hooks/use-toast";
import { cn } from "@/shared/utils/cn";

const QUIET_DAY_OPTIONS = [
  { value: 1, short: "Seg", label: "Segunda-feira" },
  { value: 2, short: "Ter", label: "Terça-feira" },
  { value: 3, short: "Qua", label: "Quarta-feira" },
  { value: 4, short: "Qui", label: "Quinta-feira" },
  { value: 5, short: "Sex", label: "Sexta-feira" },
  { value: 6, short: "Sáb", label: "Sábado" },
  { value: 7, short: "Dom", label: "Domingo" },
] as const;

const ALL_QUIET_DAYS = QUIET_DAY_OPTIONS.map((day) => day.value);

function PreferenceRow({
  id,
  icon,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
}: {
  id: string;
  icon: ReactNode;
  label: ReactNode;
  description: string;
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 border-b border-territory-border py-2.5 last:border-b-0 lg:min-h-[66px] lg:py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center text-territory-ink lg:h-9 lg:w-9 lg:rounded-xl lg:bg-territory-brand/10 lg:text-territory-brand">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <Label htmlFor={id} className="text-sm font-semibold text-territory-ink">
          {label}
        </Label>
        <p className="mt-0.5 hidden text-xs leading-4 text-territory-muted lg:block">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="shrink-0 disabled:opacity-100"
      />
    </div>
  );
}

function Surface({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-territory-border bg-territory-surface ${className}`}>
      {children}
    </section>
  );
}

export default function NotificationPreferencesPage() {
  const appUrls = useAppUrls();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  // Conta e edição vigentes no momento em que o save termina: o resultado
  // de um save em voo nunca pode cair na tela/cache de outra conta nem
  // sobrescrever edição feita enquanto salvava (sucesso falso).
  const activeUserIdRef = useRef(user?.id);
  activeUserIdRef.current = user?.id;
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["notification-preferences", user?.id],
    queryFn: async () => NotificationPreferencesService.get(),
    enabled: !!user,
  });

  const lastSyncedRef = useRef<{ userId: string | undefined; json: string } | null>(null);
  useEffect(() => {
    if (!data) return;
    const dataJson = JSON.stringify(data);
    const last = lastSyncedRef.current;
    const localJson = JSON.stringify(preferencesRef.current);
    // Adota servidor na troca de conta/primeira carga/sem edição
    // pendente; edição em voo não é apagada pelo sync (294B).
    if (!last || last.userId !== user?.id || localJson === last.json || localJson === dataJson) {
      setPreferences(data);
    }
    lastSyncedRef.current = { userId: user?.id, json: dataJson };
  }, [data, user?.id]);

  const saveMutation = useMutation({
    mutationFn: async (input: { userId: string; prefs: NotificationPreferences }) => {
      const saved = await NotificationPreferencesService.patchAll(input.prefs);
      // Opt-out de push desanexa este navegador na hora; preferência
      // desligada com endpoint vivo seguiria recebendo.
      let pushDetachFailed = false;
      if (!saved.push_enabled) {
        const detached = await PushService.detachCurrentBrowserSubscription();
        pushDetachFailed = !detached.success;
      }
      return { saved, pushDetachFailed };
    },
    onSuccess: ({ saved, pushDetachFailed }, input) => {
      queryClient.setQueryData(["notification-preferences", input.userId], saved);
      if (activeUserIdRef.current !== input.userId) return;
      if (JSON.stringify(preferencesRef.current) === JSON.stringify(input.prefs)) {
        setPreferences(saved);
      }
      if (pushDetachFailed) {
        toast({
          title: "Preferências salvas, push não confirmado",
          description:
            "Não foi possível confirmar a remoção deste navegador. Remova o dispositivo em Push abaixo e tente novamente.",
          variant: "destructive",
        });
      } else {
        toast({ title: "Preferências salvas", description: "Suas preferências de notificação foram atualizadas." });
      }
    },
    onError: (_error, input) => {
      if (activeUserIdRef.current !== input.userId) return;
      toast({
        title: "Não foi possível salvar",
        description: "Tente novamente. Nenhuma preferência será presumida como alterada.",
        variant: "destructive",
      });
    },
  });

  if (!user) return <Navigate to={appUrls.auth.login} replace />;

  if (isLoading) {
    return (
      <AccountSettingsShell
        title="Notificações"
        description="Carregando suas preferências de aviso."
      >
        <Surface className="flex min-h-40 items-center justify-center p-5">
          <div className="text-center" role="status">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-territory-brand" aria-hidden="true" />
            <p className="mt-3 text-sm text-territory-muted">Carregando preferências...</p>
          </div>
        </Surface>
      </AccountSettingsShell>
    );
  }

  if (isError) {
    return (
      <AccountSettingsShell title="Notificações" description="Não foi possível carregar suas preferências agora.">
        <Surface className="p-5 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
          <p className="mt-3 text-sm text-territory-muted">
            Tente novamente. Seus controles permanecerão indisponíveis até confirmarmos as preferências salvas.
          </p>
          <Button type="button" variant="outline" className="mt-4 min-h-11" onClick={() => void refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </Button>
        </Surface>
      </AccountSettingsShell>
    );
  }

  const quietHoursActive = Boolean(preferences.quiet_hours_start && preferences.quiet_hours_end);
  const quietHoursPairInvalid = Boolean(preferences.quiet_hours_start) !== Boolean(preferences.quiet_hours_end);
  const selectedQuietDays = preferences.quiet_hours_days ?? ALL_QUIET_DAYS;
  const quietDaysInvalid = quietHoursActive && selectedQuietDays.length === 0;
  const quietHoursInvalid = quietHoursPairInvalid || quietDaysInvalid;
  const isDirty = data ? JSON.stringify(preferences) !== JSON.stringify(data) : false;
  const quietHoursSummary = quietHoursPairInvalid
    ? "Intervalo incompleto"
    : quietHoursActive
      ? `${preferences.quiet_hours_start} — ${preferences.quiet_hours_end}`
      : "Definir horário";

  const toggleQuietDay = (day: number) => {
    const current = preferences.quiet_hours_days ?? ALL_QUIET_DAYS;
    const next = current.includes(day)
      ? current.filter((value) => value !== day)
      : [...current, day].sort((a, b) => a - b);
    setPreferences({ ...preferences, quiet_hours_days: next });
  };

  const renderQuietHoursControls = (idPrefix: string) => {
    const startId = `${idPrefix}-quiet-start`;
    const endId = `${idPrefix}-quiet-end`;
    const errorId = `${idPrefix}-quiet-hours-error`;

    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={startId} className="text-xs font-semibold text-territory-muted">Início</Label>
            <input
              id={startId}
              type="time"
              aria-invalid={quietHoursPairInvalid}
              aria-describedby={quietHoursPairInvalid ? errorId : undefined}
              className="mt-1 h-11 w-full rounded-xl border border-territory-border bg-territory-surface px-3 text-sm text-territory-ink focus:border-territory-brand focus:outline-none focus:ring-2 focus:ring-territory-brand/15"
              value={preferences.quiet_hours_start || ""}
              onChange={(event) => setPreferences({ ...preferences, quiet_hours_start: event.target.value || null })}
            />
          </div>
          <div>
            <Label htmlFor={endId} className="text-xs font-semibold text-territory-muted">Fim</Label>
            <input
              id={endId}
              type="time"
              aria-invalid={quietHoursPairInvalid}
              aria-describedby={quietHoursPairInvalid ? errorId : undefined}
              className="mt-1 h-11 w-full rounded-xl border border-territory-border bg-territory-surface px-3 text-sm text-territory-ink focus:border-territory-brand focus:outline-none focus:ring-2 focus:ring-territory-brand/15"
              value={preferences.quiet_hours_end || ""}
              onChange={(event) => setPreferences({ ...preferences, quiet_hours_end: event.target.value || null })}
            />
          </div>
        </div>

        {quietHoursActive ? (
          <fieldset className="mt-4">
            <legend className="text-xs font-semibold text-territory-muted">Dias</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUIET_DAY_OPTIONS.map((day) => {
                const selected = selectedQuietDays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${day.label}: ${selected ? "incluído" : "não incluído"} no horário de silêncio`}
                    onClick={() => toggleQuietDay(day.value)}
                    className={cn(
                      "min-h-10 min-w-12 rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand",
                      selected
                        ? "border-territory-brand bg-territory-brand text-territory-on-image"
                        : "border-territory-border bg-territory-surface text-territory-ink hover:border-territory-brand/50",
                    )}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        {quietHoursPairInvalid ? (
          <p id={errorId} className="mt-2 text-xs font-medium text-destructive" role="alert">
            Informe início e fim do horário silencioso, ou deixe os dois campos vazios.
          </p>
        ) : quietDaysInvalid ? (
          <p className="mt-2 text-xs font-medium text-destructive" role="alert">
            Selecione pelo menos um dia para aplicar o horário de silêncio.
          </p>
        ) : null}
      </>
    );
  };

  const saveButtonLabel = saveMutation.isPending
    ? "Salvando..."
    : isDirty
      ? "Salvar preferências"
      : "Preferências salvas";

  const renderSaveButton = (className: string) => (
    <Button
      onClick={() => {
        if (user) saveMutation.mutate({ userId: user.id, prefs: preferences });
      }}
      disabled={saveMutation.isPending || quietHoursInvalid || !isDirty}
      className={className}
    >
      {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
      {saveButtonLabel}
    </Button>
  );

  return (
    <>
      <Helmet>
        <meta name="robots" content="noindex, nofollow" />
        <title>Notificações | Achegue-se</title>
      </Helmet>

      <AccountSettingsShell
        title="Notificações"
        desktopTitle="Controle o que chega até você"
        mobileDescription="Escolha como receber novidades e avisos."
        desktopDescription="Escolha como e sobre o que deseja ser notificado."
      >
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <div className="grid gap-4 lg:block lg:rounded-2xl lg:border lg:border-territory-border lg:bg-territory-surface lg:px-5 lg:py-4">
            <section className="rounded-2xl border border-territory-border bg-territory-surface px-4 py-3 sm:px-5 sm:py-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
              <h2 className="font-heading text-sm font-bold text-territory-ink lg:text-base">Canais<span className="hidden lg:inline"> de notificação</span></h2>
              <div className="mt-1 lg:mt-2">
                <PreferenceRow
                  id="email"
                  icon={<Mail className="h-5 w-5" aria-hidden="true" />}
                  label="E-mail"
                  description="Receba avisos no seu e-mail."
                  checked={preferences.email_enabled}
                  onCheckedChange={(checked) => setPreferences({ ...preferences, email_enabled: checked })}
                />
                <PreferenceRow
                  id="inapp"
                  icon={<Smartphone className="h-5 w-5" aria-hidden="true" />}
                  label="No aplicativo"
                  description="Receba avisos dentro do Achegue-se."
                  checked={preferences.inapp_enabled}
                  onCheckedChange={(checked) => setPreferences({ ...preferences, inapp_enabled: checked })}
                />
              </div>
            </section>

            <section className="rounded-2xl border border-territory-border bg-territory-surface p-4 sm:p-5 lg:mt-2 lg:rounded-none lg:border-0 lg:border-t lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-3">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center text-territory-ink lg:rounded-xl lg:bg-territory-brand/10 lg:text-territory-brand">
                  <MonitorSmartphone className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-heading text-sm font-bold text-territory-ink lg:text-base">Neste dispositivo</h2>
                  <p className="mt-0.5 text-xs leading-4 text-territory-muted">Permissão e inscrição deste navegador.</p>
                </div>
              </div>

              <div className="mt-3"><PushNotificationSettings /></div>

              <details className="group mt-3 rounded-xl border border-territory-border bg-territory-surface">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-semibold text-territory-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand [&::-webkit-details-marker]:hidden">
                  <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">Preferência de push da conta</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-territory-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="border-t border-territory-border px-3">
                  <PreferenceRow
                    id="push"
                    icon={<Bell className="h-5 w-5" aria-hidden="true" />}
                    label="Receber push"
                    description="Ativa ou desativa avisos push para a sua conta."
                    checked={preferences.push_enabled}
                    onCheckedChange={(checked) => setPreferences({ ...preferences, push_enabled: checked })}
                  />
                </div>
              </details>
            </section>
          </div>

          <Surface className="px-4 py-3 sm:px-5 sm:py-4">
            <h2 className="font-heading text-sm font-bold text-territory-ink lg:text-base">Tipos de aviso<span className="hidden lg:inline"> / notificação</span></h2>
            <div className="mt-1 lg:mt-2">
              <PreferenceRow
                id="transactional"
                icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
                label="Avisos essenciais"
                description="Segurança, conta e confirmações essenciais."
                checked={preferences.transactional_enabled}
                disabled
              />
              <PreferenceRow
                id="social"
                icon={<UsersRound className="h-5 w-5" aria-hidden="true" />}
                label="Interações"
                description="Mensagens e interações da sua conta."
                checked={preferences.social_enabled}
                onCheckedChange={(checked) => setPreferences({ ...preferences, social_enabled: checked })}
              />
              <PreferenceRow
                id="system"
                icon={<Settings2 className="h-5 w-5" aria-hidden="true" />}
                label={<><span className="lg:hidden">Atualizações do sistema</span><span className="hidden lg:inline">Sistema</span></>}
                description="Atualizações e avisos importantes."
                checked={preferences.system_enabled}
                onCheckedChange={(checked) => setPreferences({ ...preferences, system_enabled: checked })}
              />
              <PreferenceRow
                id="marketing"
                icon={<Tag className="h-5 w-5" aria-hidden="true" />}
                label="Novidades e comunicações"
                description="Novidades e comunicações promocionais do Achegue-se."
                checked={preferences.marketing_enabled}
                onCheckedChange={(checked) => setPreferences({ ...preferences, marketing_enabled: checked })}
              />
            </div>
          </Surface>
        </div>

        <div className="mt-4 lg:hidden">
          <h2 className="mb-2 font-heading text-sm font-bold text-territory-ink">Horário de silêncio</h2>
          <details
            className="group rounded-2xl border border-territory-border bg-territory-surface"
            open={quietHoursInvalid || undefined}
          >
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand [&::-webkit-details-marker]:hidden">
              <Clock3 className="h-5 w-5 shrink-0 text-territory-ink" aria-hidden="true" />
              <span className={cn("min-w-0 flex-1 text-sm font-medium", quietHoursInvalid ? "text-destructive" : "text-territory-ink")}>{quietHoursSummary}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-territory-muted transition-transform group-open:rotate-90" aria-hidden="true" />
            </summary>
            <div className="border-t border-territory-border px-4 pb-4 pt-3">
              {renderQuietHoursControls("mobile")}
            </div>
          </details>
          <p className="mt-1 px-1 text-xs text-territory-muted">Horário local do dispositivo.</p>
          {renderSaveButton("mt-4 min-h-12 w-full bg-territory-sun text-territory-ink hover:bg-territory-sun/90 disabled:bg-territory-raised disabled:text-territory-muted")}
        </div>

        <Surface className="mt-4 hidden p-4 sm:p-5 lg:block">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-territory-brand/10 text-territory-brand">
              <Clock3 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading text-base font-bold text-territory-ink">Horário de silêncio</h2>
              <p className="mt-0.5 text-xs text-territory-muted">Defina quando avisos não urgentes devem ficar em silêncio.</p>
            </div>
          </div>
          <div className="mt-4">{renderQuietHoursControls("desktop")}</div>
        </Surface>

        <details className="group mt-4 rounded-2xl border border-territory-border bg-territory-surface">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold text-territory-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand [&::-webkit-details-marker]:hidden sm:px-5">
            <MessageCircleMore className="h-5 w-5 shrink-0 text-territory-brand" aria-hidden="true" />
            <span className="flex-1">Frequência dos avisos</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-territory-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="border-t border-territory-border px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
            <p className="text-sm text-territory-muted">Escolha se prefere avisos na hora ou em resumos.</p>
            <Select
              value={preferences.frequency}
              onValueChange={(value: NotificationPreferences["frequency"]) => setPreferences({ ...preferences, frequency: value })}
            >
              <SelectTrigger className="mt-3 h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="immediate">Imediato</SelectItem>
                <SelectItem value="daily">Resumo diário</SelectItem>
                <SelectItem value="weekly">Resumo semanal</SelectItem>
                <SelectItem value="never">Nunca</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </details>

        <div className="hidden lg:block">
          {renderSaveButton("mt-4 ml-auto flex min-h-12 w-auto min-w-44 bg-territory-sun text-territory-ink hover:bg-territory-sun/90 disabled:bg-territory-raised disabled:text-territory-muted")}
        </div>
      </AccountSettingsShell>
    </>
  );
}