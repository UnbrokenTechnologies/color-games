import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({
    meta: [
      { title: "Leaderboard — ColorArena" },
      { name: "description", content: "Live ranking of ColorArena players by free credits earned." },
      { property: "og:title", content: "Leaderboard — ColorArena" },
      { property: "og:description", content: "See who's earned the most free credits." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Leaderboard,
});

function Leaderboard() {
  const q = useQuery({
    queryKey: ["leaderboard"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_leaderboard", { _limit: 50 });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 10000,
  });
  const me = q.data?.find((r) => r.is_me);
  const top = q.data?.filter((r) => r.rank <= 50) ?? [];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="flex items-center justify-between">
          <span className="font-display text-xl font-extrabold">Leaderboard</span>
          <Link to="/play" className="text-sm font-bold text-primary">← Back to play</Link>
        </header>
        <section className="mt-6 rounded-3xl border bg-card p-6 text-center">
          <div className="text-sm text-muted-foreground">Your rank</div>
          <div className="font-display text-6xl font-extrabold">{me ? `#${me.rank}` : "—"}</div>
          <div className="text-sm text-muted-foreground">
            {me ? `${me.earned >= 0 ? "+" : ""}${me.earned} credits earned` : "Loading…"}
          </div>
        </section>
        <section className="mt-4 rounded-3xl border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Top players</h2>
            <span className="text-xs text-muted-foreground">Updates every 10s</span>
          </div>
          <ol className="mt-3 divide-y">
            {top.map((r) => (
              <li key={r.user_id} className={cn("flex items-center justify-between py-2 text-sm", r.is_me && "font-bold text-primary")}>
                <span className="flex items-center gap-3">
                  <span className="w-8 tabular-nums text-muted-foreground">#{r.rank}</span>
                  {r.display_name}{r.is_me && " (you)"}
                </span>
                <span className={cn("tabular-nums", r.earned >= 0 ? "text-game-green" : "text-game-red")}>
                  {r.earned >= 0 ? "+" : ""}{r.earned}
                </span>
              </li>
            ))}
            {!top.length && <li className="py-2 text-sm text-muted-foreground">No players yet.</li>}
          </ol>
        </section>
        <p className="mt-6 text-center text-xs text-muted-foreground">Earned = winnings minus picks. Credits are free and have no cash value.</p>
      </div>
    </main>
  );
}
