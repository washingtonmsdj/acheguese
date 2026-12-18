import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Building2,
  CheckCircle,
  Download,
  Lightbulb,
  Phone,
  Trash2,
  WifiOff,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { PublicInfoPageShell } from "@/app/components/public/PublicInfoPageShell";
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog";
import { OfflineDataStatus } from "@/shared/components/offline/OfflineIndicator";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useOfflineMode } from "@/shared/hooks/useOfflineMode";
import {
  loadCriticalData,
  sanitizeCriticalData,
} from "@/shared/offline/criticalData";

interface StatusTileProps {
  active: boolean;
  inactiveLabel: string;
  title: string;
  activeLabel: string;
  tone?: "success" | "danger" | "neutral";
}

const FIELD_CLASS =
  "border-territory-border bg-territory-canvas text-territory-ink placeholder:text-territory-muted focus-visible:ring-territory-brand";

function StatusTile({
  active,
  inactiveLabel,
  title,
  activeLabel,
  tone = "success",
}: StatusTileProps) {
  const palette =
    tone === "danger"
      ? {
          active: "border-warning/30 bg-warning/10 text-warning",
          inactive: "border-destructive/30 bg-destructive/10 text-destructive",
        }
      : {
          active: "border-success/30 bg-success/10 text-success",
          inactive:
            "border-territory-border/70 bg-territory-surface-raised/60 text-territory-muted",
        };

  const Icon = active ? CheckCircle : XCircle;

  return (
    <div
      className={`rounded-2xl border p-4 ${active ? palette.active : palette.inactive}`}
    >
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 shrink-0" />
        <p className="text-sm font-semibold">{title}</p>
      </div>
      <p className="mt-2 text-sm text-territory-muted">
        {active ? activeLabel : inactiveLabel}
      </p>
    </div>
  );
}

export default function OfflineSettingsPage() {
  const navigate = useNavigate();
  const {
    isOnline,
    isServiceWorkerReady,
    hasCriticalData,
    cacheCriticalData,
    clearCache,
  } = useOfflineMode();

  // Começa do pacote realmente salvo neste aparelho (ou vazio): nenhum
  // contato, aviso ou edifício de exemplo é apresentado como do usuário.
  const [savedData] = useState(loadCriticalData);
  const [emergencyContacts, setEmergencyContacts] = useState(
    savedData?.emergencyContacts ?? {
      portaria: "",
      sindico: "",
      emergencia: "190 / 193",
    },
  );

  const [importantAlerts] = useState(savedData?.importantAlerts ?? []);

  const [buildingInfo, setBuildingInfo] = useState(
    savedData?.buildingInfo ?? { name: "", address: "", cep: "" },
  );

  const [clearCacheDialogOpen, setClearCacheDialogOpen] = useState(false);

  const handleSaveCriticalData = async () => {
    if (
      !sanitizeCriticalData({ emergencyContacts, importantAlerts, buildingInfo })
    ) {
      toast.error(
        "Preencha ao menos um contato ou dado do edifício antes de salvar.",
      );
      return;
    }

    const success = await cacheCriticalData({
      emergencyContacts,
      importantAlerts,
      buildingInfo,
    });

    if (success) {
      toast.success("Dados salvos para modo offline.");
      return;
    }

    toast.error("Não foi possível salvar os dados offline.");
  };

  const handleClearCache = async () => {
    const success = await clearCache();

    if (success) {
      toast.success("Cache offline limpo com sucesso.");
      setClearCacheDialogOpen(false);
      return;
    }

    toast.error("Não foi possível limpar o cache offline.");
  };

  return (
    <>
      <Helmet>
        <meta name="robots" content="noindex, nofollow" />
        <title>Modo offline</title>
      </Helmet>

      <PublicInfoPageShell
        eyebrow="Disponibilidade local"
        title="Modo offline"
        description="Defina o que precisa continuar acessível quando o sinal cair."
        onBack={() => navigate(-1)}
      >
        <section className="rounded-3xl border border-territory-border/70 bg-territory-surface/90 p-5 shadow-sm sm:p-6">
          <div className="space-y-2">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-territory-brand">
              Leitura local
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-territory-ink sm:text-[2rem]">
              Contatos, avisos e dados essenciais no aparelho
            </h2>
            <p className="max-w-2xl text-sm leading-6 text-territory-muted">
              O modo offline guarda informações críticas do território e da operação para
              consultas rápidas sem depender da rede.
            </p>
          </div>
        </section>

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
          <div className="space-y-4">
            <Card className="rounded-3xl border-territory-border/70 bg-territory-surface/90 text-territory-ink shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-territory-ink">
                  <WifiOff className="h-4 w-4" />
                  Status do modo offline
                </CardTitle>
                <CardDescription className="text-territory-muted">
                  Valide conectividade, service worker e disponibilidade de dados locais.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <StatusTile
                    active={isOnline}
                    title="Conexão"
                    activeLabel="Rede ativa e sincronização disponível."
                    inactiveLabel="Sem internet no momento."
                    tone="danger"
                  />
                  <StatusTile
                    active={isServiceWorkerReady}
                    title="Service worker"
                    activeLabel="Cache local pronto para uso."
                    inactiveLabel="Ainda não inicializado."
                    tone="neutral"
                  />
                  <StatusTile
                    active={hasCriticalData}
                    title="Dados salvos"
                    activeLabel="Conteúdo crítico já está no dispositivo."
                    inactiveLabel="Nenhum pacote offline salvo."
                    tone="neutral"
                  />
                </div>

                <div className="rounded-2xl border border-territory-border/60 bg-territory-canvas/60 p-4">
                  <OfflineDataStatus />
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-territory-border/70 bg-territory-surface/90 text-territory-ink shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-territory-ink">
                  <Phone className="h-4 w-4" />
                  Contatos de emergência
                </CardTitle>
                <CardDescription className="text-territory-muted">
                  Números que precisam continuar acessíveis sem internet.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="portaria" className="text-territory-ink">Portaria</Label>
                  <Input
                    id="portaria"
                    type="tel"
                    placeholder="Telefone da portaria"
                    value={emergencyContacts.portaria}
                    onChange={(event) =>
                      setEmergencyContacts((current) => ({ ...current, portaria: event.target.value }))
                    }
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sindico" className="text-territory-ink">Síndico</Label>
                  <Input
                    id="sindico"
                    type="tel"
                    placeholder="Telefone do síndico"
                    value={emergencyContacts.sindico}
                    onChange={(event) =>
                      setEmergencyContacts((current) => ({ ...current, sindico: event.target.value }))
                    }
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="emergencia" className="text-territory-ink">Emergência pública</Label>
                  <Input
                    id="emergencia"
                    type="text"
                    value={emergencyContacts.emergencia}
                    disabled
                    className={FIELD_CLASS}
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-territory-border/70 bg-territory-surface/90 text-territory-ink shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-territory-ink">
                  <Building2 className="h-4 w-4" />
                  Informações do edifício
                </CardTitle>
                <CardDescription className="text-territory-muted">
                  Base local para localização, portaria e identificação do condomínio.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="building-name" className="text-territory-ink">Nome do edifício</Label>
                  <Input
                    id="building-name"
                    placeholder="Nome do edifício"
                    value={buildingInfo.name}
                    onChange={(event) =>
                      setBuildingInfo((current) => ({ ...current, name: event.target.value }))
                    }
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="building-address" className="text-territory-ink">Endereço</Label>
                  <Input
                    id="building-address"
                    placeholder="Endereço do edifício"
                    value={buildingInfo.address}
                    onChange={(event) =>
                      setBuildingInfo((current) => ({ ...current, address: event.target.value }))
                    }
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="building-cep" className="text-territory-ink">CEP</Label>
                  <Input
                    id="building-cep"
                    placeholder="CEP"
                    value={buildingInfo.cep}
                    onChange={(event) =>
                      setBuildingInfo((current) => ({ ...current, cep: event.target.value }))
                    }
                    className={FIELD_CLASS}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="rounded-3xl border-territory-border/70 bg-territory-surface/90 text-territory-ink shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-territory-ink">
                  <AlertTriangle className="h-4 w-4" />
                  Avisos importantes
                </CardTitle>
                <CardDescription className="text-territory-muted">
                  Conteúdo crítico que vale manter no aparelho para consulta imediata.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {importantAlerts.length === 0 ? (
                  <p className="text-sm leading-6 text-territory-muted">
                    Nenhum aviso salvo neste dispositivo.
                  </p>
                ) : null}
                {importantAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-2xl border border-territory-border/60 bg-territory-canvas/60 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-territory-ink">{alert.title}</p>
                        <p className="mt-1 text-sm leading-6 text-territory-muted">{alert.content}</p>
                      </div>
                      <span className="shrink-0 text-xs text-territory-muted">{alert.date}</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-territory-brand/20 bg-territory-brand/5 text-territory-ink shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-territory-ink">
                  <Lightbulb className="h-4 w-4 text-territory-brand" />
                  Como usar bem
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6 text-territory-muted">
                <p>
                  Salve os dados offline quando estiver com internet boa, antes de deslocamentos ou dias com risco de instabilidade.
                </p>
                <p>
                  Priorize números de emergência, avisos de água, energia, segurança e contatos do prédio.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        <section className="mt-5 rounded-3xl border border-territory-border/70 bg-territory-surface/90 p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-territory-ink">Pacote local do dispositivo</p>
              <p className="text-sm leading-6 text-territory-muted">
                Salve o conjunto atual ou limpe o cache quando precisar renovar os dados.
              </p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button
                variant="outline"
                className="w-full justify-center border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised sm:w-auto"
                onClick={() => setClearCacheDialogOpen(true)}
                disabled={!hasCriticalData}
                type="button"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Limpar cache
              </Button>
              <Button
                className="w-full justify-center bg-territory-sun text-territory-ink hover:bg-territory-sun/90 focus-visible:ring-territory-brand sm:w-auto"
                onClick={handleSaveCriticalData}
                disabled={!isServiceWorkerReady}
                type="button"
              >
                <Download className="mr-2 h-4 w-4" />
                Salvar offline
              </Button>
            </div>
          </div>
        </section>
      </PublicInfoPageShell>

      <ConfirmActionDialog
        open={clearCacheDialogOpen}
        onOpenChange={setClearCacheDialogOpen}
        title="Limpar dados offline?"
        description="Esta ação remove os dados salvos para uso sem internet neste dispositivo."
        confirmLabel="Limpar dados"
        cancelLabel="Manter dados"
        onConfirm={handleClearCache}
      />
    </>
  );
}
