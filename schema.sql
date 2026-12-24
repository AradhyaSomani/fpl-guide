-- Paste all of this into Supabase: SQL Editor, New query, Run.
-- It's safe to run again after an update. It never deletes anyone's saved data.

-- ---------- Saved plans: one row per person, which only they can read or change ----------
create table if not exists public.plans (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.plans drop constraint if exists plans_data_check;
alter table public.plans add constraint plans_data_check check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 40000);
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select, insert, update, delete on public.plans to authenticated;
drop policy if exists "Own plan only" on public.plans;
create policy "Own plan only" on public.plans for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------- Friends leagues ----------
-- Nobody can read or write these tables directly. Everything goes through the functions below, which check who is asking.
create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  owner uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.league_members (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nick text not null check (char_length(nick) between 1 and 20),
  joined_at timestamptz not null default clock_timestamp(),
  unique (league_id, user_id)
);
create unique index if not exists league_nicks on public.league_members (league_id, lower(nick));
create index if not exists league_members_user on public.league_members (user_id);
-- match is FPL's own fixture code. saved_at is set by the database, and a pick saved after the real kick-off scores nothing.
create table if not exists public.predictions (
  user_id uuid not null references auth.users (id) on delete cascade,
  match bigint not null check (match between 1 and 99999999),
  gw smallint not null check (gw between 1 and 38),
  kickoff timestamptz not null,
  home smallint not null check (home between 0 and 15),
  away smallint not null check (away between 0 and 15),
  scorer integer check (scorer between 1 and 99999),
  banker boolean not null default false,
  saved_at timestamptz not null default now(),
  primary key (user_id, match)
);
create unique index if not exists one_banker on public.predictions (user_id, gw) where banker;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.predictions enable row level security;
revoke all on public.leagues, public.league_members, public.predictions from anon, authenticated;

-- Names people type: no invisible or direction-changing characters, no double spaces.
create or replace function public.clean_name(t text, most int) returns text language sql immutable set search_path = '' as $$
  select nullif(left(btrim(regexp_replace(regexp_replace(coalesce(t, ''), '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'), '\s+', ' ', 'g')), most), '')
$$;
create or replace function public.who() returns uuid language plpgsql stable set search_path = '' as $$
begin if auth.uid() is null then raise exception 'Sign in first.'; end if; return auth.uid(); end $$;

-- When someone leaves, the longest-standing member takes over. An empty league disappears.
create or replace function public.tidy_league() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.leagues l set owner = (select m.user_id from public.league_members m where m.league_id = l.id order by m.joined_at limit 1)
    where l.id = old.league_id and (l.owner is null or l.owner = old.user_id);
  delete from public.leagues l where l.id = old.league_id and not exists (select 1 from public.league_members m where m.league_id = l.id);
  return null;
end $$;
drop trigger if exists tidy_league on public.league_members;
create trigger tidy_league after delete on public.league_members for each row execute function public.tidy_league();

create or replace function public.my_leagues() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'code', l.code, 'owner', l.owner = auth.uid(), 'nick', me.nick,
    'members', (select count(*) from public.league_members x where x.league_id = l.id)) order by me.joined_at), '[]'::jsonb)
  from public.league_members me join public.leagues l on l.id = me.league_id where me.user_id = auth.uid()
$$;

create or replace function public.join_league(invite text, nick text) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := public.who(); l uuid; n text := public.clean_name(join_league.nick, 20);
begin
  if n is null then raise exception 'Choose a name your friends will know.'; end if;
  select x.id into l from public.leagues x where x.code = upper(btrim(invite)) for update;       -- the lock keeps the member limit true when many join at once
  if l is null then raise exception 'No league has that code.'; end if;
  if exists (select 1 from public.league_members m where m.league_id = l and m.user_id = me) then return l; end if;
  if (select count(*) from public.league_members m where m.league_id = l) >= 50 then raise exception 'That league is full.'; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  if (select count(*) from public.league_members m where m.user_id = me) >= 10 then raise exception 'You can be in up to 10 leagues.'; end if;
  begin insert into public.league_members (league_id, user_id, nick) values (l, me, n);
  exception when unique_violation then raise exception 'Someone in that league already uses that name.'; end;
  return l;
end $$;

create or replace function public.create_league(name text, nick text) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := public.who(); l public.leagues; n text := public.clean_name(create_league.name, 40);
begin
  if n is null then raise exception 'Give the league a name.'; end if;
  insert into public.leagues (name, owner) values (n, me) returning * into l;
  return public.join_league(l.code, create_league.nick);
end $$;

create or replace function public.leave_league(league uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.league_members m where m.league_id = leave_league.league and m.user_id = public.who()
$$;
create or replace function public.remove_member(member uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.who();
begin
  delete from public.league_members m using public.leagues l where m.id = member and l.id = m.league_id and l.owner = me and m.user_id <> me;
  if not found then raise exception 'Only the league''s owner can remove people.'; end if;
end $$;

-- Your own picks, including ones for matches that haven't started.
create or replace function public.my_picks() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('m', p.match, 'h', p.home, 'a', p.away, 's', p.scorer, 'b', p.banker, 't', p.saved_at)), '[]'::jsonb) from public.predictions p where p.user_id = auth.uid()
$$;
create or replace function public.save_pick(match bigint, gw int, kickoff timestamptz, home int, away int, scorer int default null, banker boolean default false) returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare me uuid := public.who();
begin
  if save_pick.kickoff is null or save_pick.kickoff <= now() then raise exception 'That match has already started.'; end if;
  if save_pick.kickoff > now() + interval '400 days' then raise exception 'That match is too far away.'; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  if (select count(*) from public.predictions p where p.user_id = me and p.match <> save_pick.match) >= 800 then raise exception 'You have too many saved picks.'; end if;
  if save_pick.banker then
    if exists (select 1 from public.predictions p where p.user_id = me and p.gw = save_pick.gw and p.banker and p.match <> save_pick.match and p.kickoff <= now()) then raise exception 'Your banker for this gameweek has already kicked off.'; end if;
    update public.predictions p set banker = false where p.user_id = me and p.gw = save_pick.gw and p.banker and p.match <> save_pick.match;
  end if;
  insert into public.predictions as p (user_id, match, gw, kickoff, home, away, scorer, banker, saved_at)
    values (me, save_pick.match, save_pick.gw, save_pick.kickoff, save_pick.home, save_pick.away, save_pick.scorer, save_pick.banker, now())
    on conflict (user_id, match) do update set gw = excluded.gw, kickoff = excluded.kickoff, home = excluded.home, away = excluded.away, scorer = excluded.scorer, banker = excluded.banker, saved_at = now();
end $$;

-- One league with everyone's picks, but only for matches that have kicked off since it was made.
create or replace function public.league_board(league uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.who(); l public.leagues;
begin
  select x.* into l from public.leagues x join public.league_members m on m.league_id = x.id and m.user_id = me where x.id = league_board.league;
  if l.id is null then raise exception 'You aren''t in that league.'; end if;
  return jsonb_build_object('id', l.id, 'name', l.name, 'code', l.code, 'made', l.created_at, 'owner', l.owner = me, 'members', (
    select jsonb_agg(jsonb_build_object('id', m.id, 'nick', m.nick, 'me', m.user_id = me, 'owner', m.user_id = l.owner,
      'next', (select coalesce(jsonb_agg(p.match), '[]'::jsonb) from public.predictions p where p.user_id = m.user_id and p.kickoff > now()),
      'picks', (select coalesce(jsonb_agg(jsonb_build_object('m', p.match, 'h', p.home, 'a', p.away, 's', p.scorer, 'b', p.banker, 't', p.saved_at)), '[]'::jsonb) from public.predictions p where p.user_id = m.user_id and p.kickoff <= now() and p.kickoff >= l.created_at)
    ) order by m.joined_at) from public.league_members m where m.league_id = l.id));
end $$;

-- ---------- Delete my account: removes the login, saved plan, picks and league places ----------
create or replace function public.delete_me() returns void language sql security definer set search_path = '' as $$ delete from auth.users where id = public.who() $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_leagues(), public.join_league(text, text), public.create_league(text, text), public.leave_league(uuid), public.remove_member(uuid), public.my_picks(),
  public.save_pick(bigint, int, timestamptz, int, int, int, boolean), public.league_board(uuid), public.delete_me() to authenticated;
revoke execute on function public.clean_name(text, int), public.who(), public.tidy_league() from authenticated;
