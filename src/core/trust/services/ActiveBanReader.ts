import { supabase } from "@/integrations/supabase";

class ActiveBanReader {
  async readCurrent(): Promise<boolean> {
    const { data, error } = await supabase.rpc("has_current_active_ban");

    if (error) throw error;
    // Fail-closed: only an explicit boolean ack proves ban state. A null,
    // string, numeric or object payload is a broken response, never proof
    // that the user is unbanned (which would restore posting/messaging).
    if (typeof data !== "boolean") {
      throw new Error("Invalid active ban response");
    }
    return data;
  }
}

export const activeBanReader = new ActiveBanReader();
