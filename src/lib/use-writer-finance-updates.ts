import { useEffect } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabaseConfig, useSupabase } from "./supabase-config";

export function useWriterFinanceUpdates(enabled: boolean, refresh: () => void) {
  useEffect(() => {
    if (!enabled || !useSupabase) return;

    const { url, key } = supabaseConfig();
    const client = createBrowserClient(url, key);
    let listening = true;
    let channel: RealtimeChannel | undefined;

    async function subscribe() {
      const { data } = await client.auth.getSession();
      if (!listening || !data.session) return;
      await client.realtime.setAuth();
      if (!listening) return;
      const updates = {
        schema: "public",
        table: "writer_finance_updates",
        filter: "writer_id=eq." + data.session.user.id,
      };
      channel = client
        .channel("writerswave-finance:" + data.session.user.id)
        .on("postgres_changes", { event: "INSERT", ...updates }, refresh)
        .on("postgres_changes", { event: "UPDATE", ...updates }, refresh)
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && listening) refresh();
        });
    }

    void subscribe().catch(() => {
      // The workspace's regular refresh still reads the committed ledger.
    });
    window.addEventListener("focus", refresh);
    return () => {
      listening = false;
      window.removeEventListener("focus", refresh);
      if (channel) void client.removeChannel(channel);
    };
  }, [enabled, refresh]);
}
