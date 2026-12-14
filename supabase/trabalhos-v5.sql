-- v5: marcas novas (Glacial Car, Celine Acessórios), SHEIN mamãe vira SHEIN, IPHONE CAPIXABA vira iPhone Capixaba
-- lista oficial num lugar só
create or replace function marcas() returns text[] language sql immutable as $$
  select array['iPhone Capixaba', 'Sol de Celine', 'Celine Acessórios', 'SHEIN', 'Glacial Car'];
$$;

-- nome certo: ignora espaço sobrando e maiúscula/minúscula; nomes antigos viram os novos
create or replace function marca_certa(b text) returns text language sql immutable as $$
  with t as (select btrim(regexp_replace(coalesce(b, ''), '\s+', ' ', 'g')) as v)
  select coalesce(
    (select m from unnest(marcas()) m, t where lower(m) = lower(t.v) limit 1),
    (select case when lower(t.v) in ('shein mamãe', 'shein mamae', 'shein da mamãe') then 'SHEIN' end from t),
    (select v from t));
$$;

create or replace function limpa_marca() returns trigger language plpgsql as $$
begin
  new.brand := marca_certa(new.brand);
  return new;
end $$;

-- troca o nome nos dados que já existem
update refs set brand = marca_certa(brand) where brand is distinct from marca_certa(brand);
update posts set brand = marca_certa(brand) where brand is distinct from marca_certa(brand);
update trends set brand = marca_certa(brand) where brand is distinct from marca_certa(brand);
update snippets set brand = marca_certa(brand) where brand is distinct from marca_certa(brand);
update reviews set brand = marca_certa(brand) where brand is distinct from marca_certa(brand);
update brand_guides set brand = marca_certa(brand) where brand is distinct from marca_certa(brand);

create or replace function claude_ler(k text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  u uuid := claude_dono(k);
  base text := 'https://bpjbqhbijtxebmbntqey.supabase.co/storage/v1/object/public/refs/';
begin
  if u is null then raise exception 'chave errada'; end if;
  return jsonb_build_object(
    'hoje', (now() at time zone 'America/Sao_Paulo')::date,
    'marcas', to_jsonb(marcas()),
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

revoke execute on function claude_ler(text) from public;
grant execute on function claude_ler(text) to anon, authenticated;
