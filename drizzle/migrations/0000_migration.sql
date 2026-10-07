create type public.app_role as enum ('support','game_manager','admin','super_admin','auditor');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Player',
  credits integer not null default 1000,
  last_bonus_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "own profile update" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- prevent users editing credits directly
create or replace function public.protect_credits() returns trigger language plpgsql as $$
begin
  if current_setting('app.trusted', true) is distinct from 'on' then
    new.credits := old.credits; new.last_bonus_at := old.last_bonus_at;
  end if;
  return new;
end $$;
create trigger protect_credits before update on public.profiles for each row execute function public.protect_credits();

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1), 'Player'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.rounds (
  round_no bigint primary key,
  result text check (result in ('red','green','violet')),
  settled_at timestamptz
);
grant select on public.rounds to authenticated, anon;
grant all on public.rounds to service_role;
alter table public.rounds enable row level security;
create policy "settled rounds public" on public.rounds for select to anon, authenticated using (result is not null);

create table public.bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  round_no bigint not null,
  color text not null check (color in ('red','green','violet')),
  amount integer not null check (amount > 0),
  payout integer,
  created_at timestamptz not null default now()
);
grant select on public.bets to authenticated;
grant all on public.bets to service_role;
alter table public.bets enable row level security;
create policy "own bets" on public.bets for select to authenticated using (auth.uid() = user_id);

create or replace function public.current_round() returns bigint language sql stable as $$
  select floor(extract(epoch from now()) / 60)::bigint
$$;

create or replace function public.place_bet(_color text, _amount integer) returns void
language plpgsql security definer set search_path = public as $$
declare r bigint := public.current_round(); secs int;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if _color not in ('red','green','violet') then raise exception 'Invalid colour'; end if;
  if _amount < 10 or _amount > 1000 then raise exception 'Bet must be 10-1000 credits'; end if;
  secs := 60 - (floor(extract(epoch from now()))::bigint % 60);
  if secs <= 5 then raise exception 'Betting closed for this round'; end if;
  perform set_config('app.trusted','on',true);
  update public.profiles set credits = credits - _amount where id = auth.uid() and credits >= _amount;
  if not found then raise exception 'Not enough credits'; end if;
  insert into public.bets (user_id, round_no, color, amount) values (auth.uid(), r, _color, _amount);
end $$;

create or replace function public.settle_rounds() returns void
language plpgsql security definer set search_path = public as $$
declare r bigint; res text; x float;
begin
  perform set_config('app.trusted','on',true);
  for r in select distinct b.round_no from public.bets b where b.payout is null and b.round_no < public.current_round()
           union select public.current_round() - 1 loop
    select result into res from public.rounds where round_no = r;
    if res is null then
      x := random();
      res := case when x < 0.1 then 'violet' when x < 0.55 then 'red' else 'green' end;
      insert into public.rounds (round_no, result, settled_at) values (r, res, now())
        on conflict (round_no) do update set result = coalesce(rounds.result, excluded.result), settled_at = coalesce(rounds.settled_at, now())
        returning result into res;
    end if;
    with w as (
      update public.bets set payout = case when color = res then (case when res='violet' then amount*45/10 else amount*2 end) else 0 end
      where round_no = r and payout is null returning user_id, payout)
    update public.profiles p set credits = p.credits + s.total
      from (select user_id, sum(payout) total from w group by user_id) s where p.id = s.user_id;
  end loop;
end $$;

create or replace function public.claim_daily_bonus() returns integer
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.trusted','on',true);
  update public.profiles set credits = credits + 500, last_bonus_at = now()
   where id = auth.uid() and (last_bonus_at is null or last_bonus_at < now() - interval '24 hours');
  if not found then raise exception 'Bonus already claimed in the last 24 hours'; end if;
  return 500;
end $$;

revoke execute on function public.place_bet(text,integer), public.settle_rounds(), public.claim_daily_bonus() from public, anon;
grant execute on function public.place_bet(text,integer), public.settle_rounds(), public.claim_daily_bonus() to authenticated;