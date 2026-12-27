-- Run once in a new Supabase project's SQL editor. Never expose service_role in the browser.
create table public.events (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid(),
 title text not null check(char_length(trim(title)) between 1 and 100),
 sport text not null default 'Football', location text not null check(char_length(trim(location)) between 1 and 200),
 event_date timestamptz not null, total_pence integer not null check(total_pence between 1 and 10000000),
 capacity integer not null check(capacity between 1 and 100), description text not null default '' check(char_length(description)<=1000),
 created_at timestamptz not null default now(),check(total_pence>=capacity)
);
create table public.guests (
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),
 name text not null check(char_length(trim(name)) between 1 and 80),email text not null,
 slot integer not null,amount_pence integer not null check(amount_pence>0),
 status text not null default 'reserved' check(status in ('reserved','checkout','paid','expired')),
 token uuid not null unique default gen_random_uuid(),expires_at timestamptz not null default now()+interval '35 minutes',
 checkout_session_id text unique,created_at timestamptz not null default now(),paid_at timestamptz
);
create unique index one_active_place on public.guests(event_id,slot) where status<>'expired';
create unique index one_active_email on public.guests(event_id,email) where status<>'expired';
alter table public.events enable row level security;
alter table public.guests enable row level security;
revoke all on public.events,public.guests from anon,authenticated;
grant select on public.events,public.guests to anon,authenticated;
grant insert(title,sport,location,event_date,total_pence,capacity,description) on public.events to authenticated;
create policy own_events on public.events for select to authenticated using(owner_id=auth.uid());
create policy create_events on public.events for insert to authenticated with check(owner_id=auth.uid() and event_date>now());
create policy own_guests on public.guests for select to authenticated using(exists(select 1 from public.events e where e.id=event_id and e.owner_id=auth.uid()));

create function public.public_event(p_event uuid) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('id',e.id,'title',e.title,'sport',e.sport,'location',e.location,'event_date',e.event_date,'total_pence',e.total_pence,'capacity',e.capacity,'description',e.description,
 'reserved_count',(select count(*) from public.guests g where g.event_id=e.id and (g.status in ('paid','checkout') or (g.status='reserved' and g.expires_at>now()))),
 'paid_count',(select count(*) from public.guests g where g.event_id=e.id and g.status='paid')) from public.events e where e.id=p_event;
$$;
create function public.reserve_guest(p_event uuid,p_name text,p_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events;g public.guests;v_slot integer;v_email text:=lower(trim(p_email));
begin
 if char_length(trim(p_name)) not between 1 and 80 or char_length(v_email)>254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid name and email.';end if;
 select * into e from public.events where id=p_event for update;
 if not found then raise exception 'Event not found.';end if;
 if e.event_date<=now() then raise exception 'This event has already started.';end if;
 if e.event_date<=now()+interval '35 minutes' then raise exception 'Reservations close 35 minutes before the event starts.';end if;
 update public.guests set status='expired' where event_id=e.id and status='reserved' and checkout_session_id is null and expires_at<=now();
 select * into g from public.guests where event_id=e.id and email=v_email and status<>'expired';
 -- Token recovery by email is deliberately disabled for service-backed reservations.
 if found then raise exception 'This email already has a place. Reopen your reservation in the browser you used, or contact the organiser.';end if;
 select n into v_slot from generate_series(0,e.capacity-1) n where not exists(select 1 from public.guests x where x.event_id=e.id and x.slot=n and x.status<>'expired') order by n limit 1;
 if v_slot is null then raise exception 'This event is full.';end if;
 insert into public.guests(event_id,name,email,slot,amount_pence) values(e.id,trim(p_name),v_email,v_slot,e.total_pence/e.capacity+case when v_slot<e.total_pence%e.capacity then 1 else 0 end) returning * into g;
 return to_jsonb(g);
end;$$;
create function public.guest_status(p_token uuid) returns jsonb language sql security definer set search_path='' as $$
 select to_jsonb(g)-'checkout_session_id' from public.guests g where g.token=p_token;
$$;
create function public.prepare_checkout(p_token uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.guests;e public.events;
begin
 select * into g from public.guests where token=p_token;
 if not found then raise exception 'Reservation not found.';end if;
 select * into e from public.events where id=g.event_id;
 if g.status='paid' then raise exception 'This place is already paid.';end if;
 if g.status='expired' or (g.checkout_session_id is null and g.expires_at<=now()) then raise exception 'Reservation expired. Please reserve again.';end if;
 if e.event_date<=now()+interval '31 minutes' then raise exception 'Test checkouts close 31 minutes before the event starts. Contact the organiser.';end if;
 return to_jsonb(g)||jsonb_build_object('event_title',e.title,'checkout_expires_at',least(e.event_date,g.expires_at+interval '30 minutes'));
end;$$;
create function public.attach_checkout(p_token uuid,p_session text) returns void language plpgsql security definer set search_path='' as $$
declare g public.guests;
begin
 select * into g from public.guests where token=p_token for update;
 if not found or g.status not in ('reserved','checkout') or g.expires_at<=now() or (g.checkout_session_id is not null and g.checkout_session_id<>p_session) then raise exception 'Reservation unavailable.';end if;
 update public.guests set checkout_session_id=p_session,status='checkout',expires_at=case when checkout_session_id is null then expires_at+interval '30 minutes' else expires_at end where id=g.id;
end;$$;
create function public.confirm_payment(p_guest uuid,p_session text,p_amount integer,p_currency text) returns void language plpgsql security definer set search_path='' as $$
declare g public.guests;
begin
 select * into g from public.guests where id=p_guest for update;
 if not found or g.checkout_session_id is distinct from p_session or g.amount_pence is distinct from p_amount or p_currency is distinct from 'gbp' or g.status='expired' then raise exception 'Payment mismatch.';end if;
 if g.status='paid' then return;end if;
 update public.guests set status='paid',paid_at=now() where id=g.id;
end;$$;
create function public.expire_checkout(p_session text) returns void language sql security definer set search_path='' as $$
 update public.guests set status='expired' where checkout_session_id=p_session and status='checkout';
$$;
revoke all on function public.public_event(uuid),public.reserve_guest(uuid,text,text),public.guest_status(uuid),public.prepare_checkout(uuid),public.attach_checkout(uuid,text),public.confirm_payment(uuid,text,integer,text),public.expire_checkout(text) from public,anon,authenticated;
grant execute on function public.public_event(uuid),public.reserve_guest(uuid,text,text),public.guest_status(uuid) to anon,authenticated;
grant execute on function public.prepare_checkout(uuid),public.attach_checkout(uuid,text),public.confirm_payment(uuid,text,integer,text),public.expire_checkout(text) to service_role;
