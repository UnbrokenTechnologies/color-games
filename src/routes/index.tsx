import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ColorArena — free colour prediction game" },
      { name: "description", content: "Pick red, green or violet every minute. Play with free credits only — no money, ever." },
      { property: "og:title", content: "ColorArena — free colour prediction game" },
      { property: "og:description", content: "Pick a colour every minute and climb with free credits. No real money involved." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-6 py-8">
        <header className="flex items-center justify-between">
          <span className="font-display text-2xl font-extrabold">ColorArena</span>
          <Button asChild variant="secondary"><Link to="/auth">Sign in</Link></Button>
        </header>
        <section className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="mb-8 flex gap-3">
            <span className="h-16 w-16 rotate-[-8deg] rounded-2xl bg-game-red" />
            <span className="h-16 w-16 rounded-full bg-game-violet" />
            <span className="h-16 w-16 rotate-[8deg] rounded-2xl bg-game-green" />
          </div>
          <h1 className="font-display text-5xl font-extrabold leading-tight sm:text-7xl">
            Call the colour.<br /><span className="text-primary">Every minute.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            A new round starts every 60 seconds. Pick red, green or violet using free credits.
            Credits have no cash value and can't be bought or withdrawn.
          </p>
          <Button asChild size="lg" className="mt-8 h-14 px-10 text-lg font-bold">
            <Link to="/play">Play free — get 1,000 credits</Link>
          </Button>
          <div className="mt-12 grid w-full max-w-2xl gap-4 text-left sm:grid-cols-3">
            {[
              ["Red or Green", "Wins pay 2× your pick"],
              ["Violet", "Rarer — pays 4.5×"],
              ["Daily bonus", "+500 credits every 24h"],
            ].map(([t, d]) => (
              <div key={t} className="rounded-2xl border bg-card p-5">
                <div className="font-display text-lg font-bold">{t}</div>
                <div className="text-sm text-muted-foreground">{d}</div>
              </div>
            ))}
          </div>
        </section>
        <footer className="pt-8 text-center text-xs text-muted-foreground">
          For entertainment only. No real money, prizes or withdrawals.
        </footer>
      </div>
    </main>
  );
}
