-- CONHECIMENTO: biblioteca de conhecimentos verificados (vindos de vídeos que a Claude analisa)
create table if not exists conhecimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  titulo text not null,
  assunto text not null default 'Outros' check (assunto in ('Instagram & conteúdo', 'Vendas & atendimento', 'Design & IA', 'Tecnologia & programação',
    'Estudos & faculdade', 'Finanças', 'Produtividade', 'Saúde & bem-estar', 'Outros')),
  tags text[] not null default '{}',
  status text not null default 'Pendente' check (status in ('Validado', 'Parcial', 'Pendente', 'Descartado')),
  veredito text check (veredito is null or veredito in ('CONFIRMADO', 'PARCIALMENTE CONFIRMADO', 'NÃO COMPROVADO', 'INCORRETO', 'DESATUALIZADO')),
  o_que_e text not null default '',
  como_aplicar text not null default '',
  quando_usar text not null default '',
  limitacoes text not null default '',
  motivo_descarte text not null default '',
  fontes jsonb not null default '[]',          -- [{"titulo": "...", "url": "https://..."}]
  video_link text not null default '',
  plataforma text not null default 'Outro' check (plataforma in ('Instagram', 'TikTok', 'YouTube', 'Outro')),
  criador text not null default '',
  data_analise date default ((now() at time zone 'America/Sao_Paulo')::date),
  revisar_em date,
  relacionados uuid[] not null default '{}',   -- ids de outros cards desta tabela
  contradicoes text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists conhecimentos_user on conhecimentos (user_id, status);
alter table conhecimentos alter column data_analise set default ((now() at time zone 'America/Sao_Paulo')::date);

alter table conhecimentos enable row level security;
drop policy if exists dono on conhecimentos;
create policy dono on conhecimentos for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function conhecimento_atualizado() returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  new.titulo := btrim(regexp_replace(new.titulo, '\s+', ' ', 'g'));
  new.tags := coalesce((select array_agg(distinct lower(btrim(ltrim(btrim(t), '#')))) from unnest(new.tags) t where btrim(ltrim(btrim(t), '#')) <> ''), '{}');
  return new;
end $$;
drop trigger if exists conhecimento_atualizado on conhecimentos;
create trigger conhecimento_atualizado before insert or update on conhecimentos for each row execute function conhecimento_atualizado();

-- PONTE COM A CLAUDE CODE (mesma chave do Atalho do iPhone)
-- título "normalizado" pra achar duplicado: minúsculas, sem acento comum, sem pontuação, espaços únicos
create or replace function titulo_chave(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(translate(lower(coalesce(t, '')),
    'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), '[^a-z0-9 ]', ' ', 'g'), '\s+', ' ', 'g'));
$$;

create or replace function claude_conhecimento_ler(k text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u uuid := claude_dono(k);
begin
  if u is null then raise exception 'chave errada'; end if;
  return jsonb_build_object(
    'hoje', (now() at time zone 'America/Sao_Paulo')::date,
    'assuntos', jsonb_build_array('Instagram & conteúdo', 'Vendas & atendimento', 'Design & IA', 'Tecnologia & programação', 'Estudos & faculdade', 'Finanças', 'Produtividade', 'Saúde & bem-estar', 'Outros'),
    'status', jsonb_build_array('Validado', 'Parcial', 'Pendente', 'Descartado'),
    'vereditos', jsonb_build_array('CONFIRMADO', 'PARCIALMENTE CONFIRMADO', 'NÃO COMPROVADO', 'INCORRETO', 'DESATUALIZADO'),
    'plataformas', jsonb_build_array('Instagram', 'TikTok', 'YouTube', 'Outro'),
    'cards', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' order by c.atualizado_em desc) from conhecimentos c where c.user_id = u), '[]')
  );
end $$;

-- salva uma lista de cards.
--  * com "id": edita só os campos enviados.
--  * sem "id": se já existir card com o mesmo título (normalizado) ou com o mesmo video_link, NÃO cria: devolve em "duplicados"
--    (mande "forcar": true pra criar mesmo assim, ou mande o "id" do existente pra atualizar).
--  * "relacionados" aceita ids ou títulos de cards existentes.
create or replace function claude_conhecimento_salvar(k text, itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u uuid := claude_dono(k);
  x jsonb; cid uuid; dup record; rel uuid[]; r text;
  criados jsonb := '[]'; editados jsonb := '[]'; duplicados jsonb := '[]'; erros jsonb := '[]';
begin
  if u is null then raise exception 'chave errada'; end if;
  for x in select * from jsonb_array_elements(itens) loop
    begin
      rel := null;
      if x ? 'relacionados' then
        rel := '{}';
        for r in select * from jsonb_array_elements_text(coalesce(x->'relacionados', '[]')) loop
          if r ~* '^[0-9a-f-]{36}$' then
            rel := rel || (select id from conhecimentos where user_id = u and id = r::uuid);
          else
            rel := rel || (select id from conhecimentos where user_id = u and titulo_chave(titulo) = titulo_chave(r) limit 1);
          end if;
        end loop;
        rel := array_remove(rel, null);
      end if;

      if x ? 'id' then
        cid := (x->>'id')::uuid;
        update conhecimentos set
          titulo = coalesce(x->>'titulo', titulo), assunto = coalesce(x->>'assunto', assunto),
          tags = case when x ? 'tags' then array(select jsonb_array_elements_text(x->'tags')) else tags end,
          status = coalesce(x->>'status', status),
          veredito = case when x ? 'veredito' then nullif(x->>'veredito', '') else veredito end,
          o_que_e = coalesce(x->>'o_que_e', o_que_e), como_aplicar = coalesce(x->>'como_aplicar', como_aplicar),
          quando_usar = coalesce(x->>'quando_usar', quando_usar), limitacoes = coalesce(x->>'limitacoes', limitacoes),
          motivo_descarte = coalesce(x->>'motivo_descarte', motivo_descarte), fontes = coalesce(x->'fontes', fontes),
          video_link = coalesce(x->>'video_link', video_link), plataforma = coalesce(x->>'plataforma', plataforma),
          criador = coalesce(x->>'criador', criador),
          data_analise = case when x ? 'data_analise' then nullif(x->>'data_analise', '')::date else data_analise end,
          revisar_em = case when x ? 'revisar_em' then nullif(x->>'revisar_em', '')::date else revisar_em end,
          relacionados = coalesce(rel, relacionados), contradicoes = coalesce(x->>'contradicoes', contradicoes)
        where user_id = u and id = cid;
        if not found then raise exception 'card % não existe', cid; end if;
        editados := editados || jsonb_build_object('id', cid, 'titulo', x->>'titulo');
        continue;
      end if;

      if coalesce(btrim(x->>'titulo'), '') = '' then raise exception 'falta o título'; end if;
      select id, titulo into dup from conhecimentos
        where user_id = u and (titulo_chave(titulo) = titulo_chave(x->>'titulo')
          or (coalesce(x->>'video_link', '') <> '' and video_link = x->>'video_link'))
        limit 1;
      if found and not coalesce((x->>'forcar')::boolean, false) then
        duplicados := duplicados || jsonb_build_object('enviado', x->>'titulo', 'ja_existe_id', dup.id, 'ja_existe_titulo', dup.titulo);
        continue;
      end if;

      insert into conhecimentos (user_id, titulo, assunto, tags, status, veredito, o_que_e, como_aplicar, quando_usar, limitacoes,
        motivo_descarte, fontes, video_link, plataforma, criador, data_analise, revisar_em, relacionados, contradicoes)
      values (u, x->>'titulo', coalesce(x->>'assunto', 'Outros'),
        coalesce(array(select jsonb_array_elements_text(x->'tags')), '{}'), coalesce(x->>'status', 'Pendente'), nullif(x->>'veredito', ''),
        coalesce(x->>'o_que_e', ''), coalesce(x->>'como_aplicar', ''), coalesce(x->>'quando_usar', ''), coalesce(x->>'limitacoes', ''),
        coalesce(x->>'motivo_descarte', ''), coalesce(x->'fontes', '[]'), coalesce(x->>'video_link', ''), coalesce(x->>'plataforma', 'Outro'),
        coalesce(x->>'criador', ''), coalesce(nullif(x->>'data_analise', '')::date, (now() at time zone 'America/Sao_Paulo')::date), nullif(x->>'revisar_em', '')::date,
        coalesce(rel, '{}'), coalesce(x->>'contradicoes', ''))
      returning id into cid;
      criados := criados || jsonb_build_object('id', cid, 'titulo', x->>'titulo');
    exception when others then
      erros := erros || jsonb_build_object('titulo', x->>'titulo', 'erro', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('ok', jsonb_array_length(erros) = 0, 'criados', criados, 'editados', editados, 'duplicados', duplicados, 'erros', erros);
end $$;

revoke execute on function claude_conhecimento_ler(text), claude_conhecimento_salvar(text, jsonb) from public;
grant execute on function claude_conhecimento_ler(text), claude_conhecimento_salvar(text, jsonb) to anon, authenticated;
