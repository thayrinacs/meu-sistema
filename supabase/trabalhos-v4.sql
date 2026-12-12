-- TRABALHOS v4: estratégia de cada marca + a Claude Code salvando estratégia e blocos de legenda.
-- Rodar uma vez no SQL Editor do Supabase (depois do trabalhos-v3.sql).

create table if not exists brand_guides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  brand text not null,
  objetivo text not null default '',
  publico text not null default '',
  tom text not null default '',
  pilares text not null default '',
  regras text not null default '',
  campanha text not null default '',
  notas text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, brand)
);
alter table brand_guides enable row level security;
drop policy if exists dono on brand_guides;
create policy dono on brand_guides for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on brand_guides to authenticated;
revoke all on brand_guides from anon;
drop trigger if exists limpa_marca on brand_guides;
create trigger limpa_marca before insert or update of brand on brand_guides for each row execute function limpa_marca();

-- nome certo da marca (o mesmo que o gatilho usa)
create or replace function marca_certa(b text) returns text language sql immutable as $$
  select coalesce(
    (select m from unnest(array['IPHONE CAPIXABA', 'Sol de Celine', 'SHEIN mamãe']) m where lower(m) = lower(btrim(regexp_replace(coalesce(b, ''), '\s+', ' ', 'g'))) limit 1),
    btrim(regexp_replace(coalesce(b, ''), '\s+', ' ', 'g')));
$$;

-- estratégia: só troca os campos que vierem
create or replace function claude_salvar_estrategia(k text, itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := claude_dono(k); x jsonb; b text; n int := 0;
begin
  if u is null then raise exception 'chave errada'; end if;
  for x in select * from jsonb_array_elements(itens) loop
    b := marca_certa(x->>'marca');
    if b = '' then raise exception 'falta a marca'; end if;
    insert into brand_guides (user_id, brand) values (u, b) on conflict (user_id, brand) do nothing;
    update brand_guides set
      objetivo = coalesce(x->>'objetivo', objetivo), publico = coalesce(x->>'publico', publico), tom = coalesce(x->>'tom', tom),
      pilares = coalesce(x->>'pilares', pilares), regras = coalesce(x->>'regras', regras), campanha = coalesce(x->>'campanha', campanha),
      notas = coalesce(x->>'notas', notas), updated_at = now()
    where user_id = u and brand = b;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'salvas', n);
end $$;

-- blocos de legenda: mesmo nome na mesma marca substitui
create or replace function claude_salvar_blocos(k text, itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := claude_dono(k); x jsonb; b text; n int := 0;
begin
  if u is null then raise exception 'chave errada'; end if;
  for x in select * from jsonb_array_elements(itens) loop
    b := marca_certa(x->>'marca');
    delete from snippets where user_id = u and brand = b and lower(label) = lower(btrim(coalesce(x->>'nome', '')));
    insert into snippets (user_id, brand, label, body) values (u, b, btrim(coalesce(x->>'nome', 'Bloco')), coalesce(x->>'texto', ''));
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'salvos', n);
end $$;

-- claude_ler agora também devolve as estratégias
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
    'estrategias', coalesce((select jsonb_agg(to_jsonb(g) - 'user_id' - 'id') from brand_guides g where g.user_id = u), '[]'),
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

revoke execute on function claude_ler(text), claude_salvar_estrategia(text, jsonb), claude_salvar_blocos(text, jsonb) from public;
grant execute on function claude_ler(text), claude_salvar_estrategia(text, jsonb), claude_salvar_blocos(text, jsonb) to anon, authenticated;
