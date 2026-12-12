-- TRABALHOS v2: artes e horário nos posts, aba "Em alta" e a ponte com a Claude Code.
-- Rodar uma vez no SQL Editor do Supabase.

alter table posts add column if not exists media jsonb not null default '[]';
alter table posts add column if not exists post_time text default '';

create table if not exists trends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  brand text default '',
  niche text default '',
  url text default '',
  account text default '',
  views bigint,
  followers bigint,
  format text default '',
  hook text default '',
  why text default '',
  idea text default '',
  thumb_url text default '',
  source text default 'manual',
  status text not null default 'nova',
  created_at timestamptz not null default now()
);
create index if not exists trends_user on trends (user_id, created_at desc);
alter table trends enable row level security;
drop policy if exists dono on trends;
create policy dono on trends for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on trends to authenticated;
revoke all on trends from anon;

-- marca sempre com o nome certo (o Atalho do iPhone mandava "Sol de Celine " com espaço no fim)
create or replace function limpa_marca() returns trigger language plpgsql as $$
declare m text;
begin
  new.brand := btrim(regexp_replace(coalesce(new.brand, ''), '\s+', ' ', 'g'));
  select b into m from unnest(array['IPHONE CAPIXABA', 'Sol de Celine', 'SHEIN mamãe']) b where lower(b) = lower(new.brand) limit 1;
  if m is not null then new.brand := m; end if;
  return new;
end $$;
drop trigger if exists limpa_marca on refs;
create trigger limpa_marca before insert or update of brand on refs for each row execute function limpa_marca();
drop trigger if exists limpa_marca on posts;
create trigger limpa_marca before insert or update of brand on posts for each row execute function limpa_marca();
drop trigger if exists limpa_marca on trends;
create trigger limpa_marca before insert or update of brand on trends for each row execute function limpa_marca();
update refs set brand = brand where brand <> btrim(brand);
update posts set brand = brand where brand <> btrim(brand);

-- PONTE COM A CLAUDE CODE: entra com a mesma chave do Atalho do iPhone (share_keys)
create or replace function claude_dono(k text) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from share_keys where key = k and length(k) >= 32;
$$;
revoke execute on function claude_dono(text) from public, anon, authenticated;

create or replace function claude_ler(k text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  u uuid := claude_dono(k);
  base text := 'https://bpjbqhbijtxebmbntqey.supabase.co/storage/v1/object/public/refs/';
begin
  if u is null then raise exception 'chave errada'; end if;
  return jsonb_build_object(
    'hoje', (now() at time zone 'America/Sao_Paulo')::date,
    'marcas', jsonb_build_array('IPHONE CAPIXABA', 'Sol de Celine', 'SHEIN mamãe'),
    'formatos', jsonb_build_array('Post único', 'Carrossel', 'Story', 'Reels'),
    'referencias', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'marca', r.brand, 'o_que_gostei', r.note, 'pin', r.pin_url, 'salva_em', r.created_at,
        'imagem', case when r.image_path <> '' then base || r.image_path end,
        'usada_em', (select coalesce(jsonb_agg(p.title), '[]') from post_refs pr join posts p on p.id = pr.post_id where pr.ref_id = r.id)
      ) order by r.created_at desc) from refs r where r.user_id = u), '[]'),
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'marca', p.brand, 'titulo', p.title, 'formato', p.kind, 'dia', p.date, 'horario', p.post_time,
        'etapa', (array['Ideia', 'Prompt', 'Arte', 'Postado'])[p.stage + 1],
        'legenda', p.caption, 'prompt', p.prompt, 'observacoes', p.notes,
        'artes', (select coalesce(jsonb_agg(base || x), '[]') from jsonb_array_elements_text(p.media) x),
        'referencias', (select coalesce(jsonb_agg(pr.ref_id), '[]') from post_refs pr where pr.post_id = p.id)
      ) order by p.date, p.post_time) from posts p where p.user_id = u and p.date >= current_date - 60), '[]'),
    'em_alta', coalesce((
      select jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at desc)
      from (select * from trends where user_id = u and status <> 'descartada' order by created_at desc limit 60) t), '[]')
  );
end $$;

create or replace function claude_salvar_posts(k text, itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := claude_dono(k); it jsonb; pid uuid; ids jsonb := '[]'; rid text;
begin
  if u is null then raise exception 'chave errada'; end if;
  for it in select * from jsonb_array_elements(itens) loop
    pid := null;
    if it ? 'id' then
      update posts set
        brand = coalesce(it->>'marca', brand), title = coalesce(it->>'titulo', title), kind = coalesce(it->>'formato', kind),
        date = coalesce((it->>'dia')::date, date), post_time = coalesce(it->>'horario', post_time),
        caption = coalesce(it->>'legenda', caption), prompt = coalesce(it->>'prompt', prompt), notes = coalesce(it->>'observacoes', notes)
      where id = (it->>'id')::uuid and user_id = u returning id into pid;
      if pid is null then raise exception 'post % não encontrado', it->>'id'; end if;
    else
      insert into posts (user_id, brand, title, kind, date, post_time, caption, prompt, notes)
      values (u, coalesce(it->>'marca', 'IPHONE CAPIXABA'), coalesce(it->>'titulo', 'Post'), coalesce(it->>'formato', 'Post único'),
        coalesce((it->>'dia')::date, current_date), coalesce(it->>'horario', ''), coalesce(it->>'legenda', ''),
        coalesce(it->>'prompt', ''), coalesce(it->>'observacoes', ''))
      returning id into pid;
    end if;
    if jsonb_typeof(it->'referencias') = 'array' then
      for rid in select jsonb_array_elements_text(it->'referencias') loop
        insert into post_refs (post_id, ref_id, user_id)
        select pid, r.id, u from refs r where r.id::text = rid and r.user_id = u
        on conflict do nothing;
      end loop;
    end if;
    ids := ids || to_jsonb(pid);
  end loop;
  return jsonb_build_object('ok', true, 'ids', ids);
end $$;

create or replace function claude_salvar_ideias(k text, itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := claude_dono(k); n int;
begin
  if u is null then raise exception 'chave errada'; end if;
  insert into trends (user_id, brand, niche, url, account, views, followers, format, hook, why, idea, thumb_url, source)
  select u, coalesce(x->>'marca', ''), coalesce(x->>'nicho', ''), coalesce(x->>'link', ''), coalesce(x->>'conta', ''),
    nullif(x->>'views', '')::bigint, nullif(x->>'seguidores', '')::bigint, coalesce(x->>'formato', ''),
    coalesce(x->>'gancho', ''), coalesce(x->>'por_que', ''), coalesce(x->>'ideia', ''), coalesce(x->>'thumb', ''), 'claude'
  from jsonb_array_elements(itens) x;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'salvas', n);
end $$;

revoke execute on function claude_ler(text), claude_salvar_posts(text, jsonb), claude_salvar_ideias(text, jsonb) from public;
grant execute on function claude_ler(text), claude_salvar_posts(text, jsonb), claude_salvar_ideias(text, jsonb) to anon, authenticated;
