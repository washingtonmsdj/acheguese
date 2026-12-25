import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { SEO } from "@/shared/components/seo/SEO";
import { useNavigate } from "react-router-dom";

import {
  InfoLinks,
  InfoSection,
  PublicInfoPageShell,
} from "@/app/components/public/PublicInfoPageShell";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { SessionState } from "@/core/session/state/SessionState";
import { DPO_REQUEST_ANTI_ABUSE_CONFIG } from "@/core/privacy/config/dpoAntiAbuse";
import { PrivacyService } from "@/core/privacy";
import { TurnstileWidget } from "@/shared/components/security/TurnstileWidget";
import { InlineFieldError } from "@/shared/components/ui/InlineFieldError";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import { getDpoEmail, getDpoName } from "@/shared/config/privacyContacts";
import { useToast } from "@/shared/hooks/use-toast";
import { buildMailtoUrl } from "@/shared/utils/contactLinks";
import { DPOContactSchema, type DPOContactInput } from "@/shared/validation/schemas/dpo.schema";

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "").trim();
const TURNSTILE_REQUIRED =
  DPO_REQUEST_ANTI_ABUSE_CONFIG.turnstileRequiredInProduction && import.meta.env.PROD;

const REQUEST_TYPE_OPTIONS = [
  {
    value: "access",
    label: "Solicitação de acesso",
    description: "Obter cópia dos dados pessoais tratados pela plataforma.",
  },
  {
    value: "correction",
    label: "Correção de dados",
    description: "Ajustar dados incompletos, inexatos ou desatualizados.",
  },
  {
    value: "anonymization",
    label: "Anonimização ou bloqueio",
    description: "Solicitar restrição de uso ou tratamento inadequado.",
  },
  {
    value: "portability",
    label: "Portabilidade",
    description: "Receber dados em formato adequado para migração.",
  },
  {
    value: "deletion",
    label: "Eliminação",
    description: "Solicitar exclusão dos dados quando a base legal permitir.",
  },
  {
    value: "information",
    label: "Informações sobre compartilhamento",
    description: "Entender com quem os dados podem ter sido compartilhados.",
  },
  {
    value: "consent_revocation",
    label: "Revogação de consentimento",
    description: "Retirar um consentimento dado anteriormente.",
  },
  {
    value: "automated_decision",
    label: "Revisão de decisão automatizada",
    description: "Questionar uma decisão tomada com apoio automatizado.",
  },
  {
    value: "violation_report",
    label: "Denúncia de violação",
    description: "Reportar problema ou incidente envolvendo dados pessoais.",
  },
  {
    value: "other",
    label: "Outro assunto",
    description: "Usar quando o pedido não se encaixa nas categorias acima.",
  },
] as const;

const RIGHTS = [
  "Acesso aos seus dados",
  "Correção de dados",
  "Anonimização, bloqueio ou eliminação",
  "Portabilidade",
  "Informações sobre compartilhamento",
  "Revogação de consentimento",
] as const;

export default function DPOContactPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const dpoEmail = getDpoEmail();
  const dpoName = getDpoName();
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [turnstileGeneration, setTurnstileGeneration] = useState(0);
  const turnstileEnabled = TURNSTILE_SITE_KEY.length > 0;
  const turnstileSatisfied = turnstileEnabled
    ? Boolean(turnstileToken)
    : !TURNSTILE_REQUIRED;

  // Identidade do titular: nome do perfil pessoal e e-mail da sessão, lidos
  // do mesmo SSOT que useAuth consome. (user_metadata nunca trouxe full_name:
  // o produtor só expõe city/neighborhood, então o pré-preenchimento do nome
  // era código morto.)
  const [sessionProfiles, setSessionProfiles] = useState(
    () => SessionState.getState().profiles,
  );
  useEffect(
    () =>
      SessionState.subscribe(() =>
        setSessionProfiles(SessionState.getState().profiles),
      ),
    [],
  );
  const personalProfile = user
    ? sessionProfiles.find(
        (profile) => profile.profileType === "personal" && profile.userId === user.id,
      )
    : undefined;
  const defaultName = personalProfile?.displayName ?? "";
  const defaultEmail = user?.email || "";

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    formState: { errors, dirtyFields },
  } = useForm<DPOContactInput>({
    resolver: zodResolver(DPOContactSchema),
    mode: "onBlur",
    defaultValues: {
      name: defaultName,
      email: defaultEmail,
      subject: "",
      requestType: undefined,
      message: "",
    },
  });

  // A sessão pode carregar (ou trocar/sair) depois do mount: defaultValues
  // congela a identidade do primeiro render. Sem isto, o titular logado
  // encontra o formulário vazio — ou, pior, com nome/e-mail da conta
  // anterior, e o pedido LGPD sai atribuído à pessoa errada.
  const identityUserId = user?.id ?? null;
  const syncedIdentityRef = useRef(identityUserId);
  useEffect(() => {
    if (syncedIdentityRef.current !== identityUserId && syncedIdentityRef.current !== null) {
      // Troca de conta/logout: a identidade anterior não pode permanecer,
      // mesmo se tiver sido editada. (Anônimo → logado cai no pré-preenchimento
      // abaixo, que respeita o que já foi digitado.)
      syncedIdentityRef.current = identityUserId;
      setValue("name", defaultName, { shouldDirty: false });
      setValue("email", defaultEmail, { shouldDirty: false });
      return;
    }
    // Mesma identidade (ou sessão chegando após mount anônimo): pré-preenche
    // só o que o titular ainda não digitou.
    syncedIdentityRef.current = identityUserId;
    if (!dirtyFields.name && defaultName) {
      setValue("name", defaultName, { shouldDirty: false });
    }
    if (!dirtyFields.email && defaultEmail) {
      setValue("email", defaultEmail, { shouldDirty: false });
    }
  }, [identityUserId, defaultName, defaultEmail, dirtyFields.name, dirtyFields.email, setValue]);
  const requestType = watch("requestType");
  const requestTypeHint = REQUEST_TYPE_OPTIONS.find(
    (option) => option.value === requestType,
  )?.description;

  const resetTurnstile = () => {
    setTurnstileToken(null);
    setTurnstileError(null);
    setTurnstileGeneration((current) => current + 1);
  };

  const contactMutation = useMutation({
    mutationFn: async (data: DPOContactInput) => {
      await PrivacyService.createDPORequest({
        requesterName: data.name,
        requesterEmail: data.email,
        subject: data.subject,
        requestType: data.requestType,
        message: data.message,
        honeypot,
        turnstileToken,
      });
    },
    onSuccess: () => {
      toast({
        title: "Solicitação enviada",
        description:
          "Recebemos sua solicitação. Ela será analisada conforme o direito exercido e os prazos aplicáveis da LGPD.",
      });

      reset({
        name: defaultName,
        email: defaultEmail,
        subject: "",
        requestType: undefined,
        message: "",
      });
      setHoneypot("");
      resetTurnstile();
    },
    onError: () => {
      if (turnstileToken) resetTurnstile();
      const fallbackMessage = dpoEmail
        ? `Tente novamente ou envie diretamente para ${dpoEmail}.`
        : "Tente novamente pelo formulário mais tarde.";

      toast({
        title: "Erro ao enviar",
        description: `Não foi possível registrar sua solicitação. ${fallbackMessage}`,
        variant: "destructive",
      });
    },
  });

  const onValid = (data: DPOContactInput) => {
    if (TURNSTILE_REQUIRED && !turnstileEnabled) {
      setTurnstileError(
        "Canal temporariamente indisponível: proteção anti-spam não configurada.",
      );
      return;
    }
    if (turnstileEnabled && !turnstileToken) {
      setTurnstileError("Confirme a verificação anti-spam antes de enviar.");
      return;
    }
    setTurnstileError(null);
    contactMutation.mutate(data);
  };

  return (
    <>
      <SEO title="Contato com o encarregado de dados" description="Canal oficial para pedidos de titular, denúncias e temas de tratamento de dados." url="/dpo" />

      <PublicInfoPageShell
        subject="desapego"
        title="Seus dados pessoais"
        description="Peça acesso, correção ou exclusão, ou avise sobre um problema com dados."
        onBack={() => navigate(-1)}
      >
        <InfoSection title="Enviar solicitação">
          <p>
            Pedidos são analisados conforme o direito exercido. Para confirmar se
            tratamos seus dados e dar acesso a eles, a LGPD prevê resposta
            simplificada imediata ou declaração completa em até 15 dias.
          </p>
          <form onSubmit={handleSubmit(onValid)} className="info-form">
            <div className="info-trap" aria-hidden="true">
              <Label htmlFor="dpo-website">Website</Label>
              <Input
                id="dpo-website"
                name="website"
                value={honeypot}
                onChange={(event) => setHoneypot(event.target.value)}
                tabIndex={-1}
                autoComplete="off"
              />
            </div>

            <div>
              <Label htmlFor="name">Nome completo</Label>
              <Input id="name" autoComplete="name" {...register("name")} />
              <InlineFieldError message={errors.name?.message} />
            </div>
            <div>
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                {...register("email")}
              />
              <InlineFieldError message={errors.email?.message} />
            </div>

            <div>
              <Label htmlFor="requestType">Tipo de pedido</Label>
              <Controller
                name="requestType"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="requestType">
                      <SelectValue placeholder="Escolha o tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      {REQUEST_TYPE_OPTIONS.map((option) => (
                        <SelectItem
                          key={option.value}
                          value={option.value}
                          textValue={option.label}
                          className="min-h-11"
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {requestTypeHint ? (
                <p className="mt-1.5 text-[0.9375rem]">{requestTypeHint}</p>
              ) : null}
              <InlineFieldError message={errors.requestType?.message} />
            </div>

            <div>
              <Label htmlFor="subject">Assunto</Label>
              <Input
                id="subject"
                {...register("subject")}
                placeholder="Resumo curto do pedido"
              />
              <InlineFieldError message={errors.subject?.message} />
            </div>

            <div>
              <Label htmlFor="message">Mensagem</Label>
              <Textarea
                id="message"
                rows={6}
                placeholder="Conte o que você precisa e quais dados estão envolvidos."
                {...register("message")}
              />
              <InlineFieldError message={errors.message?.message} />
            </div>

            {turnstileEnabled ? (
              <div>
                <TurnstileWidget
                  key={turnstileGeneration}
                  siteKey={TURNSTILE_SITE_KEY}
                  action={DPO_REQUEST_ANTI_ABUSE_CONFIG.turnstileAction}
                  onVerify={(token) => {
                    setTurnstileToken(token);
                    setTurnstileError(null);
                  }}
                  onExpire={() => setTurnstileToken(null)}
                  onError={() => {
                    setTurnstileToken(null);
                    setTurnstileError("Não foi possível carregar a verificação anti-spam.");
                  }}
                />
                {turnstileError ? (
                  <p className="mt-2 !text-destructive" role="alert">
                    {turnstileError}
                  </p>
                ) : null}
              </div>
            ) : TURNSTILE_REQUIRED ? (
              <p className="!text-destructive" role="alert">
                Canal temporariamente indisponível: proteção anti-spam não configurada.
              </p>
            ) : null}

            <button
              type="submit"
              className="info-button"
              disabled={contactMutation.isPending || !turnstileSatisfied}
            >
              {contactMutation.isPending ? "Enviando…" : "Enviar solicitação"}
            </button>
          </form>
        </InfoSection>

        <InfoSection title="Quem responde">
          <p>
            {dpoName
              ? `Encarregado de dados: ${dpoName}.`
              : "O nome do encarregado de dados ainda não foi publicado."}
          </p>
          {dpoEmail ? (
            <p>
              <a
                href={buildMailtoUrl(dpoEmail) ?? undefined}
                className="break-all"
              >
                {dpoEmail}
              </a>
            </p>
          ) : null}
          <p>
            Se a resposta não resolver, você pode procurar a{" "}
            <a
              href="https://www.gov.br/anpd/pt-br"
              target="_blank"
              rel="noopener noreferrer"
            >
              ANPD, a Autoridade Nacional de Proteção de Dados
            </a>
            .
          </p>
        </InfoSection>

        <InfoSection title="Seus direitos">
          <p>
            A LGPD garante, entre outros: {RIGHTS.join(", ").toLocaleLowerCase("pt-BR")}.
            Este canal cobre os arts. 18, 19 e 41 da lei.
          </p>
        </InfoSection>

        <InfoSection title="Leia também">
          <InfoLinks
            links={[
              {
                label: "Privacidade da conta",
                detail: "Baixar ou apagar seus dados pela própria conta",
                to: "/conta/privacidade",
              },
              { label: "Política de privacidade", to: "/privacidade" },
              { label: "Termos de uso", to: "/termos" },
            ]}
          />
        </InfoSection>
      </PublicInfoPageShell>
    </>
  );
}
