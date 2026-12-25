import { useProfileHub } from "@/core/profiles/hooks/useProfileHub";
import { resolvePersonalProfile } from "@/core/profiles/utils/profileDomainRules";
import type { Profile as RuntimeProfile } from "@/core/profiles/services/multi-profile/types";
import {
  NoticeLoading,
  NoticePage,
} from "@/shared/components/states/NoticePage";
import { ContaHubLayout } from "./ContaHubLayout";

export default function ContaHubPage() {
  const data = useProfileHub();
  const resolvedProfile = data.profile ?? data.activeProfile ?? null;
  // Identidade do hub é o perfil pessoal. Sem fallback para o perfil ativo
  // da sessão: empresa ativa não vira "pessoal" no cabeçalho nem no editor.
  const personalProfile: RuntimeProfile | null = resolvePersonalProfile(
    data.allProfiles,
  );
  const personalHandle = personalProfile?.handle ?? "";

  if (data.loading && !resolvedProfile) {
    return <NoticeLoading label="Abrindo sua conta…" />;
  }

  // Cached profile data must not make a failed private-workspace refresh look healthy.
  if (data.error) {
    return (
      <NoticePage
        alert
        title="Não foi possível carregar a conta"
        primary={{
          label: "Tentar novamente",
          onClick: () => void data.refreshWorkspace(),
        }}
        secondary={{ label: "Voltar para o início", to: data.appUrls.home }}
      >
        Seus dados não foram alterados.
      </NoticePage>
    );
  }

  if (!resolvedProfile) {
    return (
      <NoticePage
        title="Seu perfil ainda não está pronto"
        primary={{
          label: "Tentar novamente",
          onClick: () => void data.refreshWorkspace(),
        }}
        secondary={{ label: "Abrir a Central", to: "/central" }}
      >
        A conta existe, mas ainda não encontramos um perfil nela. Isso costuma se
        resolver em alguns segundos depois do cadastro.
      </NoticePage>
    );
  }

  return (
    <ContaHubLayout
      personalProfile={personalProfile}
      isVerified={Boolean(personalProfile?.verified)}
      canOpenPublicProfile={Boolean(personalHandle)}
      handle={personalHandle}
      territoryLabel={data.territoryLabel}
      userEmail={data.user?.email || ""}
      profileCount={data.allProfiles.length}
      businessCount={data.businessModules.length}
      businessesPath={data.appUrls.profile.businesses}
      onAvatarChange={data.handleAvatarChange}
    />
  );
}
