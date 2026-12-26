/**
 * /conta/editar/:profileId - Editar perfil completo por tipo
 *
 * Segurança:
 *   - Verifica que o profileId pertence ao usuário logado (profiles.user_id = auth.uid)
 *   - Bloqueia acesso a perfis alheios com estado de erro explícito
 *   - Usa apenas service layer - zero acesso direto ao Supabase
 *
 * Campos base (todos os tipos) + campos específicos por tipo:
 *   business     -> legal_name, cnpj, company_type, industry, endereco, horarios
 *   professional -> profession, specialties, license, experience, services, rate
 *   driver       -> license, vehicle
 */

import { canVehicleCarryPassengers } from "@/core/mobility/core/VehicleServicePolicy";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { useProfileEditor } from "@/core/profiles";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AccountSettingsShell } from "@/modules/profile/components/AccountSettingsShell";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { ProfileUsernameSection } from "@/modules/profile/components/identity/ProfileUsernameSection";
import { LocationFields } from "@/modules/profile/components/edit-form/LocationFields";
import { useProfileUsernameSaveGuard } from "@/modules/profile/components/identity/useProfileUsernameSaveGuard";
import { IdentityChangeConfirmDialog } from "@/core/public-identity/components/IdentityChangeConfirmDialog";
import { useIdentitySaveLogger } from "@/core/public-identity/hooks/useIdentitySaveLogger";
import { getProfileTypeLabel } from "@/core/profiles/utils/profileDomainRules";
import {
  isEffectivelyPublicProfile,
  resolvePublicLocationVisibility,
} from "@/core/profiles/utils/profileVisibility";
import type {
  BusinessData,
  ProfessionalData,
  DriverData,
} from "@/core/profiles/services/multi-profile/types";
import { getFriendlyErrorMessage, getErrorDetails } from "@/shared/utils/friendlyError";

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-sm text-territory-muted">{hint}</p>}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4">
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        {description ? (
          <span className="block text-sm text-territory-muted-strong">{description}</span>
        ) : null}
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-label={label}
        className="shrink-0"
      />
    </label>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-lg">{children}</h2>;
}

function SideNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-territory-raised p-4">
      <p className="font-medium">{title}</p>
      <div className="mt-0.5 text-sm text-territory-muted-strong">{children}</div>
    </div>
  );
}

function BusinessSection({
  data,
  onChange,
}: {
  data: Partial<BusinessData>;
  onChange: (updates: Partial<BusinessData>) => void;
}) {
  const set = <K extends keyof BusinessData>(key: K, value: BusinessData[K]) =>
    onChange({ [key]: value } as Partial<BusinessData>);

  return (
    <div className="space-y-4">
      <SectionTitle>Dados da empresa</SectionTitle>

      <Field id="legal_name" label="Razão social *">
        <Input
          id="legal_name"
          value={data.legal_name ?? ""}
          onChange={(e) => set("legal_name", e.target.value)}
          placeholder="Nome legal da empresa"
        />
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="cnpj" label="CNPJ">
          <Input
            id="cnpj"
            value={data.cnpj ?? ""}
            onChange={(e) => set("cnpj", e.target.value)}
            placeholder="00.000.000/0001-00"
          />
        </Field>
        <Field id="company_type" label="Tipo">
          <Select
            value={data.company_type ?? ""}
            onValueChange={(v) =>
              set("company_type", v as BusinessData["company_type"])
            }
          >
            <SelectTrigger id="company_type">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mei">MEI</SelectItem>
              <SelectItem value="ltda">LTDA</SelectItem>
              <SelectItem value="sa">S.A.</SelectItem>
              <SelectItem value="eireli">EIRELI</SelectItem>
              <SelectItem value="other">Outro</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field id="industry" label="Setor / Indústria">
        <Input
          id="industry"
          value={data.industry ?? ""}
          onChange={(e) => set("industry", e.target.value)}
          placeholder="Ex: Alimentação, Tecnologia, Saúde"
        />
      </Field>

      <SectionTitle>Endereço comercial</SectionTitle>

      <Field id="business_address" label="Endereço">
        <Input
          id="business_address"
          value={data.business_address ?? ""}
          onChange={(e) => set("business_address", e.target.value)}
          placeholder="Rua, número, complemento"
        />
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="business_city" label="Cidade">
          <Input
            id="business_city"
            value={data.business_city ?? ""}
            onChange={(e) => set("business_city", e.target.value)}
            placeholder="Cidade"
          />
        </Field>
        <Field id="business_state" label="Estado">
          <Input
            id="business_state"
            value={data.business_state ?? ""}
            onChange={(e) => set("business_state", e.target.value)}
            placeholder="UF"
            maxLength={2}
          />
        </Field>
      </div>

      <Field id="business_zip" label="CEP">
        <Input
          id="business_zip"
          value={data.business_zip ?? ""}
          onChange={(e) => set("business_zip", e.target.value)}
          placeholder="00000-000"
        />
      </Field>
    </div>
  );
}

function ProfessionalSection({
  data,
  onChange,
}: {
  data: Partial<ProfessionalData>;
  onChange: (updates: Partial<ProfessionalData>) => void;
}) {
  const set = <K extends keyof ProfessionalData>(
    key: K,
    value: ProfessionalData[K],
  ) => onChange({ [key]: value } as Partial<ProfessionalData>);

  const arrToStr = (arr?: string[]) => arr?.join(", ") ?? "";
  const strToArr = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);

  return (
    <div className="space-y-4">
      <SectionTitle>Dados profissionais</SectionTitle>

      <Field id="profession" label="Profissão *">
        <Input
          id="profession"
          value={data.profession ?? ""}
          onChange={(e) => set("profession", e.target.value)}
          placeholder="Ex: Eletricista, Designer, Advogado"
        />
      </Field>

      <Field id="professional_name" label="Nome profissional">
        <Input
          id="professional_name"
          value={data.professional_name ?? ""}
          onChange={(e) => set("professional_name", e.target.value)}
          placeholder="Como este perfil profissional deve aparecer publicamente"
        />
      </Field>

      <Field id="service_category" label="Categoria profissional">
        <Input
          id="service_category"
          value={data.service_category ?? ""}
          onChange={(e) => set("service_category", e.target.value)}
          placeholder="Ex: Construção, Alimentação, Elétrica"
        />
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="years_experience" label="Anos de experiência">
          <Input
            id="years_experience"
            type="number"
            min={0}
            max={60}
            value={data.years_experience ?? ""}
            onChange={(e) => set("years_experience", Number(e.target.value))}
          />
        </Field>
        <Field id="hourly_rate" label="Valor/hora (R$)">
          <Input
            id="hourly_rate"
            type="number"
            min={0}
            value={data.hourly_rate ?? ""}
            onChange={(e) => set("hourly_rate", Number(e.target.value))}
          />
        </Field>
      </div>

      <Field id="specialties" label="Especialidades" hint="Separe por vírgula">
        <Input
          id="specialties"
          value={arrToStr(data.specialties)}
          onChange={(e) => set("specialties", strToArr(e.target.value))}
          placeholder="Ex: Instalação elétrica, Manutenção predial"
        />
      </Field>

      <Field
        id="services_offered"
        label="Serviços oferecidos"
        hint="Separe por vírgula"
      >
        <Input
          id="services_offered"
          value={arrToStr(data.services_offered)}
          onChange={(e) => set("services_offered", strToArr(e.target.value))}
          placeholder="Ex: Visita técnica, Orçamento gratuito"
        />
      </Field>

      <SideNote title="Cobertura territorial">
        Os bairros que você atende ficam na área de cobertura do perfil profissional.
      </SideNote>

      <Field id="availability_notes" label="Disponibilidade">
        <Textarea
          id="availability_notes"
          rows={2}
          value={data.availability_notes ?? ""}
          onChange={(e) => set("availability_notes", e.target.value)}
          placeholder="Ex: Segunda a sexta, 08:00 às 18:00. Sábados sob agendamento."
        />
      </Field>

      <Field id="education" label="Formação">
        <Input
          id="education"
          value={data.education ?? ""}
          onChange={(e) => set("education", e.target.value)}
          placeholder="Ex: Técnico em Eletrotécnica - SENAI"
        />
      </Field>

      <Field
        id="certifications"
        label="Certificações"
        hint="Separe por vírgula"
      >
        <Input
          id="certifications"
          value={arrToStr(data.certifications)}
          onChange={(e) => set("certifications", strToArr(e.target.value))}
          placeholder="Ex: NR10, NR35"
        />
      </Field>

      <SectionTitle>Registro profissional</SectionTitle>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="license_number" label="Número do registro">
          <Input
            id="license_number"
            value={data.license_number ?? ""}
            onChange={(e) => set("license_number", e.target.value)}
            placeholder="CRM, CREA, OAB..."
          />
        </Field>
        <Field id="license_state" label="Estado do registro">
          <Input
            id="license_state"
            value={data.license_state ?? ""}
            onChange={(e) => set("license_state", e.target.value)}
            placeholder="UF"
            maxLength={2}
          />
        </Field>
      </div>

      <ToggleRow
        label="Atende remotamente"
        description="Aceita clientes fora da área de atendimento presencial"
        checked={data.accepts_remote ?? false}
        onChange={(v) => set("accepts_remote", v)}
      />

      <Field
        id="professional_visibility"
        label="Visibilidade do perfil profissional"
        hint="Controla se o perfil aparece para todo mundo."
      >
        <Select
          value={data.visibility ?? "public_listed"}
          onValueChange={(v) =>
            set(
              "visibility",
              v as "public_listed" | "public_unlisted" | "private",
            )
          }
        >
          <SelectTrigger id="professional_visibility">
            <SelectValue placeholder="Selecione a visibilidade" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="public_listed">Público</SelectItem>
            <SelectItem value="public_unlisted">Só com o link</SelectItem>
            <SelectItem value="private">Privado</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
}

function DriverSection({
  data,
  onChange,
}: {
  data: Partial<DriverData>;
  onChange: (updates: Partial<DriverData>) => void;
}) {
  const set = <K extends keyof DriverData>(key: K, value: DriverData[K]) =>
    onChange({ [key]: value } as Partial<DriverData>);

  return (
    <div className="space-y-4">
      <SectionTitle>Habilitação</SectionTitle>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="license_number" label="Número da CNH *">
          <Input
            id="license_number"
            value={data.license_number ?? ""}
            onChange={(e) => set("license_number", e.target.value)}
            placeholder="00000000000"
          />
        </Field>
        <Field id="license_category" label="Categoria *">
          <Select
            value={data.license_category ?? ""}
            onValueChange={(v) => set("license_category", v)}
          >
            <SelectTrigger id="license_category">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              {["A", "B", "AB", "C", "D", "E"].map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="license_expiry" label="Validade *">
          <Input
            id="license_expiry"
            type="date"
            value={data.license_expiry ?? ""}
            onChange={(e) => set("license_expiry", e.target.value)}
          />
        </Field>
        <Field id="license_state" label="Estado emissor *">
          <Input
            id="license_state"
            value={data.license_state ?? ""}
            onChange={(e) => set("license_state", e.target.value)}
            placeholder="UF"
            maxLength={2}
          />
        </Field>
      </div>

      <SectionTitle>Veículo</SectionTitle>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="vehicle_type" label="Tipo">
          <Select
            value={data.vehicle_type ?? ""}
            onValueChange={(v) =>
              set("vehicle_type", v as DriverData["vehicle_type"])
            }
          >
            <SelectTrigger id="vehicle_type">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="car">Carro</SelectItem>
              <SelectItem value="motorcycle">Moto</SelectItem>
              <SelectItem value="van">Van</SelectItem>
              <SelectItem value="truck">Caminhão</SelectItem>
            </SelectContent>
          </Select>
          {data.vehicle_type && !canVehicleCarryPassengers(data.vehicle_type) ? (
            <p className="text-[0.8125rem] text-territory-muted">
              Com este veículo você faz só entregas. Passageiro viaja de carro.
            </p>
          ) : null}
        </Field>
        <Field id="vehicle_plate" label="Placa">
          <Input
            id="vehicle_plate"
            value={data.vehicle_plate ?? ""}
            onChange={(e) => set("vehicle_plate", e.target.value.toUpperCase())}
            placeholder="AAA-0000"
            maxLength={8}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="vehicle_model" label="Modelo">
          <Input
            id="vehicle_model"
            value={data.vehicle_model ?? ""}
            onChange={(e) => set("vehicle_model", e.target.value)}
            placeholder="Ex: Fiat Uno"
          />
        </Field>
        <Field id="vehicle_year" label="Ano">
          <Input
            id="vehicle_year"
            type="number"
            min={1990}
            max={new Date().getFullYear() + 1}
            value={data.vehicle_year ?? ""}
            onChange={(e) => set("vehicle_year", Number(e.target.value))}
          />
        </Field>
      </div>

      <Field id="vehicle_color" label="Cor">
        <Input
          id="vehicle_color"
          value={data.vehicle_color ?? ""}
          onChange={(e) => set("vehicle_color", e.target.value)}
          placeholder="Ex: Branco"
        />
      </Field>

      <SideNote title="Ficar online">
        Você liga e desliga no painel do motorista.
      </SideNote>
    </div>
  );
}

export default function ContaEditarPerfilPage() {
  const navigate = useNavigate();
  const appUrls = useAppUrls();
  const { profileId } = useParams<{ profileId: string }>();
  const { user } = useAuth();
  const {
    state,
    error,
    profile,
    editableUsername,
    baseForm,
    setBaseField,
    username,
    setUsername,
    originalUsername,
    bizForm,
    setBizForm,
    proForm,
    setProForm,
    drvForm,
    setDrvForm,
    extLoading,
    saving,
    saveProfile,
  } = useProfileEditor(profileId);
  const profileType = profile?.profile_type ?? null;

  const { logAttempt, logSuccess, logError } = useIdentitySaveLogger({
    entityType: "profile",
    entityId: profileId || "",
    userId: user?.id || "",
    page: "ContaEditarPerfilPage",
  });

  const doSave = async () => {
    if (!profile) return;
    if (!baseForm.display_name?.trim()) {
      toast.error("Nome de exibição é obrigatório");
      return;
    }
    if (editableUsername !== null && originalUsername.trim() && !username.trim()) {
      toast.error(
        "O nome de usuário não pode ficar vazio. Informe um nome de usuário para salvar.",
      );
      return;
    }

    const hasUsernameChange =
      editableUsername !== null &&
      username !== originalUsername &&
      originalUsername;
    if (hasUsernameChange) {
      logAttempt(originalUsername, username);
    }

    try {
      const result = await saveProfile();
      if (!result.success) throw new Error(result.error);

      if (hasUsernameChange) {
        logSuccess(originalUsername, username);
      }

      toast.success("Perfil atualizado");
      navigate(ACCOUNT_PATHS.profiles);
    } catch (err: unknown) {
      const errMessage = getFriendlyErrorMessage(err, "Erro ao salvar");
      const errCode = getErrorDetails(err).code || undefined;
      if (hasUsernameChange) {
        logError(originalUsername, username, errMessage, errCode);
      }
      toast.error(errMessage);
    }
  };

  const { triggerSave: handleSave, confirmProps: usernameConfirmProps } =
    useProfileUsernameSaveGuard({
      username,
      originalUsername,
      onSave: doSave,
    });

  if (state === "checking" || (state !== "denied" && state !== "not_found" && state !== "error" && !profile)) {
    return (
      <AccountSettingsShell title="Editar perfil" backTo={ACCOUNT_PATHS.profiles}>
        <div role="status" aria-label="Carregando o perfil" className="space-y-5">
          {[0, 1, 2].map((item) => (
            <div key={item} className="space-y-2">
              <div className="h-4 w-28 animate-pulse rounded-full bg-territory-raised" />
              <div className="h-12 animate-pulse rounded-xl bg-territory-raised" />
            </div>
          ))}
        </div>
      </AccountSettingsShell>
    );
  }

  if (state === "denied" || state === "not_found" || state === "error" || !profile) {
    const notice =
      state === "denied"
        ? { title: "Este perfil não é seu", detail: "Só quem cuida do perfil pode editar." }
        : state === "not_found"
          ? { title: "Perfil não encontrado", detail: "Ele pode ter sido removido." }
          : {
              title: "Não foi possível abrir o perfil",
              detail: error ?? "Seus dados continuam salvos. Tente de novo em instantes.",
            };
    return (
      <AccountSettingsShell title="Editar perfil" backTo={ACCOUNT_PATHS.profiles}>
        <section role="alert" className="rounded-3xl bg-territory-raised p-6">
          <h2 className="text-xl">{notice.title}</h2>
          <p className="mt-1 text-territory-muted-strong">{notice.detail}</p>
          <Button className="mt-5 min-h-12 rounded-full px-6" onClick={() => navigate(ACCOUNT_PATHS.profiles)}>
            Ver meus perfis
          </Button>
        </section>
      </AccountSettingsShell>
    );
  }

  return (
    <AccountSettingsShell
      title="Editar perfil"
      description={`${profile.display_name}, ${getProfileTypeLabel(profile).toLocaleLowerCase("pt-BR")}`}
      backTo={ACCOUNT_PATHS.profiles}
    >
          <div className="max-w-2xl">
            <section className="acc-section">
              <div className="space-y-4">
                <SectionTitle>Informações básicas</SectionTitle>

                <Field id="display_name" label="Nome de exibição *">
                  <Input
                    id="display_name"
                    value={baseForm.display_name ?? ""}
                    onChange={(e) =>
                      setBaseField("display_name", e.target.value)
                    }
                  />
                </Field>

                <Field id="bio" label="Apresentação">
                  <Textarea
                    id="bio"
                    value={baseForm.bio ?? ""}
                    onChange={(e) => setBaseField("bio", e.target.value)}
                    rows={3}
                    placeholder="Conte um pouco sobre você"
                  />
                </Field>

                {profileType === "personal" && (
                  <Field
                    id="short_bio"
                    label="Frase curta"
                    hint="Até 280 caracteres. Aparece junto do seu nome."
                  >
                    <Textarea
                      id="short_bio"
                      value={baseForm.short_bio ?? ""}
                      onChange={(e) =>
                        setBaseField("short_bio", e.target.value.slice(0, 280))
                      }
                      rows={2}
                      placeholder="Ex: moro em Santa Cruz e faço bolos"
                    />
                  </Field>
                )}

                <Field id="website" label="Site">
                  <Input
                    id="website"
                    type="url"
                    value={baseForm.website ?? ""}
                    onChange={(e) => setBaseField("website", e.target.value)}
                    placeholder="https://"
                  />
                </Field>

                {profileType !== "personal" && (
                  <fieldset className="m-0 border-0 p-0 pt-2">
                      <legend className="mb-3 p-0 font-medium">Bairro</legend>
                      <LocationFields
                      locationId={baseForm.location_id ?? null}
                      onChange={(locationId) =>
                        setBaseField("location_id", locationId ?? undefined)
                      }
                    />
                  </fieldset>
                )}

                {profileType === "personal" && (
                  <fieldset className="m-0 border-0 p-0 pt-2">
                      <legend className="mb-3 p-0 font-medium">Seu bairro</legend>
                      <LocationFields
                      locationId={baseForm.main_territory_location_id ?? null}
                      onChange={(locationId) =>
                        setBaseField(
                          "main_territory_location_id",
                          locationId ?? undefined,
                        )
                      }
                    />
                  </fieldset>
                )}

                <SideNote title="Endereço da sua casa">
                  Não aparece no perfil e fica em outra tela.{" "}
                  <Link className="font-medium text-territory-brand underline underline-offset-2" to={appUrls.profile.addresses}>
                    Abrir endereços
                  </Link>
                </SideNote>

              </div>
            </section>

            <section className="acc-section">
              <div className="space-y-4">
                <SectionTitle>Contato público</SectionTitle>

                <Field
                  id="contact_email"
                  label="E-mail de contato"
                  hint="Pode ser diferente do e-mail que você usa para entrar."
                >
                  <Input
                    id="contact_email"
                    type="email"
                    value={baseForm.contact_email ?? ""}
                    onChange={(e) =>
                      setBaseField("contact_email", e.target.value)
                    }
                  />
                </Field>

                <Field id="phone" label="Telefone">
                  <Input
                    id="phone"
                    type="tel"
                    value={baseForm.phone ?? ""}
                    onChange={(e) => setBaseField("phone", e.target.value)}
                    placeholder="(00) 00000-0000"
                  />
                </Field>

              </div>
            </section>

            <section className="acc-section">
              <div className="space-y-4">
                <SectionTitle>Visibilidade</SectionTitle>

                <ToggleRow
                  label="Perfil público"
                  description="Aparece nas buscas e tem um link próprio."
                  checked={isEffectivelyPublicProfile(baseForm.is_public)}
                  onChange={(v) => setBaseField("is_public", v)}
                />
                {profileType === "personal" && (
                  <Field
                    id="public_location_visibility"
                    label="O que mostrar do seu endereço"
                    hint="Rua e número nunca aparecem."
                  >
                    <Select
                      value={resolvePublicLocationVisibility(baseForm.public_location_visibility)}
                      onValueChange={(value) =>
                        setBaseField(
                          "public_location_visibility",
                          value as "hidden" | "city_only" | "district",
                        )
                      }
                    >
                      <SelectTrigger id="public_location_visibility">
                        <SelectValue placeholder="Selecione a visibilidade" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hidden">
                          Nada
                        </SelectItem>
                        <SelectItem value="city_only">
                          Só a cidade
                        </SelectItem>
                        <SelectItem value="district">
                          Bairro e cidade
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </div>
            </section>

            {editableUsername !== null && (
              <section className="acc-section">
                <ProfileUsernameSection
                  username={username}
                  onUsernameChange={setUsername}
                  originalUsername={originalUsername}
                  profileId={profile.id}
                />
                <IdentityChangeConfirmDialog {...usernameConfirmProps} />
              </section>
            )}

            {extLoading ? (
              <div className="acc-section flex items-center gap-2 text-sm text-territory-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando…
              </div>
            ) : (
              <>
                {profileType === "business" && (
                  <section className="acc-section">
                    <BusinessSection
                      data={bizForm}
                      onChange={(u) =>
                        setBizForm((prev) => ({ ...prev, ...u }))
                      }
                    />
                  </section>
                )}
                {profileType === "professional" && (
                  <section className="acc-section">
                    <ProfessionalSection
                      data={proForm}
                      onChange={(u) =>
                        setProForm((prev) => ({ ...prev, ...u }))
                      }
                    />
                  </section>
                )}
                {profileType === "driver" && (
                  <section className="acc-section">
                    <DriverSection
                      data={drvForm}
                      onChange={(u) =>
                        setDrvForm((prev) => ({ ...prev, ...u }))
                      }
                    />
                  </section>
                )}
              </>
            )}

            <div className="sticky bottom-0 z-10 -mx-4 flex gap-2 border-t border-territory-border bg-territory-canvas px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:justify-end lg:px-0">
              <Button
                variant="secondary"
                className="min-h-12 rounded-full px-6"
                onClick={() => navigate(ACCOUNT_PATHS.profiles)}
              >
                Cancelar
              </Button>
              <Button
                className="min-h-12 flex-1 gap-2 rounded-full px-8 lg:flex-none"
                onClick={handleSave}
                disabled={saving || extLoading}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            </div>
          </div>
    </AccountSettingsShell>
  );
}
