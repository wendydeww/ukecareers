-- UKECareers tracker – run once in Supabase → SQL Editor.
-- No login: anyone with the site's public key can read and edit. Deletes stay blocked (the app soft-deletes with tombstones).
create table if not exists public.records(
  coll text not null, id text not null, data jsonb not null,
  version int not null default 1, updated_at timestamptz not null default now(), updated_by text,
  primary key(coll,id));
alter table public.records enable row level security;

drop policy if exists rec_read on public.records; drop policy if exists rec_ins on public.records; drop policy if exists rec_upd on public.records;
create policy rec_read on public.records for select to anon, authenticated using (true);
create policy rec_ins  on public.records for insert to anon, authenticated with check (true);
create policy rec_upd  on public.records for update to anon, authenticated using (true) with check (true);
-- no DELETE policy: records can never be wiped from the browser.

-- Optimistic locking: a save only succeeds if the caller saw the latest version.
create or replace function public.save_record(p_coll text,p_id text,p_data jsonb,p_expected int) returns jsonb
language plpgsql security invoker set search_path=public as $$
declare cur public.records%rowtype;
begin
  select * into cur from public.records where coll=p_coll and id=p_id for update;
  if not found then
    insert into public.records(coll,id,data,version) values(p_coll,p_id,p_data,1);
    return jsonb_build_object('ok',true,'version',1);
  elsif p_expected is distinct from cur.version then
    return jsonb_build_object('conflict',true,'version',cur.version,'data',cur.data);
  else
    update public.records set data=p_data,version=cur.version+1,updated_at=now() where coll=p_coll and id=p_id;
    return jsonb_build_object('ok',true,'version',cur.version+1);
  end if;
end $$;

alter publication supabase_realtime add table public.records;
