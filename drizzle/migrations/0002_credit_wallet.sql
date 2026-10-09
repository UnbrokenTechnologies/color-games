CREATE TABLE public.credit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null,
  amount integer not null,
  note text,
  created_at timestamptz not null default now()
);
GRANT SELECT ON public.credit_events TO authenticated;
GRANT ALL ON public.credit_events TO service_role;
ALTER TABLE public.credit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own credit events" ON public.credit_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX credit_events_user_idx ON public.credit_events(user_id, created_at desc);

CREATE OR REPLACE FUNCTION public.claim_daily_bonus()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  perform set_config('app.trusted','on',true);
  update public.profiles set credits = credits + 500, last_bonus_at = now()
   where id = auth.uid() and (last_bonus_at is null or last_bonus_at < now() - interval '24 hours');
  if not found then raise exception 'Bonus already claimed in the last 24 hours'; end if;
  insert into public.credit_events(user_id, kind, amount, note) values (auth.uid(), 'bonus', 500, 'Daily bonus');
  return 500;
end $function$;

CREATE OR REPLACE FUNCTION public.staff_adjust_credits(_user uuid, _delta integer, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not public.has_any_role(array['admin','super_admin']::app_role[]) then raise exception 'Not allowed'; end if;
  if _delta = 0 or abs(_delta) > 100000 then raise exception 'Adjustment must be between -100000 and 100000'; end if;
  if coalesce(trim(_reason),'') = '' then raise exception 'A reason is required'; end if;
  perform set_config('app.trusted','on',true);
  update public.profiles set credits = greatest(credits + _delta, 0) where id = _user;
  if not found then raise exception 'Player not found'; end if;
  insert into public.credit_events(user_id, kind, amount, note) values (_user, 'staff', _delta, _reason);
  perform public.write_audit('adjust_credits', _user, jsonb_build_object('delta',_delta,'reason',_reason));
end $function$;

CREATE OR REPLACE FUNCTION public.get_wallet_history(_limit integer default 100)
 RETURNS TABLE(kind text, amount integer, note text, created_at timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select * from (
    select e.kind, e.amount, e.note, e.created_at from public.credit_events e where e.user_id = auth.uid()
    union all
    select 'pick', -b.amount, b.color || ' · round #' || (b.round_no % 100000), b.created_at from public.bets b where b.user_id = auth.uid()
    union all
    select 'win', b.payout, b.color || ' · round #' || (b.round_no % 100000), coalesce(r.settled_at, b.created_at)
      from public.bets b left join public.rounds r on r.round_no = b.round_no
      where b.user_id = auth.uid() and coalesce(b.payout,0) > 0
  ) h order by created_at desc limit least(greatest(_limit,1),500)
$$;
GRANT EXECUTE ON FUNCTION public.get_wallet_history(integer) TO authenticated;