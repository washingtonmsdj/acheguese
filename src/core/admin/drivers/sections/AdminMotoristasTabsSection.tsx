/**
 * AdminMotoristasTabsSection
 * 
 * Tabs com diferentes visualizações
 */

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import {
  Users,
  BarChart3,
  AlertTriangle,
  Award,
  Settings,
} from "lucide-react";
import {
  DriverOperationalMetrics,
  DriverCancellationMetrics,
  ReputationManagementPanel,
  MobilitySettingsPanel,
} from "@/core/admin/components";
import type { AdminMotoristasTabsSectionProps } from "./types";
import {
  adminMotoristasMetricDrivers,
  resolveAdminMotoristasTab,
} from "./adminMotoristasTabs.model";

export function AdminMotoristasTabsSection({
  activeTab,
  onTabChange,
  drivers,
  children,
}: AdminMotoristasTabsSectionProps & { children?: React.ReactNode }) {
  // Aba fora do conjunto provado nunca deixa o admin numa tela em branco:
  // resolve para a gestão e só devolve ao pai valores válidos.
  const resolvedTab = resolveAdminMotoristasTab(activeTab);

  return (
    <Tabs
      value={resolvedTab}
      onValueChange={(next) => onTabChange(resolveAdminMotoristasTab(next))}
    >
      <TabsList className="grid w-full grid-cols-5 lg:w-auto">
        <TabsTrigger value="gestao" className="gap-2">
          <Users className="h-4 w-4" />
          Gestão
        </TabsTrigger>
        <TabsTrigger value="metricas" className="gap-2">
          <BarChart3 className="h-4 w-4" />
          Métricas
        </TabsTrigger>
        <TabsTrigger value="cancelamento" className="gap-2">
          <AlertTriangle className="h-4 w-4" />
          Cancelamentos
        </TabsTrigger>
        <TabsTrigger value="reputacao" className="gap-2">
          <Award className="h-4 w-4" />
          Reputação
        </TabsTrigger>
        <TabsTrigger value="configuracoes" className="gap-2">
          <Settings className="h-4 w-4" />
          Configurações
        </TabsTrigger>
      </TabsList>

      <TabsContent value="gestao" className="space-y-6 mt-6">
        {children}
      </TabsContent>

      <TabsContent value="metricas" className="space-y-6 mt-6">
        <DriverOperationalMetrics
          drivers={adminMotoristasMetricDrivers(drivers).map((driver) => ({
            id: driver.id,
            name: driver.name,
            avatar_url: driver.avatar_url,
            total_rides: driver.total_rides,
            rating: driver.rating,
            is_online: driver.is_online,
          }))}
        />
      </TabsContent>

      <TabsContent value="cancelamento" className="space-y-6 mt-6">
        <DriverCancellationMetrics />
      </TabsContent>

      <TabsContent value="reputacao" className="space-y-6 mt-6">
        <ReputationManagementPanel />
      </TabsContent>

      <TabsContent value="configuracoes" className="space-y-6 mt-6">
        <MobilitySettingsPanel />
      </TabsContent>
    </Tabs>
  );
}
