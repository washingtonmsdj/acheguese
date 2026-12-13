import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

describe("Mobility ride acceptance authority", () => {
  it("keeps driver acceptance behind the authenticated atomic broker", () => {
    const dispatchService = readProjectFile(
      "src/core/mobility/core/RideDispatchService.ts",
    );
    const rpcService = readProjectFile(
      "src/core/mobility/services/MobilityRpcService.ts",
    );
    const broker = readProjectFile("supabase/functions/mobility-rpc/index.ts");
    const dispatchMigration = readProjectFile(
      "supabase/migrations/20260909125837_harden_atomic_mobility_dispatch_authority_g6.sql",
    );

    const acceptMethod = dispatchService.split("static async acceptRide(")[1]?.split(
      "/** Expira corrida",
    )[0];

    expect(acceptMethod).toBeTruthy();
    expect(acceptMethod).toContain("MobilityRpcService.acceptRideAtomic");
    expect(acceptMethod).not.toContain("updateRideWithGuards(");
    expect(acceptMethod).not.toContain("DriverAvailabilityService.setBusy");
    expect(acceptMethod).not.toContain("logStateChange(");

    expect(rpcService).toContain('"acceptRide"');
    expect(rpcService).toContain("acceptRideAtomic");
    expect(broker).toContain("handleAcceptRide");
    expect(broker).toContain('"mobility_accept_ride_atomic"');
    expect(broker).toContain(
      "User cannot accept rides with this driver profile",
    );

    expect(dispatchMigration).toContain("CREATE OR REPLACE FUNCTION public.accept_ride_atomic");
    expect(dispatchMigration).toContain("FOR UPDATE NOWAIT");
    expect(dispatchMigration).toContain("UPDATE public.driver_availability");
    expect(dispatchMigration).toContain("INSERT INTO public.ride_state_audit");
    expect(dispatchMigration).toContain("FROM PUBLIC, anon, authenticated");
    expect(dispatchMigration).toContain("TO service_role");
  });

  it("passes exactly the wrapper's declared arguments to mobility_accept_ride_atomic", () => {
    const broker = readProjectFile("supabase/functions/mobility-rpc/index.ts");
    const wrapperMigration = readProjectFile(
      "supabase/migrations/20260909145813_preserve_requester_pin_on_driver_requirement_g7.sql",
    );

    // Parâmetros declarados pela wrapper vigente na linhagem (G7).
    const signature = wrapperMigration.match(
      /CREATE OR REPLACE FUNCTION public\.mobility_accept_ride_atomic\(\s*([\s\S]*?)\)\s*\nRETURNS/,
    )?.[1];
    expect(signature).toBeTruthy();
    const declaredParams = (signature ?? "")
      .split(",")
      .map((entry) => entry.trim().split(/\s+/)[0])
      .filter(Boolean)
      .sort();

    // Argumentos que o broker realmente passa na chamada do aceite.
    const callBlock = broker
      .split('"mobility_accept_ride_atomic",')[1]
      ?.split(");")[0];
    expect(callBlock).toBeTruthy();
    const passedArgs = [...(callBlock ?? "").matchAll(/^\s*(p_[a-z_]+):/gm)]
      .map((match) => match[1])
      .sort();

    // PostgREST resolve a RPC por nome + nomes dos argumentos: um argumento
    // extra (ex.: p_actor_user_id) gera PGRST202 e o aceite falha sempre.
    // A autoridade do ator é conferida pelo broker antes da chamada
    // (profileBelongsToUser ou admin + MFA); a wrapper é service_role-only.
    expect(passedArgs).toEqual(declaredParams);
    expect(passedArgs).not.toContain("p_actor_user_id");

    // A wrapper delega pra primitiva canônica do aceite.
    expect(wrapperMigration).toContain("SELECT public.accept_ride_atomic(");
  });
});
