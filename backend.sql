create table if not exists public.profiles(user_id uuid primary key references auth.users(id) on delete cascade, role text not null check (role in ('owner','kitchen')));
alter table public.profiles enable row level security;
alter table public.orders add column if not exists ip text;
alter table public.orders enable row level security;
alter table public.config enable row level security;
do $$ declare p record; begin
 for p in select policyname,tablename,schemaname from pg_policies where (schemaname='public' and tablename in ('orders','config','profiles')) or (schemaname='storage' and tablename='objects') loop
  execute format('drop policy %I on %I.%I',p.policyname,p.schemaname,p.tablename);
 end loop; end $$;
create or replace function public.my_role() returns text language sql security definer stable set search_path=public as $$ select role from public.profiles where user_id=auth.uid() $$;
revoke all on function public.my_role() from public; grant execute on function public.my_role() to authenticated;
create policy prof_self on public.profiles for select to authenticated using (user_id=auth.uid());
create policy orders_staff_read on public.orders for select to authenticated using (public.my_role() in ('owner','kitchen'));
create policy orders_staff_upd on public.orders for update to authenticated using (public.my_role() in ('owner','kitchen')) with check (public.my_role() in ('owner','kitchen'));
create policy orders_owner_del on public.orders for delete to authenticated using (public.my_role()='owner');
create policy config_public_read on public.config for select to anon, authenticated using (true);
create policy config_owner_ins on public.config for insert to authenticated with check (public.my_role()='owner');
create policy config_owner_upd on public.config for update to authenticated using (public.my_role()='owner') with check (public.my_role()='owner');
create or replace function public.orders_guard() returns trigger language plpgsql as $$ begin
 if auth.role()='authenticated' then
  if new.status not in ('new','preparing','ready','done') then raise exception 'bad status'; end if;
  if (new.id,new.table_no,new.items,new.total,new.notes,new.created_at) is distinct from (old.id,old.table_no,old.items,old.total,old.notes,old.created_at) then raise exception 'only status can change'; end if;
 end if; return new; end $$;
drop trigger if exists orders_guard on public.orders;
create trigger orders_guard before update on public.orders for each row execute function public.orders_guard();
create or replace function public.place_order(p_table text, p_items jsonb, p_notes text) returns uuid language plpgsql security definer set search_path=public as $$
declare menu jsonb; it jsonb; m jsonb; q int; tot numeric:=0; out jsonb:='[]'; ipx text; oid uuid; n int;
begin
 p_table:=coalesce(trim(p_table),''); p_notes:=left(coalesce(p_notes,''),300);
 if p_table<>'' and p_table !~ '^[0-9]{1,3}$' then raise exception 'bad table'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'bad items'; end if;
 begin ipx:=split_part((current_setting('request.headers',true)::jsonb)->>'x-forwarded-for',',',1); exception when others then ipx:=null; end;
 select count(*) into n from orders where created_at>(extract(epoch from now())*1000)::bigint-60000 and ((p_table<>'' and table_no=p_table) or (ipx is not null and ip=ipx));
 if n>=12 then raise exception 'rate limit'; end if;
 select count(*) into n from orders where created_at>(extract(epoch from now())*1000)::bigint-60000;
 if n>=120 then raise exception 'rate limit'; end if;
 select data into menu from config where key='menu';
 if menu is null then raise exception 'no menu'; end if;
 for it in select * from jsonb_array_elements(p_items) loop
  q:=coalesce((it->>'qty')::int,0); if q<1 or q>20 then raise exception 'bad qty'; end if;
  select x into m from jsonb_array_elements(menu->'items') x where x->>'id'=it->>'id' and coalesce((x->>'available')::boolean,true) limit 1;
  if m is null then raise exception 'unknown item'; end if;
  tot:=tot+q*(m->>'price')::numeric;
  out:=out||jsonb_build_array(jsonb_build_object('id',m->>'id','name_ar',m->>'name_ar','name_en',m->>'name_en','price',(m->>'price')::numeric,'qty',q));
 end loop;
 insert into orders(table_no,items,total,notes,status,ip) values(p_table,out,tot,p_notes,'new',ipx) returning id into oid;
 return oid;
end $$;
create or replace function public.order_status(p_id uuid) returns text language sql security definer stable set search_path=public as $$ select status from orders where id=p_id $$;
revoke all on function public.place_order(text,jsonb,text), public.order_status(uuid) from public;
grant execute on function public.place_order(text,jsonb,text), public.order_status(uuid) to anon, authenticated;
-- storage
create policy img_public_read on storage.objects for select to anon, authenticated using (bucket_id='menu-images');
create policy img_owner_ins on storage.objects for insert to authenticated with check (bucket_id='menu-images' and public.my_role()='owner');
create policy img_owner_upd on storage.objects for update to authenticated using (bucket_id='menu-images' and public.my_role()='owner');
create policy img_owner_del on storage.objects for delete to authenticated using (bucket_id='menu-images' and public.my_role()='owner');
revoke all on public.orders, public.config, public.profiles from anon;
grant select on public.config to anon;
