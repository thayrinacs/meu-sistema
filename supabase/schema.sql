-- Meu Sistema: tabelas, segurança e arquivos
-- Rodar uma vez no SQL Editor do Supabase.

create extension if not exists pgcrypto;

-- TAREFAS DO DIA
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  area text default '',
  points int not null default 10,
  due date not null default current_date,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- POSTS (trabalhos)
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  brand text not null,
  title text not null,
  kind text default 'Post único',
  date date not null default current_date,
  stage int not null default 0 check (stage between 0 and 3),
  prompt text default '',
  caption text default '',
  art_url text default '',
  notes text default '',
  posted_at timestamptz,
  created_at timestamptz not null default now()
);

-- REFERÊNCIAS (pins do Pinterest)
create table if not exists refs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  brand text not null,
  pin_url text default '',
  image_path text default '',
  note text default '',
  created_at timestamptz not null default now()
);

create table if not exists post_refs (
  post_id uuid references posts on delete cascade,
  ref_id uuid references refs on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  primary key (post_id, ref_id)
);

-- FACULDADE
create table if not exists subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  semester text not null,
  name text not null,
  short text default '',
  position int default 0,
  created_at timestamptz not null default now()
);

create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  subject_id uuid not null references subjects on delete cascade,
  bimester text default '',
  kind text not null default 'aula' check (kind in ('aula','prova','trabalho','resumo','outro')),
  title text not null,
  file_path text default '',
  file_size bigint default 0,
  link text default '',
  done boolean not null default false,
  done_at timestamptz,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

-- CHAVE DO ATALHO DO IPHONE (mandar pin sem login)
create table if not exists share_keys (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  key text not null default encode(gen_random_bytes(24), 'hex')
);

-- SEGURANÇA: cada um só vê o que é seu
do $$
declare t text;
begin
  foreach t in array array['tasks','posts','refs','post_refs','subjects','items','share_keys'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists dono on %I', t);
    execute format('create policy dono on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

grant select, insert, update, delete on tasks, posts, refs, post_refs, subjects, items, share_keys to authenticated;
revoke all on tasks, posts, refs, post_refs, subjects, items, share_keys from anon;

-- PÁGINA PÚBLICA DE PROVAS (só o que foi marcado como público)
create or replace function public_provas()
returns table (id uuid, subject text, semester text, bimester text, title text, file_path text, link text)
language sql stable security definer set search_path = public as $$
  select i.id, s.name, s.semester, i.bimester, i.title, i.file_path, i.link
  from items i join subjects s on s.id = i.subject_id
  where i.is_public
  order by s.name, i.created_at;
$$;
grant execute on function public_provas() to anon, authenticated;

-- ARQUIVOS
insert into storage.buckets (id, name, public) values ('faculdade', 'faculdade', false)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('refs', 'refs', true)
  on conflict (id) do nothing;

drop policy if exists "faculdade dono" on storage.objects;
create policy "faculdade dono" on storage.objects for all to authenticated
  using (bucket_id in ('faculdade','refs') and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id in ('faculdade','refs') and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function is_public_file(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from items where file_path = p and is_public);
$$;
grant execute on function is_public_file(text) to anon, authenticated;

drop policy if exists "provas publicas" on storage.objects;
create policy "provas publicas" on storage.objects for select to anon, authenticated
  using (bucket_id = 'faculdade' and public.is_public_file(name));

-- FINANÇAS (um documento por pessoa)
create table if not exists finance (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table finance enable row level security;
drop policy if exists dono on finance;
create policy dono on finance for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on finance to authenticated;
revoke all on finance from anon;

-- COMPRAS (pastas por loja, produtos, carrinho)
create table if not exists shop_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  parent_id uuid references shop_folders on delete cascade,
  name text not null,
  color text,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists shop_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  folder_id uuid references shop_folders on delete set null,
  title text not null default '',
  url text not null default '',
  image_path text not null default '',
  price numeric(10,2),
  target numeric(10,2),
  prices jsonb not null default '[]'::jsonb,
  status text not null default 'quero' check (status in ('quero','carrinho','comprado','desisti')),
  need boolean not null default false,
  uses int,
  note text not null default '',
  plan_month text,
  paid numeric(10,2),
  paid_method text,
  paid_n int,
  paid_at date,
  created_at timestamptz not null default now()
);
create index if not exists shop_items_folder on shop_items(folder_id);
create index if not exists shop_folders_parent on shop_folders(parent_id);
alter table shop_folders enable row level security;
alter table shop_items enable row level security;
drop policy if exists dono on shop_folders;
drop policy if exists dono on shop_items;
create policy dono on shop_folders for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono on shop_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on shop_folders, shop_items to authenticated;
revoke all on shop_folders, shop_items from anon;
