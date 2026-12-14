import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("Entity private-data SSOT", () => {
  it("routes Business contact writes and detail hydration through Core contact", () => {
    const mutations = read("src/core/business/services/business.mutations.ts");
    const queries = read("src/core/business/services/business.queries.ts");
    const mapper = read("src/core/business/services/business.mappers.ts");
    const profileRpc = read("supabase/functions/profile-rpc/index.ts");
    const contactRpc = read("supabase/functions/contact-rpc/index.ts");

    expect(mutations).toContain("EntityContactService.buildPatch");
    expect(mutations).not.toContain("EntityContactService.patchOwnedChannels");
    // O broker de contato ganhou funcao propria; profile-rpc nao o duplica.
    expect(contactRpc).toContain("contact_rpc_patch_owned_channels");
    expect(profileRpc).not.toContain("contact_rpc_patch_owned_channels");
    expect(queries).toContain("EntityContactService.getVisibleForEntity");
    expect(mapper).not.toMatch(/profile\?\.(?:phone|whatsapp|email)/);
    expect(mapper).not.toMatch(/metadata\.(?:phone|whatsapp|email)/);
  });

  it("routes Professional contact and credentials through their canonical brokers", () => {
    const lifecycle = read(
      "src/core/professional/services/professional.profile-lifecycle.ts",
    );
    const queries = read("src/core/professional/services/professional.queries.ts");
    const mapper = read("src/core/professional/services/professional.mappers.ts");
    const extension = read(
      "src/core/profiles/services/multi-profile/professionalService.ts",
    );

    expect(lifecycle).toContain("EntityContactService.patchOwnedChannels");
    expect(queries).toContain("EntityContactService.getVisibleForEntity");
    expect(mapper).not.toMatch(/profile\?\.(?:phone|whatsapp|email)/);
    expect(extension).toContain("ProfessionalCredentialsService.getOwned");
    expect(extension).toContain("ProfessionalCredentialsService.patchOwned");
    expect(extension).not.toMatch(/select\(["']\*["']\)/);
  });

  it("removes duplicate lifecycle writers and duplicate ownership checks", () => {
    const professionalMutations = read(
      "src/core/professional/services/professional.mutations.ts",
    );
    const adminBusiness = read("src/core/admin/services/AdminBusinessService.ts");
    const opportunities = read(
      "src/core/work-opportunities/services/WorkOpportunitiesService.ts",
    );

    expect(professionalMutations).not.toMatch(
      /export async function (?:createProfessional|updateProfessional|deleteProfessional)\b/,
    );
    expect(adminBusiness).not.toContain("profileService.createProfile");
    expect(adminBusiness).not.toContain("createBusinessProfile(");
    expect(adminBusiness).not.toMatch(/\.from\(["']business_data["']\)\s*\.insert\s*\(/);
    expect(read("src/core/business/services/BusinessService.ts")).toContain(
      "static createBusiness = BusinessMutations.createBusiness",
    );
    expect(opportunities).not.toContain('select("id, owner_user_id")');
    expect(opportunities).not.toContain('.eq("owner_user_id", user.id)');
    expect(opportunities).toContain("getAccessibleProfileIds");
  });

  it("derives entity-creation actors from the authenticated session", () => {
    const business = read("src/core/business/services/business.mutations.ts");
    const professional = read(
      "src/core/professional/services/professional.profile-lifecycle.ts",
    );
    const profileMutations = read(
      "src/core/profiles/services/profile.mutations.ts",
    );
    const businessAdmin = read(
      "src/core/admin/services/AdminBusinessService.ts",
    );

    expect(business).toContain("SessionService.getCurrentUser()");
    expect(business).toContain("ProfileRpcService.createBusiness");
    expect(business).not.toContain("profileService.createProfile");
    expect(business).not.toMatch(/createBusiness\([\s\S]{0,120}userId:\s*string/);

    expect(professional).toContain("SessionService.getCurrentUser()");
    expect(professional).toContain("ProfileRpcService.createProfessional");
    expect(professional).not.toContain("profileService.createProfile");
    expect(professional).not.toMatch(/createProfessionalWithProfile\([\s\S]{0,120}userId:\s*string/);

    expect(profileMutations).toContain("SessionService.getCurrentUser()");
    // Criacao pessoal vai pelo broker (ator derivado no servidor), sem
    // insert local montado com user.id do cliente.
    expect(profileMutations).toContain("ProfileRpcService.createPersonal");
    expect(profileMutations).not.toContain("buildCreateProfileInsert(");
    expect(businessAdmin).not.toContain("createBusinessProfile(");
  });

  it("keeps anonymous snapshots contact-free before authenticated hydration", () => {
    const snapshots = read(
      "src/core/business/services/PublicSnapshotRpcService.ts",
    );
    // Parser profundo: contato da RPC nem e lido (construcao explicita
    // sem phone/whatsapp/email), mais forte que zerar depois do spread.
    expect(snapshots).not.toMatch(/value\.(phone|whatsapp|email)/);
    expect(snapshots).toContain("attachAuthenticatedBusinessContact");
    expect(snapshots).toContain("EntityContactService.getVisibleForEntity");
  });
});
