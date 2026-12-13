import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const BOARD_MIGRATION =
  "supabase/migrations/20261212662000_driver_license_expiry_available_board.sql";
const G11_MIGRATION =
  "supabase/migrations/20260909165308_broker_available_driver_discovery_g11.sql";

const board = read(BOARD_MIGRATION);
const g11 = read(G11_MIGRATION);

const boardFunction = board.slice(
  board.indexOf(
    "CREATE OR REPLACE FUNCTION public.mobility_find_available_drivers_for_ride(",
  ),
  board.indexOf(
    "REVOKE ALL ON FUNCTION public.mobility_find_available_drivers_for_ride(",
  ),
);

const summariesFunction = board.slice(
  board.indexOf(
    "CREATE OR REPLACE FUNCTION public.get_driver_dispatch_summaries(",
  ),
);

describe("driver license expiry available board (motoboy onda 7)", () => {
  it("a definicao vigente do quadro confere a validade (onda 7, republicada na onda 12)", () => {
    const migrationsDir = resolve(root, "supabase/migrations");
    const definitions = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort()
      .filter((name) =>
        read(`supabase/migrations/${name}`).includes(
          "CREATE OR REPLACE FUNCTION public.mobility_find_available_drivers_for_ride(",
        ),
      );

    // A G11 e a onda 7 definem a funcao; a onda 12 republica a da onda 7
    // verbatim com o portao de presenca do p_limit (vigente atual) -- o
    // filtro de CNH segue sendo o desta onda, provado abaixo no bloco da
    // onda 7 e na trava da onda 12 por diff mecanico
    expect(definitions).toEqual([
      "20260909165308_broker_available_driver_discovery_g11.sql",
      "20261212662000_driver_license_expiry_available_board.sql",
      "20261212665000_comparison_presence_guards_mobility_functions.sql",
    ]);
    // A G11 nao conferia a validade: e o buraco que esta onda fecha
    expect(g11).not.toContain("license_expiry");
    expect(boardFunction).toContain(
      "AND driver.license_expiry IS NOT NULL",
    );
    expect(boardFunction).toContain(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
  });

  it("o filtro mora junto dos demais filtros de elegibilidade do candidato", () => {
    // Depois de verificacao e assinatura, antes do modo e da disponibilidade:
    // CNH vencida/ausente nem chega a ser candidata do quadro
    const verified = boardFunction.indexOf("AND driver.is_verified = true");
    const subscription = boardFunction.indexOf(
      "AND driver.subscription_active = true",
    );
    const license = boardFunction.indexOf(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
    const mode = boardFunction.indexOf("driver.can_do_delivery = true");
    const availability = boardFunction.indexOf(
      "AND availability.is_available = true",
    );

    expect(verified).toBeGreaterThan(-1);
    expect(verified).toBeLessThan(subscription);
    expect(subscription).toBeLessThan(license);
    expect(license).toBeLessThan(mode);
    expect(mode).toBeLessThan(availability);
  });

  it("nenhum outro comportamento da G11 muda: autoridade, trust, frescor e ACL", () => {
    expect(boardFunction).toContain(
      "Ride requester or admin authority required",
    );
    expect(boardFunction).toContain(
      "private.mobility_operational_city_id(profile.location_id)",
    );
    expect(boardFunction).toContain(
      "<> 'block_until_admin_review'",
    );
    expect(boardFunction).toContain(
      "availability.last_seen_at >= pg_catalog.now() - INTERVAL '5 minutes'",
    );
    expect(boardFunction).toContain("SECURITY DEFINER");
    expect(board).toContain(
      "GRANT EXECUTE ON FUNCTION public.mobility_find_available_drivers_for_ride(",
    );
    expect(board).toContain("TO service_role");
    // A validade nunca vaza na resposta do quadro (privacidade do motorista)
    expect(boardFunction).not.toContain("'license_expiry',");
  });

  it("o resumo de dispatch de disponiveis ganha o mesmo filtro", () => {
    expect(summariesFunction).toContain("AND da.is_available = true");
    expect(summariesFunction).toContain(
      "AND dd.license_expiry IS NOT NULL",
    );
    expect(summariesFunction).toContain(
      "AND dd.license_expiry >= CURRENT_DATE",
    );
    // A assinatura publica da funcao nao muda
    expect(summariesFunction).toContain("p_profile_ids uuid[]");
    expect(summariesFunction).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_driver_dispatch_summaries(uuid[]) TO authenticated;",
    );
  });

  it("os consumidores do quadro seguem na mesma RPC (sem desvio no cliente)", () => {
    const availabilityService = read(
      "src/core/mobility/services/DriverAvailabilityService.ts",
    );
    const handoffService = read(
      "src/core/mobility/services/FailedDeliveryHandoffAdminService.ts",
    );
    const rpcService = read(
      "src/core/mobility/services/MobilityRpcService.ts",
    );

    expect(rpcService).toContain('"findAvailableDriversForRide"');
    expect(availabilityService).toContain(
      "MobilityRpcService.findAvailableDriversForRide",
    );
    expect(handoffService).toContain(
      "MobilityRpcService.findAvailableDriversForRide",
    );
    // O recorte do quadro no cliente nao recebe nem filtra license_expiry
    // por conta propria: a conferencia do quadro e do servidor, dono do dado
    // (o license_expiry do getOperationalBlockReason e do funil de
    // capabilities da onda 6, outro caminho)
    const boardSlice = availabilityService.slice(
      availabilityService.indexOf(
        "static async findAvailableDriversForRide(",
      ),
    );
    expect(boardSlice).not.toContain("license_expiry");
    expect(handoffService).not.toContain("license_expiry");
  });
});
