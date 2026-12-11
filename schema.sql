-- ============================================================================
-- Estore v3 — schema Supabase (PostgreSQL). IDEMPOTEN: aman dijalankan berulang.
-- Jalankan seluruhnya di Supabase > SQL Editor.
-- ADMIN PERTAMA: hilangkan komentar 2 baris di bagian "ADMIN" paling bawah.
-- ============================================================================

-- ========== TABEL ==========
create table if not exists public.profiles(
  id uuid primary key references auth.users on delete cascade,
  email text unique,
  role text not null default 'buyer' check(role in('admin','buyer')),
  created_at timestamptz default now());

-- Daftar email yang otomatis menjadi admin saat akun dibuat / diperbarui.
create table if not exists public.admin_emails(email text primary key);

create table if not exists public.products(
  id uuid primary key default gen_random_uuid(),
  name text not null, category text not null, badge text,
  price int not null check(price>=0), strike_price int,
  stock int not null default -1,
  version text, changelog text, description text, image_url text,
  delivery_type text not null default 'file' check(delivery_type in('file','link')),
  file_path text, external_url text,
  has_license bool default false, max_devices int default 1,
  created_at timestamptz default now(), updated_at timestamptz default now());
alter table public.products add column if not exists compat text;
alter table public.products add column if not exists gallery jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists auto_update bool not null default true;

create table if not exists public.orders(
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  user_id uuid references public.profiles(id),
  email text not null, items jsonb not null,
  base_amount int not null, unique_code int default 0, discount_amount int default 0,
  coupon_code text, total_amount int not null,
  status text not null default 'PENDING' check(status in('PENDING','PAID','EXPIRED')),
  payment_mode text check(payment_mode in('tripay','qris_auto','manual')),
  payment_method text, payment_url text, proof_note text,
  expires_at timestamptz, created_at timestamptz default now(), paid_at timestamptz);
create index if not exists orders_status_total_idx on public.orders(status,total_amount);
create index if not exists orders_user_idx on public.orders(user_id);

create table if not exists public.licenses(
  id uuid primary key default gen_random_uuid(),
  license_key text unique not null,
  order_id uuid references public.orders on delete cascade,
  product_id uuid references public.products on delete set null,
  user_id uuid references public.profiles,
  email text, max_devices int default 1,
  bound_devices jsonb default '[]',
  is_revoked bool default false,
  created_at timestamptz default now());

create table if not exists public.coupons(
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  discount_type text check(discount_type in('percent','fixed')),
  discount_value int not null, min_purchase int default 0,
  max_uses int, used_count int default 0,
  expires_at timestamptz, is_active bool default true,
  created_at timestamptz default now());

create table if not exists public.reviews(
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products on delete cascade,
  order_id uuid references public.orders,
  user_id uuid references public.profiles,
  email text,
  rating int check(rating between 1 and 5),
  comment text, created_at timestamptz default now(),
  unique(product_id,order_id));

create table if not exists public.tickets(
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles, email text,
  subject text not null, status text default 'OPEN',
  created_at timestamptz default now());

create table if not exists public.ticket_messages(
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.tickets on delete cascade,
  sender_role text check(sender_role in('admin','buyer')),
  body text not null, created_at timestamptz default now());

create table if not exists public.store_settings(
  id int primary key default 1 check(id=1),
  store_name text default 'Estore', store_logo_url text, discord_invite_url text,
  terms_text text default 'Produk digital bersifat final: tidak ada refund setelah file/lisensi dikirim.',
  payment_mode text default 'manual' check(payment_mode in('tripay','qris_auto','manual')),
  require_admin_approval bool default false,
  webhook_secret_key text default replace(gen_random_uuid()::text,'-',''),
  manual_qris_url text, manual_bank_info text,
  discord_webhook_sales text, discord_webhook_releases text,
  updated_at timestamptz default now());
alter table public.store_settings add column if not exists tagline text default 'Produk digital premium, terkirim instan.';
alter table public.store_settings add column if not exists banner_text text;
alter table public.store_settings add column if not exists whatsapp_url text;
alter table public.store_settings add column if not exists maintenance_mode bool not null default false;
alter table public.store_settings add column if not exists payments_enabled bool not null default true;
insert into public.store_settings(id) values(1) on conflict (id) do nothing;

create table if not exists public.otp_codes(
  id bigserial primary key,
  email text not null, purpose text not null,
  code_hash text not null, expires_at timestamptz not null, tries int default 0);
-- Buang duplikat lama, lalu pasang UNIQUE(email,purpose) yang dibutuhkan upsert OTP.
delete from public.otp_codes a using public.otp_codes b where a.id<b.id and a.email=b.email and a.purpose=b.purpose;
drop index if exists public.otp_codes_email_purpose_idx;
do $$ begin
  if not exists(select 1 from pg_constraint where conname='otp_codes_email_purpose_key' and conrelid='public.otp_codes'::regclass) then
    alter table public.otp_codes add constraint otp_codes_email_purpose_key unique(email,purpose);
  end if;
end $$;

create table if not exists public.verified_devices(
  user_id uuid references public.profiles on delete cascade,
  device_id text, created_at timestamptz default now(),
  primary key(user_id,device_id));

-- ========== FUNGSI & TRIGGER ==========
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,email,role)
  values(new.id, lower(new.email),
    case when exists(select 1 from public.admin_emails a where lower(a.email)=lower(new.email)) then 'admin' else 'buyer' end)
  on conflict (id) do update set email=excluded.email;
  return new;
end $$;
drop trigger if exists on_auth_user on auth.users;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Akun lama yang belum punya profil + promosikan email di admin_emails
insert into public.profiles(id,email) select id,lower(email) from auth.users on conflict do nothing;
update public.profiles set role='admin' where lower(email) in(select lower(email) from public.admin_emails);

create or replace function public.is_admin() returns bool language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin')
$$;

create or replace function public.decrement_stock(p uuid,q int) returns bool language plpgsql security definer set search_path=public as $$
begin
  update public.products set stock=case when stock=-1 then -1 else stock-q end where id=p and(stock=-1 or stock>=q);
  return found;
end $$;
revoke execute on function public.decrement_stock(uuid,int) from public, anon, authenticated;

create or replace function public.mask_review_email() returns trigger language plpgsql security definer set search_path=public as $$
declare e text;
begin
  select email into e from public.profiles where id=new.user_id;
  new.email := regexp_replace(coalesce(e,''),'^(.).*(@.+)$','\1***\2');
  return new;
end $$;
drop trigger if exists reviews_mask on public.reviews;
create trigger reviews_mask before insert on public.reviews for each row execute function public.mask_review_email();

-- ========== VIEW PUBLIK (tanpa kolom sensitif) ==========
drop view if exists public.products_public;
create view public.products_public as
  select id,name,category,badge,price,strike_price,stock,version,compat,changelog,description,image_url,gallery,delivery_type,has_license,auto_update,created_at from public.products;
drop view if exists public.store_public;
create view public.store_public as
  select store_name,store_logo_url,tagline,banner_text,whatsapp_url,discord_invite_url,terms_text,payment_mode,manual_qris_url,manual_bank_info,maintenance_mode,payments_enabled from public.store_settings;

-- ========== GRANT (RLS tetap membatasi baris) ==========
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
grant select on public.products_public, public.store_public to anon, authenticated;
grant select on public.profiles, public.orders, public.licenses, public.reviews to authenticated;
grant select on public.reviews to anon;
grant select, insert, update on public.tickets, public.ticket_messages to authenticated;
grant select, insert, update, delete on public.products, public.coupons, public.store_settings to authenticated;
-- otp_codes, verified_devices, admin_emails: tanpa grant ke anon/authenticated = hanya service role.

-- ========== RLS ==========
alter table public.profiles enable row level security;
alter table public.admin_emails enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.licenses enable row level security;
alter table public.coupons enable row level security;
alter table public.reviews enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.store_settings enable row level security;
alter table public.otp_codes enable row level security;
alter table public.verified_devices enable row level security;

drop policy if exists p_self on public.profiles;
create policy p_self on public.profiles for select using(id=auth.uid() or public.is_admin());
drop policy if exists p_admin on public.products;
create policy p_admin on public.products for all using(public.is_admin()) with check(public.is_admin());
drop policy if exists o_own on public.orders;
create policy o_own on public.orders for select using(user_id=auth.uid() or public.is_admin());
drop policy if exists o_admin on public.orders;
create policy o_admin on public.orders for update using(public.is_admin());
drop policy if exists l_own on public.licenses;
create policy l_own on public.licenses for select using(user_id=auth.uid() or public.is_admin());
drop policy if exists c_admin on public.coupons;
create policy c_admin on public.coupons for all using(public.is_admin()) with check(public.is_admin());
drop policy if exists r_read on public.reviews;
create policy r_read on public.reviews for select using(true);
drop policy if exists t_own on public.tickets;
create policy t_own on public.tickets for all using(user_id=auth.uid() or public.is_admin()) with check(user_id=auth.uid() or public.is_admin());
drop policy if exists tm_own on public.ticket_messages;
create policy tm_own on public.ticket_messages for all
  using(exists(select 1 from public.tickets t where t.id=ticket_messages.ticket_id and(t.user_id=auth.uid() or public.is_admin())))
  with check(exists(select 1 from public.tickets t where t.id=ticket_messages.ticket_id and(t.user_id=auth.uid() or public.is_admin()))
    and sender_role=case when public.is_admin() then 'admin' else 'buyer' end);
drop policy if exists s_admin on public.store_settings;
create policy s_admin on public.store_settings for all using(public.is_admin()) with check(public.is_admin());

-- ========== STORAGE ==========
-- 1) product-images : PUBLIK (thumbnail & galeri)   2) digital-products : PRIVAT (.jar .zip .mcpack .rar .7z .pdf ...)
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict (id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
insert into storage.buckets(id,name,public) values('digital-products','digital-products',false)
on conflict (id) do update set public=false;

do $$ begin
  grant usage on schema storage to anon, authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
  grant select on storage.objects to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant all on storage.objects, storage.buckets to service_role;
exception when others then raise notice 'Grant storage dilewati: %', sqlerrm;
end $$;

drop policy if exists img_public_read on storage.objects;
create policy img_public_read on storage.objects for select using(bucket_id='product-images');
drop policy if exists img_admin_write on storage.objects;
create policy img_admin_write on storage.objects for all
  using(bucket_id='product-images' and public.is_admin()) with check(bucket_id='product-images' and public.is_admin());
drop policy if exists st_admin on storage.objects;
create policy st_admin on storage.objects for all
  using(bucket_id='digital-products' and public.is_admin()) with check(bucket_id='digital-products' and public.is_admin());

-- ========== ADMIN (isi email Anda, lalu hilangkan komentar) ==========
-- insert into public.admin_emails(email) values('anda@gmail.com') on conflict do nothing;
-- update public.profiles set role='admin' where lower(email)='anda@gmail.com';
