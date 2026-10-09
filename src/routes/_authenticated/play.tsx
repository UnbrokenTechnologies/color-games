import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/play")({
  head: () => ({
    meta: [
      { title: "Play — ColorArena" },
      { name: "description", content: "Live colour rounds every minute. Place your free-credit pick." },
      { property: "og:title", content: "Play — ColorArena" },
      { property: "og:description", content: "Live colour rounds every minute." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Play,
});

type Color = "red" | "green" | "violet";
const COLORS: { id: Color; label: string; mult: string; cls: string }[] = [
  { id: "red", label: "Red", mult: "2×", cls: "bg-game-red" },
  { id: "violet", label: "Violet", mult: "4.5×", cls: "bg-game-violet" },
  { id: "green", label: "Green", mult: "2×", cls: "bg-game-green" },
];
const dot: Record<string, string> = { red: "bg-game-red", green: "bg-game-green", violet: "bg-game-violet" };
const AMOUNTS = [10, 50, 100, 500, 1000];

function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const round = Math.floor(now / 60000);
  const left = 60 - Math.floor((now / 1000) % 60);
  return { round, left };
}

function Play() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = Route.useRouteContext();
  const { round, left } = useClock();
  const [amount, setAmount] = useState(100);
  const lastRound = useRef(round);

  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      if (error) throw error;
      return data;
    },
  });
  const history = useQuery({
    queryKey: ["rounds"],
    queryFn: async () => {
      const { data } = await supabase.from("rounds").select("round_no,result").order("round_no", { ascending: false }).limit(20);
      return data ?? [];
    },
  });
  const bets = useQuery({
    queryKey: ["bets"],
    queryFn: async () => {
      const { data } = await supabase.from("bets").select("*").order("created_at", { ascending: false }).limit(20);
      return data ?? [];
    },
  });

  const refresh = () => qc.invalidateQueries();

  useEffect(() => {
    supabase.rpc("settle_rounds").then(refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (round !== lastRound.current) {
      lastRound.current = round;
      const before = bets.data?.filter((b) => b.round_no === round - 1) ?? [];
      supabase.rpc("settle_rounds").then(async () => {
        await qc.invalidateQueries();
        const { data } = await supabase.from("rounds").select("result").eq("round_no", round - 1).maybeSingle();
        if (data?.result) toast(`Round result: ${data.result.toUpperCase()}`);
        if (before.length) {
          const { data: mine } = await supabase.from("bets").select("payout").eq("round_no", round - 1);
          const won = (mine ?? []).reduce((s, b) => s + (b.payout ?? 0), 0);
          if (won > 0) toast.success(`You won ${won} credits!`);
        }
      });
    }
  }, [round, bets.data, qc]);

  async function bet(color: Color) {
    const { error } = await supabase.rpc("place_bet", { _color: color, _amount: amount });
    if (error) { toast.error(error.message); return; }
    toast.success(`${amount} on ${color}`);
    refresh();
  }

  async function bonus() {
    const { error } = await supabase.rpc("claim_daily_bonus");
    if (error) { toast.error(error.message); return; }
    toast.success("+500 credits");
    refresh();
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const closed = left <= 5;
  const current = bets.data?.filter((b) => b.round_no === round) ?? [];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="flex items-center justify-between gap-2">
          <span className="font-display text-xl font-extrabold">ColorArena</span>
          <div className="flex items-center gap-2">
            <div className="rounded-full bg-secondary px-4 py-2 text-sm font-bold">
              <span className="text-primary">{profile.data?.credits ?? "—"}</span> credits
            </div>
            <Link to="/wallet" className="text-sm font-bold text-primary">Wallet</Link>
            <Link to="/history" className="text-sm font-bold text-primary">History</Link>
            <Link to="/leaderboard" className="text-sm font-bold text-primary">Leaderboard</Link>
            <Link to="/staff" className="text-sm font-bold text-muted-foreground">Staff</Link>
            <Button size="sm" variant="ghost" onClick={signOut}>Sign out</Button>
          </div>
        </header>

        <section className="mt-6 rounded-3xl border bg-card p-6 text-center">
          <div className="text-sm text-muted-foreground">Round #{round % 100000}</div>
          <div className={cn("font-display text-7xl font-extrabold tabular-nums", closed && "text-destructive")}>
            00:{String(left).padStart(2, "0")}
          </div>
          <div className="text-sm text-muted-foreground">{closed ? "Picks closed — result coming" : "Make your pick"}</div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary transition-all" style={{ width: `${(left / 60) * 100}%` }} />
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {AMOUNTS.map((a) => (
              <button key={a} onClick={() => setAmount(a)}
                className={cn("rounded-full border px-4 py-1.5 text-sm font-bold", amount === a ? "bg-primary text-primary-foreground" : "bg-secondary")}>
                {a}
              </button>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3">
            {COLORS.map((c) => (
              <button key={c.id} disabled={closed} onClick={() => bet(c.id)}
                className={cn(c.cls, "rounded-2xl py-6 font-display text-xl font-extrabold text-foreground shadow-lg transition active:scale-95 disabled:opacity-40")}>
                {c.label}<div className="text-sm font-semibold opacity-90">{c.mult}</div>
              </button>
            ))}
          </div>
          {current.length > 0 && (
            <div className="mt-4 text-sm text-muted-foreground">
              This round: {current.map((b) => `${b.amount} on ${b.color}`).join(", ")}
            </div>
          )}
        </section>

        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={bonus}>Claim daily +500 bonus</Button>
        </div>

        <section className="mt-6 rounded-3xl border bg-card p-5">
          <h2 className="font-display text-lg font-bold">Recent results</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {history.data?.length ? history.data.map((r) => (
              <span key={r.round_no} title={`#${r.round_no % 100000}`} className={cn("h-7 w-7 rounded-full", dot[r.result ?? ""])} />
            )) : <span className="text-sm text-muted-foreground">No rounds yet.</span>}
          </div>
        </section>

        <section className="mt-4 rounded-3xl border bg-card p-5">
          <h2 className="flex items-center justify-between font-display text-lg font-bold">
            My picks
            <Link to="/history" className="text-sm font-bold text-primary">View all</Link>
          </h2>
          <ul className="mt-3 divide-y">
            {bets.data?.length ? bets.data.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2 text-sm">
                <span className="flex items-center gap-2"><span className={cn("h-3 w-3 rounded-full", dot[b.color])} />#{b.round_no % 100000} · {b.amount}</span>
                <span className={cn("font-bold", b.payout == null ? "text-muted-foreground" : b.payout > 0 ? "text-game-green" : "text-game-red")}>
                  {b.payout == null ? "pending" : b.payout > 0 ? `+${b.payout}` : "lost"}
                </span>
              </li>
            )) : <li className="py-2 text-sm text-muted-foreground">No picks yet.</li>}
          </ul>
        </section>
        <p className="mt-6 text-center text-xs text-muted-foreground">Credits are free and have no cash value.</p>
      </div>
    </main>
  );
}
