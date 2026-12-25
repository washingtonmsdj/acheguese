import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  BRAZIL_STATE_OPTIONS,
  createDriverRegistrationFormValues,
  DRIVER_LICENSE_CATEGORIES,
  DRIVER_MAX_VEHICLE_YEAR,
  DRIVER_VEHICLE_TYPES,
  parseDriverRegistrationForm,
  type DriverRegistrationDefaults,
  type DriverRegistrationInput,
  type DriverRegistrationFormValues,
} from "@/core/mobility/utils/driverRegistration";
import {
  getVehicleTypesForService,
  type MobilityService,
} from "@/core/mobility/core/VehicleServicePolicy";
import { getRecordValue } from "@/shared/utils/recordLookup";
import {
  DRIVER_DOCUMENT_LABELS,
  driverDocumentSizeOutOfRange,
  readDriverDocumentHeader,
  validateDriverDocumentFile,
  type DriverDocumentKind,
} from "@/core/mobility/utils/driverDocuments";
import type { DriverDocumentFiles } from "@/core/mobility/services/DriverDocumentService";

interface DriverRegistrationFormProps {
  defaultValues?: DriverRegistrationDefaults;
  /** Define quais veículos o cadastro aceita. Padrão: levar passageiro. */
  service?: MobilityService;
  loading?: boolean;
  submitLabel?: string;
  onSubmit: (
    input: DriverRegistrationInput,
    documents: DriverDocumentFiles,
  ) => void | Promise<void>;
}

const VEHICLE_TYPE_LABELS: Record<(typeof DRIVER_VEHICLE_TYPES)[number], string> = {
  car: "Carro",
  motorcycle: "Moto",
  van: "Van",
  truck: "Caminhão",
};

export function DriverRegistrationForm({
  defaultValues,
  service = "passageiro",
  loading = false,
  submitLabel = "Enviar Cadastro",
  onSubmit,
}: DriverRegistrationFormProps) {
  const defaultName = defaultValues?.name ?? null;
  const defaultCity = defaultValues?.city ?? null;
  const defaultAvatarUrl = defaultValues?.avatarUrl ?? null;
  const defaultState = defaultValues?.state ?? null;
  const defaultVehicleType = defaultValues?.vehicleType;
  const serviceVehicleTypes = getVehicleTypesForService(service);
  const allowedVehicleTypes = DRIVER_VEHICLE_TYPES.filter((vehicleType) =>
    serviceVehicleTypes.includes(vehicleType),
  );

  const [form, setForm] = useState<DriverRegistrationFormValues>(() =>
    createDriverRegistrationFormValues(defaultValues),
  );
  // Campos que o usuario ja editou: defaults tardios (perfil da sessao
  // carregando, troca motorista<->motoboy) semeiam apenas campo intocado
  // e nunca apagam o que ja foi digitado (CNH, placa, ano...).
  const dirtyFieldsRef = useRef<Set<keyof DriverRegistrationFormValues>>(
    new Set(),
  );

  useEffect(() => {
    const seeded = createDriverRegistrationFormValues({
      name: defaultName,
      city: defaultCity,
      avatarUrl: defaultAvatarUrl,
      state: defaultState,
      vehicleType: defaultVehicleType,
    });
    setForm((current) => {
      const dirty = dirtyFieldsRef.current;
      const next = { ...current };
      if (!dirty.has("name")) next.name = seeded.name;
      if (!dirty.has("licenseState")) next.licenseState = seeded.licenseState;
      if (!dirty.has("vehicleType")) {
        next.vehicleType = seeded.vehicleType;
        if (!dirty.has("licenseCategory")) {
          next.licenseCategory = seeded.licenseCategory;
        }
      }
      return Object.keys(next).every(
        (key) =>
          next[key as keyof DriverRegistrationFormValues] ===
          current[key as keyof DriverRegistrationFormValues],
      )
        ? current
        : next;
    });
  }, [defaultAvatarUrl, defaultCity, defaultName, defaultState, defaultVehicleType]);

  const [documents, setDocuments] = useState<
    Partial<Record<DriverDocumentKind, File>>
  >({});
  const [documentErrors, setDocumentErrors] = useState<
    Partial<Record<DriverDocumentKind, string>>
  >({});

  const updateField = <K extends keyof DriverRegistrationFormValues>(
    field: K,
    value: DriverRegistrationFormValues[K],
  ) => {
    dirtyFieldsRef.current.add(field);
    setForm((current) => ({ ...current, [field]: value }));
  };

  // Ultima selecao de cada documento vence: a leitura do cabecalho e
  // assincrona e uma validacao antiga nao pode ressuscitar arquivo/erro
  // de uma selecao ja substituida.
  const documentGenerationRef = useRef<Record<DriverDocumentKind, number>>({
    cnh: 0,
    crlv: 0,
  });
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const busy = loading || submitting;

  const handleDocumentChange = async (
    kind: DriverDocumentKind,
    file: File | null,
  ) => {
    const generation = ++documentGenerationRef.current[kind];
    if (!file) {
      setDocuments((current) => ({ ...current, [kind]: undefined }));
      setDocumentErrors((current) => ({
        ...current,
        [kind]: "Selecione a foto do documento.",
      }));
      return;
    }
    const header = driverDocumentSizeOutOfRange(file.size)
      ? new Uint8Array(0)
      : await readDriverDocumentHeader(file);
    if (documentGenerationRef.current[kind] !== generation) return;
    const validation = validateDriverDocumentFile({
      size: file.size,
      declaredType: file.type,
      header,
    });
    if (validation.ok === false) {
      const validationError = validation.error;
      setDocuments((current) => ({ ...current, [kind]: undefined }));
      setDocumentErrors((current) => ({
        ...current,
        [kind]: validationError,
      }));
      return;
    }
    setDocuments((current) => ({ ...current, [kind]: file }));
    setDocumentErrors((current) => ({ ...current, [kind]: undefined }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    const { cnh, crlv } = documents;
    if (!cnh || !crlv) {
      setDocumentErrors((current) => ({
        cnh: current.cnh ?? (!cnh ? "Selecione a foto do documento." : undefined),
        crlv:
          current.crlv ?? (!crlv ? "Selecione a foto do documento." : undefined),
      }));
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(parseDriverRegistrationForm(form, defaultValues), {
        cnhFile: cnh,
        crlvFile: crlv,
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-xs">Nome completo</Label>
        <Input
          value={form.name}
          onChange={(event) => updateField("name", event.target.value)}
          placeholder="Seu nome completo"
          required
          disabled={busy}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Número da CNH</Label>
          <Input
            value={form.licenseNumber}
            onChange={(event) => updateField("licenseNumber", event.target.value)}
            placeholder="12345678900"
            maxLength={11}
            required
            disabled={busy}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Categoria</Label>
          <select
            value={form.licenseCategory}
            onChange={(event) =>
              updateField("licenseCategory", event.target.value as DriverRegistrationFormValues["licenseCategory"])
            }
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
            disabled={busy}
          >
            {DRIVER_LICENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Validade da CNH</Label>
          <Input
            type="date"
            value={form.licenseExpiry}
            onChange={(event) => updateField("licenseExpiry", event.target.value)}
            required
            disabled={busy}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">UF da CNH</Label>
          <select
            value={form.licenseState}
            onChange={(event) => updateField("licenseState", event.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
            disabled={busy}
          >
            <option value="">Selecione</option>
            {BRAZIL_STATE_OPTIONS.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Tipo de veículo</Label>
          <select
            value={form.vehicleType}
            onChange={(event) =>
              updateField("vehicleType", event.target.value as DriverRegistrationFormValues["vehicleType"])
            }
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
            disabled={busy}
          >
            {allowedVehicleTypes.map((vehicleType) => (
              <option key={vehicleType} value={vehicleType}>
                {getRecordValue(VEHICLE_TYPE_LABELS, vehicleType) ?? vehicleType}
              </option>
            ))}
          </select>
          {service === "passageiro" ? (
            <p className="text-xs text-muted-foreground">
              Passageiro só viaja de carro. Tem moto? Cadastre-se para entregas.
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Placa do veículo</Label>
          <Input
            value={form.vehiclePlate}
            onChange={(event) => updateField("vehiclePlate", event.target.value.toUpperCase())}
            placeholder="ABC1D23"
            maxLength={8}
            className="uppercase"
            required
            disabled={busy}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Ano</Label>
          <Input
            type="number"
            min="2000"
            max={String(DRIVER_MAX_VEHICLE_YEAR)}
            value={form.vehicleYear}
            onChange={(event) => updateField("vehicleYear", event.target.value)}
            placeholder={String(new Date().getFullYear())}
            required
            disabled={busy}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Cor do veículo</Label>
          <Input
            value={form.vehicleColor}
            onChange={(event) => updateField("vehicleColor", event.target.value)}
            placeholder="Ex: Preto"
            required
            disabled={busy}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Modelo do veículo</Label>
        <Input
          value={form.vehicleModel}
          onChange={(event) => updateField("vehicleModel", event.target.value)}
          placeholder="Ex: Honda Civic"
          required
          disabled={busy}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(Object.keys(DRIVER_DOCUMENT_LABELS) as DriverDocumentKind[]).map(
          (kind) => (
            <div key={kind} className="space-y-1.5">
              <Label className="text-xs" htmlFor={`driver-document-${kind}`}>
                {DRIVER_DOCUMENT_LABELS[kind]}
              </Label>
              <Input
                id={`driver-document-${kind}`}
                type="file"
                accept="image/jpeg,image/png"
                className="min-h-[44px]"
                onChange={(event) =>
                  void handleDocumentChange(
                    kind,
                    event.target.files?.[0] ?? null,
                  )
                }
                required
                disabled={busy}
                aria-invalid={documentErrors[kind] ? true : undefined}
              />
              {documents[kind] ? (
                <p className="text-xs text-muted-foreground">
                  {documents[kind]?.name}
                </p>
              ) : null}
              {documentErrors[kind] ? (
                <p className="text-xs text-destructive" role="alert">
                  {documentErrors[kind]}
                </p>
              ) : null}
            </div>
          ),
        )}
      </div>

      <div className="rounded-xl border border-warning/20 bg-warning/10 p-3">
        <p className="text-xs text-warning-foreground">
          Sua documentação será verificada pela equipe. Você receberá uma notificação
          quando o perfil estiver aprovado para operar.
        </p>
      </div>

      <Button type="submit" className="w-full" disabled={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
