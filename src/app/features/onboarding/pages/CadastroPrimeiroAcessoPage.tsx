import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useNavigate } from "react-router-dom";

import { AuthBrandHeader } from "@/app/components/auth/AuthBrandHeader";
import { AuthConceptIcon } from "@/app/components/auth/AuthConceptIcon";
import { AuthFooter } from "@/app/components/auth/AuthFooter";
import {
  AUTH_FIRST_ACCESS_SESSION_SETTLE_MS,
  buildEmailConfirmationLoginPath,
} from "@/core/auth/constants/authFlow";
import { useAuth } from "@/core/auth/hooks/useAuth";
import {
  completeFirstAccessJourney,
  getSignupJourneyReturnTarget,
} from "@/core/auth/utils/authJourney";
import { getAuthReturnContext } from "@/core/auth/utils/authReturnContext";
import { useLocationCascade } from "@/core/location/hooks/useLocationCascade";
import { profileService } from "@/core/profiles/services/ProfileService";
import type { ProfileRow } from "@/core/profiles/services/types";
import { useIdentityAvailability } from "@/core/public-identity/hooks/useIdentityAvailability";
import { normalizePublicUsernameDraft } from "@/core/public-identity/utils/usernameDraft";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { SUPPORT_PATH } from "@/shared/constants/legal";
import { useToast } from "@/shared/hooks/use-toast";

interface TerritoryOption {
  id: string;
  name: string;
}

interface ConceptSelectProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  options: TerritoryOption[];
  disabled?: boolean;
  onChange: (value: string) => void;
}

const GENERATED_USERNAME_SUFFIX = /_[0-9a-f]{8}$/i;

function getUsernameAvailabilityCopy(status?: string, fallback?: string): string {
  if (fallback) return fallback;
  switch (status) {
    case "taken":
      return "Este nome de usuário já está em uso.";
    case "reserved":
      return "Este nome de usuário é reservado.";
    case "invalid":
      return "Escolha outro nome de usuário.";
    default:
      return "Não foi possível confirmar a disponibilidade.";
  }
}

/**
 * Controle nativo do fluxo de primeiro acesso.
 * O indicador é desenhado com bordas CSS para manter esta superfície sem SVG
 * ou pacote de ícones genérico e preservar semântica/acessibilidade do select.
 */
function ConceptSelect({
  id,
  label,
  value,
  placeholder,
  options,
  disabled = false,
  onChange,
}: ConceptSelectProps) {
  return (
    <div>
      <label className="mb-1 block text-[13px] font-semibold text-territory-ink" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full appearance-none rounded-md border border-territory-border bg-territory-surface px-3 pr-10 text-[13px] text-territory-ink shadow-none outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/20 disabled:cursor-not-allowed disabled:bg-territory-raised disabled:text-territory-muted"
        >
          <option value="">{placeholder}</option>
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 h-2 w-2 -translate-y-[65%] rotate-45 border-b-2 border-r-2 border-muted-foreground"
        />
      </div>
    </div>
  );
}

export default function CadastroPrimeiroAcessoPage() {
  const { refreshUser } = useAuth();
  const { user, isLoading: sessionLoading } = useSessionContext();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState(false);
  const [showTerritoryForm, setShowTerritoryForm] = useState(false);
  const [stateId, setStateId] = useState("");
  const [cityId, setCityId] = useState("");
  const [neighborhoodId, setNeighborhoodId] = useState("");
  const [saving, setSaving] = useState(false);
  const [territorySaved, setTerritorySaved] = useState(false);
  const [editingUsername, setEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [savingUsername, setSavingUsername] = useState(false);
  const territorySaveInFlight = useRef(false);
  const usernameSaveInFlight = useRef(false);
  const profileLoadVersion = useRef(0);
  const prefilledTerritoryProfileId = useRef<string | null>(null);
  const territoryEditedByUser = useRef(false);
  const sessionUserIdRef = useRef<string | null>(null);
  sessionUserIdRef.current = user?.id ?? null;

  const redirectTo = useMemo(() => getSignupJourneyReturnTarget(), []);
  const returnContext = useMemo(() => getAuthReturnContext(redirectTo), [redirectTo]);
  const hasReturnContext = redirectTo !== "/";
  const isConversationReturn =
    returnContext.kind === "business" || returnContext.kind === "conversation";
  const returnCardTitle = isConversationReturn
    ? "Sua conversa está esperando"
    : `Continue para ${returnContext.label}`;
  const returnCardDescription =
    returnContext.kind === "business"
      ? `Continue de onde parou com ${returnContext.label}.`
      : returnContext.kind === "conversation"
        ? "Continue de onde parou nas suas conversas."
        : `Volte para ${returnContext.label} sem precisar completar seu perfil agora.`;
  const returnButtonLabel = isConversationReturn
    ? "Continuar para a conversa"
    : `Continuar para ${returnContext.label}`;
  const returnIcon =
    returnContext.kind === "conversation"
      ? "chat"
      : returnContext.kind === "account"
        ? "person"
        : returnContext.kind === "community"
          ? "users"
          : returnContext.kind === "business"
            ? "store"
            : "chat";

  const { states, cities, neighborhoods, loadingStates, loadingCities, loadingNeighborhoods } =
    useLocationCascade(stateId || null, cityId || null);
  const usernameAvailability = useIdentityAvailability({
    entityType: "profile",
    excludeEntityId: profile?.id,
    debounceMs: 420,
  });

  const loadProfile = useCallback(async () => {
    if (!user) return;
    const ownerUserId = user.id;
    const loadVersion = ++profileLoadVersion.current;
    setLoadingProfile(true);
    setProfileLoadError(false);
    try {
      // O passo final edita o perfil pessoal, nunca o perfil ativo: com uma
      // empresa ativa, o alvo ativo sobrescreveria território/@usuário dela.
      const result = await profileService.getProfileByType(ownerUserId, "personal");
      if (loadVersion !== profileLoadVersion.current) return;
      if (!result || result.profile_type !== "personal" || result.user_id !== ownerUserId) {
        setProfile(null);
        setProfileLoadError(true);
        return;
      }
      setProfile(result);
      setTerritorySaved(
        Boolean(
          result.location_id ||
            result.main_territory_location_id ||
            (result.city && result.neighborhood),
        ),
      );
    } catch {
      if (loadVersion !== profileLoadVersion.current) return;
      setProfile(null);
      setProfileLoadError(true);
    } finally {
      if (loadVersion === profileLoadVersion.current) {
        setLoadingProfile(false);
      }
    }
  }, [user]);

  useEffect(() => {
    if (sessionLoading) return;
    if (user) {
      void loadProfile();
      return;
    }

    // Signup can already have a valid Supabase session while the canonical
    // auth-state observer is still publishing it to SessionState. Keep the
    // existing preparation UI during that bounded window instead of sending a
    // successfully authenticated account back to confirmation by mistake.
    const timeout = window.setTimeout(() => {
      navigate(buildEmailConfirmationLoginPath(), { replace: true });
    }, AUTH_FIRST_ACCESS_SESSION_SETTLE_MS);

    return () => window.clearTimeout(timeout);
  }, [loadProfile, navigate, sessionLoading, user]);

  // Reentrada idempotente: pré-preenche estado/cidade/bairro já salvos no
  // perfil pessoal (nomes + location_id) uma única vez por perfil, sem
  // sobrescrever edição posterior do usuário.
  useEffect(() => {
    if (!profile || territoryEditedByUser.current || prefilledTerritoryProfileId.current === profile.id) return;
    if (!profile.state && !profile.city && !profile.location_id) {
      prefilledTerritoryProfileId.current = profile.id;
      return;
    }
    if (!stateId) {
      const savedState = states.find((item) => item.name === profile.state);
      if (savedState) setStateId(savedState.id);
      return;
    }
    if (!cityId) {
      const savedCity = cities.find((item) => item.name === profile.city);
      if (savedCity) setCityId(savedCity.id);
      return;
    }
    if (!neighborhoodId) {
      const savedNeighborhood = neighborhoods.find(
        (item) =>
          item.id === profile.location_id ||
          item.id === profile.main_territory_location_id ||
          item.name === profile.neighborhood,
      );
      if (savedNeighborhood) {
        setNeighborhoodId(savedNeighborhood.id);
        prefilledTerritoryProfileId.current = profile.id;
      }
      return;
    }
    prefilledTerritoryProfileId.current = profile.id;
  }, [cities, cityId, neighborhoodId, neighborhoods, profile, stateId, states]);

  const leaveFirstAccess = (target: string) => {
    completeFirstAccessJourney();
    navigate(target, { replace: true });
  };

  const saveTerritory = async () => {
    if (territorySaveInFlight.current) return;
    if (!profile || !stateId || !cityId || !neighborhoodId) {
      toast({
        title: "Escolha estado, cidade e bairro",
        variant: "destructive",
      });
      return;
    }

    const state = states.find((item) => item.id === stateId);
    const city = cities.find((item) => item.id === cityId);
    const neighborhood = neighborhoods.find((item) => item.id === neighborhoodId);
    if (!state || !city || !neighborhood) return;

    territorySaveInFlight.current = true;
    setSaving(true);
    const ownerUserId = profile.user_id;
    try {
      const updated = await profileService.updateProfile(profile.id, {
        state: state.name,
        city: city.name,
        neighborhood: neighborhood.name,
        location_id: neighborhood.id,
        main_territory_location_id: neighborhood.id,
        // Nunca rebaixar visibilidade já escolhida; "hidden" é só o padrão
        // do primeiro salvamento, quando ainda não há valor.
        ...(profile.public_location_visibility == null
          ? { public_location_visibility: "hidden" as const }
          : {}),
      });
      if (sessionUserIdRef.current !== ownerUserId) return;
      setProfile(updated);
      await refreshUser();
      setTerritorySaved(true);
      setShowTerritoryForm(false);
      toast({ title: "Território atualizado" });
    } catch {
      toast({
        title: "Não foi possível salvar agora",
        description: "Você pode tentar novamente ou completar seu perfil depois.",
        variant: "destructive",
      });
    } finally {
      territorySaveInFlight.current = false;
      setSaving(false);
    }
  };

  const beginUsernameEdit = () => {
    if (!profile) return;
    setUsernameDraft(normalizePublicUsernameDraft(profile.username ?? ""));
    usernameAvailability.reset();
    setEditingUsername(true);
  };

  const cancelUsernameEdit = () => {
    usernameAvailability.reset();
    setUsernameDraft("");
    setEditingUsername(false);
  };

  const saveUsername = async () => {
    if (!profile || usernameSaveInFlight.current) return;
    const normalized = normalizePublicUsernameDraft(usernameDraft);
    if (normalized.length < 3) {
      toast({
        title: "Escolha um @usuário válido",
        description: "Use pelo menos 3 caracteres.",
        variant: "destructive",
      });
      return;
    }

    usernameSaveInFlight.current = true;
    setSavingUsername(true);
    try {
      const availability = await usernameAvailability.check(normalized);
      if (!availability || availability.status !== "available") {
        toast({
          title:
            availability?.status === "error"
              ? "Não foi possível verificar o @usuário"
              : "Este @usuário não está disponível",
          description: getUsernameAvailabilityCopy(
            availability?.status,
            availability?.message,
          ),
          variant: "destructive",
        });
        return;
      }

      const ownerUserId = profile.user_id;
      const updated = await profileService.updateProfile(profile.id, {
        username: normalized,
      });
      if (sessionUserIdRef.current !== ownerUserId) return;
      setProfile(updated);
      setUsernameDraft(normalized);
      setEditingUsername(false);
      usernameAvailability.reset();
      await refreshUser();
      toast({ title: "Nome de usuário atualizado" });
    } catch {
      toast({
        title: "Não foi possível atualizar o @usuário",
        description: "Nada foi alterado. Tente novamente ou faça isso depois em Meus perfis.",
        variant: "destructive",
      });
    } finally {
      usernameSaveInFlight.current = false;
      setSavingUsername(false);
    }
  };

  if (sessionLoading || loadingProfile) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-territory-canvas text-territory-muted">
        <div role="status" className="flex items-center gap-3 text-sm">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-territory-border border-t-territory-brand motion-reduce:animate-none" />
          Preparando sua conta…
        </div>
      </div>
    );
  }

  if (profileLoadError || !profile) {
    return (
      <>
        <Helmet>
          <title>Preparar perfil | Achegue-se</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        <div className="auth-concept-canvas community-scope community-subject min-h-[100dvh]">
          <AuthBrandHeader showBack={false} />
          <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[430px] px-6 pb-8 pt-6 focus:outline-none">
            <section className="rounded-2xl border border-territory-border bg-territory-surface p-5 shadow-md">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning/10 text-warning">
                <AuthConceptIcon name="info" />
              </span>
              <h1 className="mt-4 font-heading text-[25px] font-semibold tracking-[-0.02em] text-territory-ink">Seu acesso foi confirmado.</h1>
              <p className="mt-2 text-[13px] leading-5 text-territory-muted">
                Ainda não conseguimos carregar seu perfil pessoal. Isso pode acontecer por alguns segundos logo após a criação da conta.
              </p>
              <button
                type="button"
                onClick={() => void loadProfile()}
                className="mt-5 h-12 w-full rounded-xl bg-territory-brand text-[14px] font-semibold text-territory-on-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                Tentar carregar novamente
              </button>
              <Link
                to={SUPPORT_PATH}
                className="mx-auto mt-3 flex min-h-10 w-fit items-center gap-2 rounded px-2 text-[13px] text-territory-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
              >
                <AuthConceptIcon name="help" />
                Preciso de ajuda
              </Link>
            </section>
          </main>
          <AuthFooter />
        </div>
      </>
    );
  }

  const displayName = profile.display_name || profile.name || user?.email?.split("@")[0] || "você";
  const usernameValue = normalizePublicUsernameDraft(profile.username ?? "");
  const username = usernameValue ? `@${usernameValue}` : null;
  const shouldOfferUsernameChoice =
    !usernameValue || GENERATED_USERNAME_SUFFIX.test(usernameValue);
  const availabilityMatchesDraft =
    usernameAvailability.result?.identifier === usernameDraft;

  return (
    <>
      <Helmet>
        <title>Primeiro acesso | Achegue-se</title>
        <meta
          name="description"
          content="Conclua seu primeiro acesso, retome o que estava fazendo e informe seu território se quiser."
        />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div className="auth-concept-canvas community-scope community-subject min-h-[100dvh]">
        <AuthBrandHeader showBack={false} />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[430px] px-6 pb-7 pt-2 focus:outline-none lg:max-w-[760px] lg:pt-7"
        >
          <div className="text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success">
              <span style={{ transform: "scale(1.35)" }}><AuthConceptIcon name="check" /></span>
            </span>
            <h1 className="mt-3 font-heading text-[28px] font-semibold leading-tight tracking-[-0.02em] text-territory-ink lg:text-[34px]">
              Tudo pronto, {displayName.split(" ")[0]}.
            </h1>
            <p className="mt-1 text-[13px] text-territory-muted">Sua conta foi criada com sucesso.</p>
          </div>

          <div className="lg:mt-6 lg:grid lg:grid-cols-[0.9fr_1.1fr] lg:gap-4">
            <div>
              <section className="mt-4 rounded-xl border border-territory-border bg-territory-surface p-3 lg:mt-0 lg:p-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-territory-brand/10 text-territory-brand">
                    <AuthConceptIcon name="person" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-territory-ink">{displayName}</p>
                    {username ? <p className="truncate text-[13px] text-territory-muted">{username}</p> : null}
                    <p className="text-[13px] text-territory-muted">Perfil pessoal</p>
                  </div>
                </div>

                {shouldOfferUsernameChoice && !editingUsername ? (
                  <div className="mt-3 rounded-lg bg-territory-raised px-3 py-2.5">
                    <p className="text-[13px] leading-[18px] text-territory-muted">
                      O identificador atual foi criado automaticamente. Você pode escolher um @usuário mais fácil de lembrar agora.
                    </p>
                    <button
                      type="button"
                      onClick={beginUsernameEdit}
                      className="mt-1 min-h-8 rounded px-1 text-[13px] font-semibold text-territory-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
                    >
                      Escolher meu @usuário
                    </button>
                  </div>
                ) : null}

                {editingUsername ? (
                  <div className="mt-3 rounded-lg border border-territory-border bg-territory-canvas p-3">
                    <label htmlFor="first-access-username" className="text-[13px] font-semibold text-territory-ink">
                      Seu @usuário
                    </label>
                    <div className="relative mt-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-territory-muted">@</span>
                      <input
                        id="first-access-username"
                        value={usernameDraft}
                        maxLength={30}
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        disabled={savingUsername}
                        aria-describedby="first-access-username-status"
                        onChange={(event) => {
                          const normalized = normalizePublicUsernameDraft(
                            event.target.value,
                          );
                          setUsernameDraft(normalized);
                          if (normalized.length >= 3) {
                            usernameAvailability.checkDebounced(normalized);
                          } else {
                            usernameAvailability.reset();
                          }
                        }}
                        className="h-10 w-full rounded-md border border-territory-border bg-territory-surface pl-8 pr-3 text-[14px] text-territory-ink outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/20 disabled:bg-territory-raised"
                      />
                    </div>
                    <div id="first-access-username-status" aria-live="polite" className="mt-1 min-h-4 text-[13px] leading-[18px]">
                      {usernameAvailability.isChecking ? (
                        <span className="text-territory-muted">Verificando disponibilidade…</span>
                      ) : availabilityMatchesDraft && usernameAvailability.result?.status === "available" ? (
                        <span className="font-medium text-success">Nome de usuário disponível.</span>
                      ) : availabilityMatchesDraft && usernameAvailability.result?.status !== "available" ? (
                        <span className="text-destructive">
                          {getUsernameAvailabilityCopy(
                            usernameAvailability.result?.status,
                            usernameAvailability.result?.message,
                          )}
                        </span>
                      ) : (
                        <span className="text-territory-muted">Use letras, números e _.</span>
                      )}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void saveUsername()}
                        disabled={savingUsername || usernameAvailability.isChecking || usernameDraft.length < 3}
                        className="min-h-11 flex-1 rounded-xl bg-territory-brand px-3 text-[13px] font-semibold text-territory-on-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 disabled:opacity-55"
                      >
                        {savingUsername ? "Salvando…" : "Salvar @usuário"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelUsernameEdit}
                        disabled={savingUsername}
                        className="h-9 rounded-lg border border-territory-border bg-territory-surface px-3 text-[13px] font-semibold text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 disabled:opacity-55"
                      >
                        Agora não
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>

              {hasReturnContext ? (
                <section className="mt-3 rounded-xl bg-success/10 p-3 lg:p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-success/10 text-success">
                      <AuthConceptIcon name={returnIcon} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-territory-ink">{returnCardTitle}</p>
                      <p className="text-[13px] leading-[18px] text-territory-muted">{returnCardDescription}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => leaveFirstAccess(redirectTo)}
                    className="mt-3 min-h-11 w-full rounded-xl bg-territory-brand px-3 text-[13px] font-semibold text-territory-on-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {returnButtonLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => leaveFirstAccess(redirectTo)}
                    className="mx-auto mt-1 block min-h-9 rounded px-2 text-[13px] text-territory-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
                  >
                    Completar meu perfil depois
                  </button>
                </section>
              ) : (
                <Link
                  to="/"
                  onClick={() => completeFirstAccessJourney()}
                  className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-territory-brand text-[13px] font-semibold text-territory-on-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
                >
                  Explorar o Achegue-se
                </Link>
              )}

              <Link to="/conta" onClick={() => completeFirstAccessJourney()} className="mt-3 flex min-h-11 items-center gap-3 rounded-xl bg-territory-raised px-3 text-[13px] font-medium text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
                <AuthConceptIcon name="users" className="text-territory-brand" />
                Outros perfis ficam em Meus perfis.
              </Link>
            </div>

            <section className="mt-3 rounded-xl border border-territory-border bg-territory-surface p-3 lg:mt-0 lg:p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-territory-brand/10 text-territory-brand">
                  <AuthConceptIcon name="pin" />
                </span>
                <div className="flex-1">
                  <p className="text-[13px] font-semibold text-territory-ink">Seu vínculo com o território</p>
                  <p className="mt-0.5 text-[13px] leading-[18px] text-territory-muted">
                    Conte pra gente sua cidade e bairro para ver conteúdos mais relevantes.
                  </p>
                </div>
              </div>

              {territorySaved ? (
                <div role="status" className="mt-3 rounded-lg bg-success/10 px-3 py-2 text-[13px] font-medium text-success">
                  Cidade e bairro salvos
                  {profile.city && profile.neighborhood
                    ? `: ${profile.city} · ${profile.neighborhood}`
                    : ""}
                  .
                </div>
              ) : null}

              {showTerritoryForm ? (
                <div className="mt-4 space-y-3">
                  <ConceptSelect
                    id="first-access-state"
                    label="Estado"
                    value={stateId}
                    placeholder={loadingStates ? "Carregando…" : "Selecione"}
                    options={states}
                    disabled={loadingStates || saving}
                    onChange={(value) => {
                      territoryEditedByUser.current = true;
                      setStateId(value);
                      setCityId("");
                      setNeighborhoodId("");
                    }}
                  />
                  <ConceptSelect
                    id="first-access-city"
                    label="Cidade"
                    value={cityId}
                    placeholder={loadingCities ? "Carregando…" : "Selecione"}
                    options={cities}
                    disabled={!stateId || loadingCities || saving}
                    onChange={(value) => {
                      territoryEditedByUser.current = true;
                      setCityId(value);
                      setNeighborhoodId("");
                    }}
                  />
                  <ConceptSelect
                    id="first-access-neighborhood"
                    label="Bairro"
                    value={neighborhoodId}
                    placeholder={loadingNeighborhoods ? "Carregando…" : "Selecione"}
                    options={neighborhoods}
                    disabled={!cityId || loadingNeighborhoods || saving}
                    onChange={(value) => {
                      territoryEditedByUser.current = true;
                      setNeighborhoodId(value);
                    }}
                  />
                  <button type="button" onClick={() => void saveTerritory()} disabled={saving || !neighborhoodId} className="min-h-11 w-full rounded-xl bg-territory-brand text-[13px] font-semibold text-territory-on-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 disabled:opacity-55">
                    {saving ? "Salvando…" : "Salvar cidade e bairro"}
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  <button type="button" onClick={() => setShowTerritoryForm(true)} className="h-10 w-full rounded-lg border border-territory-border bg-territory-surface text-[13px] font-semibold text-territory-ink transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
                    {territorySaved ? "Alterar cidade e bairro" : "Informar cidade e bairro"}
                  </button>
                  <button type="button" onClick={() => leaveFirstAccess(redirectTo)} className="h-10 w-full rounded-lg border border-territory-border bg-territory-surface text-[13px] font-semibold text-territory-ink transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
                    Agora não
                  </button>
                </div>
              )}
              <p className="mt-2 text-[13px] leading-[18px] text-territory-muted">Você pode explorar o Achegue-se mesmo morando em outro lugar.</p>
            </section>
          </div>
        </main>
        <AuthFooter />
      </div>
    </>
  );
}
