import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({
    meta: [
      { title: "My Game History — ColorArena" },
      { name: "description", content: "Your complete pick history: every round, pick and result." },
      { property: "og:title", content: "My Game History — ColorArena" },
      { property: "og:description", content: "Every pick, result and outcome in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: History,
});

type Bet = {
  id: string;
  round_no: number;
  color: string;
  amount: number;
  payout: number | null;
  created_at: string;
  result: string | null;
};

const dot: Record<string, string> = { red: "bg-game-red", green: "bg-game-green", violet: "bg-game-violet" };
const PAGE = 100;

function History() {
  const bets = useQuery({
    queryKey: ["game-history"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bets")
        .select("id, round_no, color, amount, payout, created_at, rounds(result)")
        .order("round_no", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as Bet[];
    },
  });

  const rows = bets.data ?? [];
  const settled = rows.filter((b) => b.payout != null);
  const wins = settled.filter((b) => (b.payout ?? 0) > 0);
  const staked = settled.reduce((s, b) => s + b.amount, 0);
  const returned = settled.reduce((s, b) => s + (b.payout ?? 0), 0);
  const net = returned - staked;
  const winRate = settled.length ? Math.round((wins.length / settled.length) * 100) : null;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="flex items-center justify-between">
          <span className="font-display text-xl font-extrabold">My game history</span>
          <Link to="/play" className="text-sm font-bold text-primary">Back to play</Link>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border bg-card p-4 text-center">
            <div className="font-display text-2xl font-extrabold tabular-nums">{settled.length}</div>
            <div className="text-xs text-muted-foreground">rounds played</div>
          </div>
          <div className="rounded-2xl border bg-card p-4 text-center">
            <div className="font-display text-2xl font-extrabold tabular-nums">{wins.length}</div>
            <div className="text-xs text-muted-foreground">wins</div>
          </div>
          <div className="rounded-2xl border bg-card p-4 text-center">
            <div className="font-display text-2xl font-extrabold tabular-nums">{winRate ?? "—"}%</div>
            <div className="text-xs text-muted-foreground">win rate</div>
          </div>
          <div className="rounded-2xl border bg-card p-4 text-center">
            <div className={cn("font-display text-2xl font-extrabold tabular-nums", net > 0 ? "text-game-green" : net < 0 ? "text-game-red" : "")}>
              {net > 0 ? `+${net}` : net}
            </div>
            <div className="text-xs text-muted-foreground">net credits</div>
          </div>
        </section>

        <section className="mt-4 rounded-3xl border bg-card p-5">
          <h2 className="font-display text-lg font-bold">All picks</h2>
          <ul className="mt-3 divide-y">
            {rows.length ? rows.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className={cn("h-3 w-3 rounded-full", dot[b.color])} />
                  <span>
                    <span className="font-bold tabular-nums">#{b.round_no % 100000}</span>
                    <span className="text-muted-foreground"> · {b.amount} on {b.color}</span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {b.result && <span className={cn("h-3 w-3 rounded-full", dot[b.result])} />}
                  <span className={cn("font-bold tabular-nums", b.payout == null ? "text-muted-foreground" : (b.payout ?? 0) > 0 ? "text-game-green" : "text-game-red")}>
                    {b.payout == null ? "pending" : (b.payout ?? 0) > 0 ? `+${b.payout}` : "lost"}
                  </span>
                </span>
              </li>
            )) : <li className="py-2 text-sm text-muted-foreground">{bets.isLoading ? "Loading…" : "No picks yet."}</li>}
          </ul>
          {rows.length >= 500 && <p className="mt-2 text-xs text-muted-foreground">Showing your latest 500 picks.</p>}
        </section>
        <p className="mt-6 text-center text-xs text-muted-foreground">Credits are free and have no cash value.</p>
      </div>
    </main>
  );
}
