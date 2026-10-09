import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({
    meta: [
      { title: "Wallet — ColorArena" },
      { name: "description", content: "Your free credit balance and full credit history." },
      { property: "og:title", content: "Wallet — ColorArena" },
      { property: "og:description", content: "Free credit balance and history. No cash value." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Wallet,
});

const LABEL: Record<string, string> = { bonus: "Daily bonus", pick: "Pick", win: "Win", staff: "Staff adjustment" };

function Wallet() {
  const { user } = Route.useRouteContext();
  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      if (error) throw error;
      return data;
    },
  });
  const history = useQuery({
    queryKey: ["wallet-history"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_wallet_history", { _limit: 200 });
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="flex items-center justify-between">
          <span className="font-display text-xl font-extrabold">Wallet</span>
          <Link to="/play" className="text-sm font-bold text-primary">Back to play</Link>
        </header>
        <section className="mt-6 rounded-3xl border bg-card p-6 text-center">
          <div className="text-sm text-muted-foreground">Balance</div>
          <div className="font-display text-6xl font-extrabold text-primary tabular-nums">{profile.data?.credits ?? "—"}</div>
          <div className="text-sm text-muted-foreground">free credits · no cash value</div>
        </section>
        <section className="mt-4 rounded-3xl border bg-card p-5">
          <h2 className="font-display text-lg font-bold">History</h2>
          <ul className="mt-3 divide-y">
            {history.data?.length ? history.data.map((h, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <div className="font-bold">{LABEL[h.kind] ?? h.kind}</div>
                  <div className="text-xs text-muted-foreground">{h.note} · {new Date(h.created_at).toLocaleString()}</div>
                </div>
                <span className={cn("font-bold tabular-nums", h.amount >= 0 ? "text-game-green" : "text-game-red")}>
                  {h.amount >= 0 ? `+${h.amount}` : h.amount}
                </span>
              </li>
            )) : <li className="py-2 text-sm text-muted-foreground">{history.isLoading ? "Loading…" : "No activity yet."}</li>}
          </ul>
        </section>
        <p className="mt-6 text-center text-xs text-muted-foreground">Credits can't be bought, sold or withdrawn.</p>
      </div>
    </main>
  );
}
