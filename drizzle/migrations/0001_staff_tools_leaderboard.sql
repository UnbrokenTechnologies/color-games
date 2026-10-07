CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_name text,
  action text NOT NULL,
  target_user uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit readers" ON public.audit_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'auditor') OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE INDEX audit_log_created_idx ON public.audit_log (created_at DESC);

CREATE OR REPLACE FUNCTION public.has_any_role(_roles app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = any(_roles))
$$;

CREATE OR REPLACE FUNCTION public.write_audit(_action text, _target uuid, _details jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  insert into public.audit_log (actor_id, actor_name, action, target_user, details)
  values (auth.uid(), (select display_name from public.profiles where id = auth.uid()), _action, _target, coalesce(_details,'{}'::jsonb))
$$;
REVOKE EXECUTE ON FUNCTION public.write_audit(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_leaderboard(_limit int DEFAULT 50)
RETURNS TABLE(rank bigint, user_id uuid, display_name text, earned bigint, is_me boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  with t as (
    select p.id, p.display_name, coalesce(sum(b.payout - b.amount) filter (where b.payout is not null),0)::bigint earned
    from public.profiles p left join public.bets b on b.user_id = p.id group by p.id, p.display_name
  ), r as (select rank() over (order by earned desc, id) rk, * from t)
  select rk, id, display_name, earned, id = auth.uid() from r
  where auth.uid() is not null and (rk <= least(greatest(_limit,1),200) or id = auth.uid())
  order by rk
$$;

CREATE OR REPLACE FUNCTION public.staff_list_players(_search text DEFAULT '')
RETURNS TABLE(id uuid, display_name text, credits int, created_at timestamptz, roles app_role[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_any_role(array['support','admin','super_admin']::app_role[]) then raise exception 'Not allowed'; end if;
  return query select p.id, p.display_name, p.credits, p.created_at,
    coalesce((select array_agg(r.role) from public.user_roles r where r.user_id = p.id), '{}')
  from public.profiles p
  where _search = '' or p.display_name ilike '%'||_search||'%' or p.id::text = _search
  order by p.created_at desc limit 100;
end $$;

CREATE OR REPLACE FUNCTION public.staff_adjust_credits(_user uuid, _delta int, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_any_role(array['admin','super_admin']::app_role[]) then raise exception 'Not allowed'; end if;
  if _delta = 0 or abs(_delta) > 100000 then raise exception 'Adjustment must be between -100000 and 100000'; end if;
  if coalesce(trim(_reason),'') = '' then raise exception 'A reason is required'; end if;
  perform set_config('app.trusted','on',true);
  update public.profiles set credits = greatest(credits + _delta, 0) where id = _user;
  if not found then raise exception 'Player not found'; end if;
  perform public.write_audit('adjust_credits', _user, jsonb_build_object('delta',_delta,'reason',_reason));
end $$;

CREATE OR REPLACE FUNCTION public.staff_set_role(_user uuid, _role app_role, _grant boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_role(auth.uid(),'super_admin') then raise exception 'Only super admins can change roles'; end if;
  if _user = auth.uid() and _role = 'super_admin' and not _grant then raise exception 'You cannot remove your own super admin role'; end if;
  if _grant then
    insert into public.user_roles (user_id, role) select _user, _role
      where not exists (select 1 from public.user_roles where user_id=_user and role=_role);
  else
    delete from public.user_roles where user_id = _user and role = _role;
  end if;
  perform public.write_audit(case when _grant then 'grant_role' else 'revoke_role' end, _user, jsonb_build_object('role',_role));
end $$;

CREATE OR REPLACE FUNCTION public.staff_round_stats(_limit int DEFAULT 30)
RETURNS TABLE(round_no bigint, result text, settled_at timestamptz, picks bigint, staked bigint, paid bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_any_role(array['game_manager','admin','super_admin','auditor']::app_role[]) then raise exception 'Not allowed'; end if;
  return query select r.round_no, r.result, r.settled_at, count(b.id), coalesce(sum(b.amount),0)::bigint, coalesce(sum(b.payout),0)::bigint
  from public.rounds r left join public.bets b on b.round_no = r.round_no
  group by r.round_no order by r.round_no desc limit least(_limit,200);
end $$;

CREATE OR REPLACE FUNCTION public.staff_settle_now()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_any_role(array['game_manager','admin','super_admin']::app_role[]) then raise exception 'Not allowed'; end if;
  perform public.settle_rounds();
  perform public.write_audit('force_settle', null, '{}'::jsonb);
end $$;