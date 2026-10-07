import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Constants, type Database } from "@/integrations/supabase/types";

type Role = Database["public"]["Enums"]["app_role"];
const ROLE_LABEL: Record<Role, string> = {
  support: "Support", game_manager: "Game manager", admin: "Admin", super_admin: "Super admin", auditor: "Auditor",
};

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({
    meta: [
      { title: "Staff dashboard — ColorArena" },
      { name: "description", content: "Staff tools for ColorArena support, game managers, admins and auditors." },
      { property: "og:title", content: "Staff dashboard — ColorArena" },
      { property: "og:description", content: "Staff tools for ColorArena." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Staff,
});

function useMyRoles(userId: string) {
  return useQuery({
    queryKey: ["my-roles", userId],
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
      return (data ?? []).map((r) => r.role);
    },
  });
}

function Staff() {
  const { user } = Route.useRouteContext();
  const roles = useMyRoles(user.id);
  const has = (...r: Role[]) => r.some((x) => roles.data?.includes(x));

  if (roles.isLoading) return <Shell><p className="text-muted-foreground">Loading…</p></Shell>;
  if (!roles.data?.length) return <Shell><p className="text-muted-foreground">You don't have staff access.</p></Shell>;

  const tabs = [
    has("support", "admin", "super_admin") && { id: "players", label: "Players", el: <Players canAdjust={has("admin", "super_admin")} canRoles={has("super_admin")} /> },
    has("game_manager", "admin", "super_admin", "auditor") && { id: "rounds", label: "Rounds", el: <Rounds canSettle={has("game_manager", "admin", "super_admin")} /> },
    has("auditor", "admin", "super_admin") && { id: "audit", label: "Audit log", el: <Audit /> },
  ].filter(Boolean) as { id: string; label: string; el: React.ReactNode }[];

  return (
    <Shell>
      <p className="text-sm text-muted-foreground">Your roles: {roles.data.map((r) => ROLE_LABEL[r]).join(", ")}</p>
      <Tabs defaultValue={tabs[0]?.id ?? "players"} className="mt-4">
        <TabsList>{tabs.map((t) => <TabsTrigger key={t.id} value={t.id}>{t.label}</TabsTrigger>)}</TabsList>
        {tabs.map((t) => <TabsContent key={t.id} value={t.id}>{t.el}</TabsContent>)}
      </Tabs>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-5xl px-4 py-6">
        <header className="mb-4 flex items-center justify-between">
          <span className="font-display text-xl font-extrabold">Staff dashboard</span>
          <Link to="/play" className="text-sm font-bold text-primary">← Back to play</Link>
        </header>
        {children}
      </div>
    </main>
  );
}

function Players({ canAdjust, canRoles }: { canAdjust: boolean; canRoles: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["staff-players", search],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_list_players", { _search: search.trim() });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function adjust(id: string) {
    const d = prompt("Credit change (e.g. 500 or -200):");
    if (!d) return;
    const reason = prompt("Reason (saved in the audit log):");
    if (!reason) return;
    const { error } = await supabase.rpc("staff_adjust_credits", { _user: id, _delta: parseInt(d, 10), _reason: reason });
    if (error) { toast.error(error.message); return; }
    toast.success("Credits updated");
    qc.invalidateQueries({ queryKey: ["staff-players"] });
  }
  async function setRole(id: string, role: Role, grant: boolean) {
    const { error } = await supabase.rpc("staff_set_role", { _user: id, _role: role, _grant: grant });
    if (error) { toast.error(error.message); return; }
    toast.success(grant ? "Role granted" : "Role removed");
    qc.invalidateQueries();
  }

  return (
    <div className="rounded-3xl border bg-card p-5">
      <Input placeholder="Search by name or player ID" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul className="mt-4 divide-y">
        {q.data?.map((p) => (
          <li key={p.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold">{p.display_name}</div>
                <div className="text-xs text-muted-foreground">{p.id} · joined {new Date(p.created_at).toLocaleDateString()}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-primary">{p.credits} credits</span>
                {canAdjust && <Button size="sm" variant="secondary" onClick={() => adjust(p.id)}>Adjust</Button>}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {Constants.public.Enums.app_role.map((r) => {
                const on = p.roles?.includes(r);
                if (!canRoles && !on) return null;
                return (
                  <button key={r} disabled={!canRoles} onClick={() => setRole(p.id, r, !on)}
                    className={`rounded-full border px-2 py-0.5 text-xs ${on ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
                    {ROLE_LABEL[r]}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
        {q.error && <li className="py-2 text-sm text-destructive">{(q.error as Error).message}</li>}
      </ul>
    </div>
  );
}

function Rounds({ canSettle }: { canSettle: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["staff-rounds"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_round_stats", { _limit: 30 });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 15000,
  });
  async function settle() {
    const { error } = await supabase.rpc("staff_settle_now");
    if (error) { toast.error(error.message); return; }
    toast.success("Pending rounds settled");
    qc.invalidateQueries({ queryKey: ["staff-rounds"] });
  }
  return (
    <div className="rounded-3xl border bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Recent rounds</h2>
        {canSettle && <Button size="sm" onClick={settle}>Settle pending rounds</Button>}
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="text-left text-muted-foreground"><tr><th>Round</th><th>Result</th><th>Picks</th><th>Staked</th><th>Paid</th></tr></thead>
        <tbody>
          {q.data?.map((r) => (
            <tr key={r.round_no} className="border-t">
              <td className="py-1.5">#{r.round_no % 100000}</td><td className="capitalize">{r.result ?? "—"}</td>
              <td>{r.picks}</td><td>{r.staked}</td><td>{r.paid}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Audit() {
  const q = useQuery({
    queryKey: ["audit"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 15000,
  });
  return (
    <div className="rounded-3xl border bg-card p-5">
      <h2 className="font-display text-lg font-bold">Staff actions</h2>
      <ul className="mt-3 divide-y">
        {q.data?.map((a) => (
          <li key={a.id} className="py-2 text-sm">
            <div className="flex justify-between gap-2">
              <span><b>{a.actor_name ?? a.actor_id}</b> · {a.action.replace(/_/g, " ")}</span>
              <span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleString()}</span>
            </div>
            <div className="text-xs text-muted-foreground">
              {a.target_user && <>Player {a.target_user} · </>}{JSON.stringify(a.details)}
            </div>
          </li>
        ))}
        {!q.data?.length && <li className="py-2 text-sm text-muted-foreground">No staff actions yet.</li>}
      </ul>
    </div>
  );
}
