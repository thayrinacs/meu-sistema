-- TRABALHOS v3: resultado dos posts, blocos prontos de legenda e revisão da semana.
-- Rodar uma vez no SQL Editor do Supabase (depois do trabalhos-v2.sql).

alter table posts add column if not exists stats jsonb not null default '{}';

create table if not exists snippets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  brand text not null default '',
  label text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  week_start date not null,
  brand text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists reviews_user on reviews (user_id, week_start desc);

do $$
declare t text;
begin
  foreach t in array array['snippets', 'reviews'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists dono on %I', t);
    execute format('create policy dono on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

drop trigger if exists limpa_marca on snippets;
create trigger limpa_marca before insert or update of brand on snippets for each row execute function limpa_marca();
drop trigger if exists limpa_marca on reviews;
create trigger limpa_marca before insert or update of brand on reviews for each row execute function limpa_marca();

-- a Claude também lê resultados, blocos e revisões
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
        'legenda', p.caption, 'prompt', p.prompt, 'observacoes', p.notes, 'resultado', p.stats,
        'artes', (select coalesce(jsonb_agg(base || x), '[]') from jsonb_array_elements_text(p.media) x),
        'referencias', (select coalesce(jsonb_agg(pr.ref_id), '[]') from post_refs pr where pr.post_id = p.id)
      ) order by p.date, p.post_time) from posts p where p.user_id = u and p.date >= current_date - 90), '[]'),
    'blocos', coalesce((select jsonb_agg(jsonb_build_object('marca', s.brand, 'nome', s.label, 'texto', s.body)) from snippets s where s.user_id = u), '[]'),
    'revisoes', coalesce((select jsonb_agg(jsonb_build_object('semana', r.week_start, 'marca', r.brand, 'texto', r.body) order by r.week_start desc)
      from (select * from reviews where user_id = u order by week_start desc limit 8) r), '[]'),
    'em_alta', coalesce((
      select jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at desc)
      from (select * from trends where user_id = u and status <> 'descartada' order by created_at desc limit 60) t), '[]')
  );
end $$;

-- posts: agora aceita "resultado" ({"alcance":..,"curtidas":..,"comentarios":..,"salvos":..,"compartilhamentos":..})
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
        caption = coalesce(it->>'legenda', caption), prompt = coalesce(it->>'prompt', prompt), notes = coalesce(it->>'observacoes', notes),
        stats = case when jsonb_typeof(it->'resultado') = 'object' then stats || (it->'resultado') else stats end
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

-- revisão da semana (uma por marca e semana; salvar de novo substitui)
create or replace function claude_salvar_revisao(k text, itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := claude_dono(k); x jsonb; n int := 0;
begin
  if u is null then raise exception 'chave errada'; end if;
  for x in select * from jsonb_array_elements(itens) loop
    delete from reviews where user_id = u and week_start = (x->>'semana')::date and brand = btrim(coalesce(x->>'marca', ''));
    insert into reviews (user_id, week_start, brand, body) values (u, (x->>'semana')::date, coalesce(x->>'marca', ''), coalesce(x->>'texto', ''));
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'salvas', n);
end $$;

revoke execute on function claude_ler(text), claude_salvar_posts(text, jsonb), claude_salvar_revisao(text, jsonb) from public;
grant execute on function claude_ler(text), claude_salvar_posts(text, jsonb), claude_salvar_revisao(text, jsonb) to anon, authenticated;
