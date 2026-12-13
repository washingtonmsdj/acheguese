import { useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { SALVADOR_COMMUNITY_LAUNCH_CLUSTER } from "@/core/community/config/communityLaunch";
import {
  LAUNCH_CITY_PATH,
  TERRITORY_CONFIG,
} from "@/core/routing/config/territory";
import {
  registerCommunityInterest,
  type CommunityInterestRole,
} from "@/core/routing/services";
import { COMMUNITY_INTEREST_ANTI_ABUSE_CONFIG } from "@/shared/config/security.config";
import { TurnstileWidget } from "@/shared/components/security/TurnstileWidget";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { cn } from "@/shared/utils/cn";
import { slugifyTerritory } from "@/shared/utils/slugify";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const TURNSTILE_SITE_KEY = (
  import.meta.env.VITE_TURNSTILE_SITE_KEY ?? ""
).trim();
const TURNSTILE_REQUIRED =
  COMMUNITY_INTEREST_ANTI_ABUSE_CONFIG.turnstileRequiredInProduction &&
  import.meta.env.PROD;

type TerritoryOption = {
  label: string;
  slug: string;
};

const OTHER_NEIGHBORHOODS = [
  "Pituba",
  "Barra",
  "Rio Vermelho",
  "Ondina",
  "Pernambués",
  "Itapuã",
  "Brotas",
  "Liberdade",
  "Cajazeiras",
] as const;

const launchGroupOption: TerritoryOption | null =
  TERRITORY_CONFIG.launch.community.slug
    ? {
        label: TERRITORY_CONFIG.launch.community.name,
        slug: TERRITORY_CONFIG.launch.community.slug,
      }
    : null;

const TERRITORY_OPTIONS: readonly TerritoryOption[] = [
  ...(launchGroupOption ? [launchGroupOption] : []),
  ...SALVADOR_COMMUNITY_LAUNCH_CLUSTER.map(({ name, slug }) => ({
    label: name,
    slug,
  })),
  ...OTHER_NEIGHBORHOODS.map((label) => ({
    label,
    slug: slugifyTerritory(label),
  })),
];

const ROLE_OPTIONS: { value: CommunityInterestRole; label: string }[] = [
  { value: "morador", label: "Sou morador" },
  { value: "comerciante", label: "Tenho negócio" },
  { value: "prestador", label: "Presto serviços" },
  { value: "visitante", label: "Frequento a região" },
];

type FormState = {
  name: string;
  contact: string;
  territorySlug: string;
  role: CommunityInterestRole;
};

type SubmitState =
  | { status: "idle"; message: null }
  | { status: "success"; message: string }
  | { status: "error"; message: string };

const INITIAL_FORM: FormState = {
  name: "",
  contact: "",
  territorySlug: "",
  role: "morador",
};

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function getPhoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

function buildRegistrationContact(contact: string): {
  email: string | null;
  phone: string | null;
  contactMode: "email" | "whatsapp";
} | null {
  const normalized = contact.trim();
  if (isEmail(normalized)) {
    return {
      email: normalized.toLowerCase(),
      phone: null,
      contactMode: "email",
    };
  }

  const digits = getPhoneDigits(normalized);
  if (digits.length >= 10 && digits.length <= 15) {
    return {
      email: null,
      phone: normalized,
      contactMode: "whatsapp",
    };
  }

  return null;
}

export default function PreLaunchWaitlist() {
  const mountedAtRef = useRef(Date.now());
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [turnstileGeneration, setTurnstileGeneration] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitState, setSubmitState] = useState<SubmitState>({
    status: "idle",
    message: null,
  });

  const contact = useMemo(
    () => buildRegistrationContact(form.contact),
    [form.contact],
  );
  const turnstileEnabled = TURNSTILE_SITE_KEY.length > 0;
  const turnstileSatisfied = turnstileEnabled
    ? Boolean(turnstileToken)
    : !TURNSTILE_REQUIRED;
  const canSubmit =
    form.name.trim().length >= 2 &&
    form.territorySlug.length > 0 &&
    Boolean(contact) &&
    !submitting;

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSubmitState({ status: "idle", message: null });
    if (key === "contact") setTurnstileError(null);
  }

  function resetTurnstile() {
    setTurnstileToken(null);
    setTurnstileGeneration((current) => current + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (
      Date.now() - mountedAtRef.current <
      COMMUNITY_INTEREST_ANTI_ABUSE_CONFIG.minimumFillMs
    ) {
      setSubmitState({
        status: "error",
        message: "Revise os dados antes de enviar.",
      });
      return;
    }

    const selectedTerritory = TERRITORY_OPTIONS.find(
      (option) => option.slug === form.territorySlug,
    );

    if (!canSubmit || !contact || !selectedTerritory) {
      setSubmitState({
        status: "error",
        message: "Informe nome, contato válido e bairro.",
      });
      return;
    }

    if (TURNSTILE_REQUIRED && !turnstileEnabled) {
      setTurnstileError(
        "Cadastro temporariamente indisponível: proteção anti-spam não configurada.",
      );
      return;
    }

    if (turnstileEnabled && !turnstileToken) {
      setTurnstileError("Confirme a verificação anti-spam para enviar.");
      return;
    }

    setSubmitting(true);
    try {
      const message = [
        `Bairro informado: ${selectedTerritory.label}`,
        `Tipo de contato: ${contact.contactMode === "email" ? "email" : "WhatsApp"}`,
        "Interesses: mobilidade local, gastronomia, feed do bairro, alertas, serviços e negócios locais.",
      ].join("\n");

      const result = await registerCommunityInterest({
        communityId: null,
        communitySlug: TERRITORY_CONFIG.launch.city || null,
        territoryPath: `${LAUNCH_CITY_PATH}/${selectedTerritory.slug}`,
        fullName: form.name.trim(),
        email: contact.email,
        phone: contact.phone,
        role: form.role,
        message,
        wantsUpdates: true,
        source: "prelaunch-home",
        honeypot,
        turnstileToken,
      });

      if (result.status === "already_registered") {
        setSubmitState({
          status: "success",
          message: "Você já está na lista. Vamos avisar assim que liberar.",
        });
        return;
      }

      if (result.status === "turnstile_failed") {
        resetTurnstile();
        setTurnstileError(
          "Não foi possível validar a proteção anti-spam. Tente novamente.",
        );
        return;
      }

      setForm(INITIAL_FORM);
      setSubmitState({
        status: "success",
        message: "Cadastro recebido. Vamos avisar quando o Achegue-se abrir.",
      });
    } catch (error) {
      if (turnstileToken) resetTurnstile();
      setSubmitState({
        status: "error",
        message:
          getFriendlyErrorMessage(error, "Não foi possível enviar agora. Tente novamente em instantes."),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      aria-label="Lista de espera"
      className="prelaunch-waitlist"
      onSubmit={handleSubmit}
      noValidate
    >
      <div className="hidden" aria-hidden="true">
        <Label htmlFor="company">Empresa</Label>
        <Input
          id="company"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(event) => setHoneypot(event.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="waitlist-name" className="prelaunch-label">
          Nome
        </Label>
        <Input
          id="waitlist-name"
          value={form.name}
          onChange={(event) => update("name", event.target.value)}
          autoComplete="name"
          placeholder="Seu nome"
          className="prelaunch-field"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="waitlist-contact" className="prelaunch-label">
          Email ou WhatsApp
        </Label>
        <Input
          id="waitlist-contact"
          value={form.contact}
          onChange={(event) => update("contact", event.target.value)}
          autoComplete="email"
          inputMode="text"
          placeholder="Email ou WhatsApp"
          className="prelaunch-field"
          aria-describedby="waitlist-contact-help"
          required
        />
        <p id="waitlist-contact-help" className="sr-only">
          Use um e-mail ou um WhatsApp com DDD.
        </p>
      </div>

      <div className="prelaunch-field-row">
        <div className="space-y-1.5">
          <Label htmlFor="waitlist-bairro" className="prelaunch-label">
            Bairro
          </Label>
          <select
            id="waitlist-bairro"
            value={form.territorySlug}
            onChange={(event) => update("territorySlug", event.target.value)}
            className="prelaunch-field"
            required
          >
            <option value="">Selecione</option>
            {TERRITORY_OPTIONS.map((option) => (
              <option key={option.slug} value={option.slug}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="waitlist-role" className="prelaunch-label">
            Perfil
          </Label>
          <select
            id="waitlist-role"
            value={form.role}
            onChange={(event) =>
              update("role", event.target.value as CommunityInterestRole)
            }
            className="prelaunch-field"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {turnstileEnabled ? (
        <div className="rounded-2xl border border-territory-border bg-territory-raised/55 p-2">
          <TurnstileWidget
            key={turnstileGeneration}
            siteKey={TURNSTILE_SITE_KEY}
            action={COMMUNITY_INTEREST_ANTI_ABUSE_CONFIG.turnstileAction}
            theme="light"
            className="min-h-[65px]"
            onVerify={(token) => {
              setTurnstileToken(token);
              setTurnstileError(null);
            }}
            onExpire={() => setTurnstileToken(null)}
            onError={() => {
              setTurnstileToken(null);
              setTurnstileError("Falha ao carregar a verificação anti-spam.");
            }}
          />
        </div>
      ) : TURNSTILE_REQUIRED ? (
        <p className="flex items-start gap-2 rounded-2xl border border-territory-error/20 bg-territory-error/10 px-3 py-2 text-sm leading-5 text-territory-error">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          Cadastro temporariamente indisponível: proteção anti-spam não
          configurada.
        </p>
      ) : null}

      {turnstileError ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-territory-warning/20 bg-territory-warning/10 px-3 py-2 text-sm leading-5 text-territory-warning"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {turnstileError}
        </p>
      ) : null}

      {submitState.message ? (
        <p
          role="status"
          aria-live="polite"
          className={cn(
            "flex items-start gap-2 rounded-2xl px-3 py-2 text-sm leading-5",
            submitState.status === "success"
              ? "border border-territory-success/20 bg-territory-success/10 text-territory-success"
              : "border border-territory-error/20 bg-territory-error/10 text-territory-error",
          )}
        >
          {submitState.status === "success" ? (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          )}
          {submitState.message}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={!canSubmit || !turnstileSatisfied}
        className="prelaunch-submit"
      >
        {submitting ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : null}
        Quero ser avisado
      </Button>
    </form>
  );
}
