import { useProfileHub } from "@/modules/profile/hooks/useProfileHub";
import type { Profile as RuntimeProfile } from "@/core/profiles/services/multi-profile/types";
import {
  NoticeLoading,
  NoticePage,
} from "@/shared/components/states/NoticePage";
import { ContaHubLayout } from "./ContaHubLayout";

export default function ContaHubPage() {
  const data = useProfileHub();
  const resolvedProfile = data.profile ?? data.activeProfile ?? null;
  const personalProfile: RuntimeProfile | null =
    data.allProfiles.find((profile) => profile.profile_type === "personal") ??
    data.activeProfile ??
    null;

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
      profile={resolvedProfile}
      isVerified={data.isVerified}
      canOpenPublicProfile={data.canOpenPublicProfile}
      handle={data.handle}
      territoryLabel={data.territoryLabel}
      userEmail={data.user?.email || ""}
      profileCount={data.allProfiles.length}
      businessCount={data.businessModules.length}
      businessesPath={data.appUrls.profile.businesses}
      onAvatarChange={data.handleAvatarChange}
    />
  );
}
