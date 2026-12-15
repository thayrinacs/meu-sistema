// CONHECIMENTO: biblioteca de conhecimentos verificados, vindos de vídeos (Instagram/TikTok) que a Claude analisa.
// A outra conversa da Claude grava aqui pela ponte (claude_conhecimento_salvar); aqui ela lê, filtra e edita.

let C; // funções do app
let D = [];
let falta = '';
const ui = { vista: 'biblioteca', assunto: '', status: '', q: '' };

export const ASSUNTOS = ['Instagram & conteúdo', 'Vendas & atendimento', 'Design & IA', 'Tecnologia & programação', 'Estudos & faculdade', 'Finanças', 'Produtividade', 'Saúde & bem-estar', 'Outros'];
const STATUS = ['Validado', 'Parcial', 'Pendente', 'Descartado'];
const VEREDITOS = ['CONFIRMADO', 'PARCIALMENTE CONFIRMADO', 'NÃO COMPROVADO', 'INCORRETO', 'DESATUALIZADO'];
const PLATAFORMAS = ['Instagram', 'TikTok', 'YouTube', 'Outro'];
const VISTAS = [['biblioteca', 'Biblioteca'], ['verificacao', 'Em verificação'], ['descartados', 'Descartados']];

// cores dos selos: [fundo, texto]
const COR = {
  Validado: ['#E7F6EC', '#16723D'], CONFIRMADO: ['#E7F6EC', '#16723D'],
  Parcial: ['#FFF4DC', '#7A5200'], 'PARCIALMENTE CONFIRMADO': ['#FFF4DC', '#7A5200'],
  Pendente: ['#EEF0F4', '#4A5468'], 'NÃO COMPROVADO': ['#EEF0F4', '#4A5468'],
  Descartado: ['#FBEAEA', '#A1271B'], INCORRETO: ['#FBEAEA', '#A1271B'],
  DESATUALIZADO: ['#F1ECF8', '#5B3F8C']
};

export function init(ctx) {
  C = ctx;
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'kc-q') return;
    ui.q = e.target.value;
    const pos = e.target.selectionStart;
    C.render();
    const q = document.getElementById('kc-q');
    if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  });
}

/* ---------- utilidades ---------- */
const hoje = () => C.today();
const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : '');
const url = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
const vencido = (c) => !!c.revisar_em && c.revisar_em <= hoje() && c.status !== 'Descartado';
const card = (id) => D.find((c) => c.id === id);
const semAcento = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const selo = (txt, peq = false) => {
  const [bg, fg] = COR[txt] || ['#F1F1EC', '#555'];
  return `<span class="kc-selo${peq ? ' peq' : ''}" style="background:${bg};color:${fg}">${C.esc(txt)}</span>`;
};
// relacionados nos dois sentidos: os que este card aponta e os que apontam pra ele
const relacionados = (c) => {
  const ids = new Set([...(c.relacionados || []), ...D.filter((x) => (x.relacionados || []).includes(c.id)).map((x) => x.id)]);
  ids.delete(c.id);
  return [...ids].map(card).filter(Boolean);
};
const daVista = (c) => (ui.vista === 'biblioteca' ? c.status === 'Validado' || c.status === 'Parcial'
  : ui.vista === 'verificacao' ? c.status === 'Pendente' : c.status === 'Descartado');
const bate = (c, q) => {
  if (!q) return true;
  const alvo = semAcento([c.titulo, (c.tags || []).join(' '), c.o_que_e, c.como_aplicar, c.quando_usar, c.limitacoes, c.contradicoes, c.motivo_descarte, c.criador].join(' '));
  return semAcento(q).split(/\s+/).filter(Boolean).every((p) => alvo.includes(p));
};

/* ---------- dados ---------- */
export async function load() {
  const { data, error } = await C.sb.from('conhecimentos').select('*').order('atualizado_em', { ascending: false });
  if (error) { falta = error.message; D = []; return; }
  falta = '';
  D = data;
}

/* ---------- tela ---------- */
export function view() {
  const { esc, ic } = C;
  const nVal = D.filter((c) => c.status === 'Validado').length;
  const head = `<div class="head"><div><p class="sub">biblioteca de conhecimento verificado</p><h1 class="title">Conhecimento</h1></div>
    <div class="streak">${ic('check', 14, '#1A1A1A', 2.4)}${nVal} ${nVal === 1 ? 'validado' : 'validados'}</div></div>`;
  if (falta) {
    return `<main class="shell">${head}<div class="card small" style="background:#FFF7E6;border-color:#F3E2BF;line-height:1.5">Falta criar a tabela no Supabase (supabase/conhecimento.sql).<br><span class="muted">${esc(falta)}</span></div></main>`;
  }
  const n = { verificacao: D.filter((c) => c.status === 'Pendente').length, descartados: D.filter((c) => c.status === 'Descartado').length };
  const naVista = D.filter(daVista);
  const lista = naVista
    .filter((c) => !ui.assunto || c.assunto === ui.assunto)
    .filter((c) => !ui.status || c.status === ui.status)
    .filter((c) => bate(c, ui.q))
    .sort((a, b) => (vencido(b) - vencido(a)) || String(b.atualizado_em).localeCompare(String(a.atualizado_em)));
  const revisar = D.filter(vencido);
  const assuntosUsados = ASSUNTOS.filter((a) => naVista.some((c) => c.assunto === a));
  const chip = (act, v, atual, label) => `<button class="chip ${atual === v ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${esc(label)}</button>`;
  return `<main class="shell">${head}
    <div class="seg">${VISTAS.map(([k, l]) => `<button class="${ui.vista === k ? 'on' : ''}" data-act="kc-vista" data-v="${k}">${l}${n[k] ? ` (${n[k]})` : ''}</button>`).join('')}</div>
    <label class="search" style="margin-bottom:12px">${ic('search', 16, '#8A8A84', 2.2)}<input id="kc-q" value="${esc(ui.q)}" placeholder="Buscar no título, tags ou conteúdo" aria-label="Buscar conhecimento" autocomplete="off"></label>
    ${assuntosUsados.length > 1 || ui.assunto ? `<div class="chips" style="margin-bottom:10px">${chip('kc-assunto', '', ui.assunto, 'Todos')}${assuntosUsados.map((a) => chip('kc-assunto', a, ui.assunto, a)).join('')}</div>` : ''}
    ${ui.vista === 'biblioteca' ? `<div class="chips" style="margin-bottom:14px">${chip('kc-status', '', ui.status, 'Validado e parcial')}${chip('kc-status', 'Validado', ui.status, 'Só validado')}${chip('kc-status', 'Parcial', ui.status, 'Só parcial')}</div>` : ''}
    ${revisar.length && ui.vista === 'biblioteca' ? `<div class="kc-aviso">${ic('clock', 16, '#7A5200', 2.2)}<span><b>${revisar.length} ${revisar.length === 1 ? 'card pra revisar' : 'cards pra revisar'}</b> · a data de revisão já passou. Eles aparecem primeiro.</span></div>` : ''}
    <div class="stack">
      ${lista.map(cardHtml).join('') || `<div class="empty">${D.length ? 'Nada com esses filtros.' : 'Nenhum conhecimento ainda. A Claude vai cadastrar aqui os vídeos que ela verificar, ou você pode criar um.'}</div>`}
      <button class="add-dashed" data-act="sheet" data-type="kc-edit">${ic('plus', 18)}Novo conhecimento</button>
    </div>
  </main>`;
}

function cardHtml(c) {
  const { esc } = C;
  const v = vencido(c);
  return `<button class="card kc-card ${v ? 'kc-vencido' : ''}" data-act="sheet" data-type="kc-ver" data-id="${c.id}">
    <div class="row-between" style="align-items:flex-start;gap:10px;width:100%">
      <div style="min-width:0">
        <div class="small muted">${esc(c.assunto)}</div>
        <div class="kc-titulo">${esc(c.titulo)}</div>
      </div>
      ${selo(c.veredito || c.status, true)}
    </div>
    ${(c.tags || []).length ? `<div class="kc-tags">${c.tags.slice(0, 6).map((t) => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
    ${v ? `<div class="kc-rev">Revisar desde ${dm(c.revisar_em)}</div>` : ''}
    ${c.status === 'Descartado' && c.motivo_descarte ? `<div class="small muted" style="line-height:1.45">${esc(c.motivo_descarte.slice(0, 140))}${c.motivo_descarte.length > 140 ? '…' : ''}</div>` : ''}
  </button>`;
}

/* ---------- folhas ---------- */
export function sheet(sh) {
  if (sh.type === 'kc-ver') return ver(card(sh.id));
  if (sh.type === 'kc-edit') return editar(sh.id ? card(sh.id) : null);
  return '';
}

function ver(c) {
  const { esc, ic } = C;
  if (!c) return '<div class="empty">Esse card não existe mais.</div>';
  const bloco = (t, txt) => (txt && txt.trim() ? `<div class="kc-bloco"><div class="label" style="margin-bottom:6px">${t}</div><div class="kc-txt">${esc(txt)}</div></div>` : '');
  const fontes = (Array.isArray(c.fontes) ? c.fontes : []).filter((f) => url(f.url));
  const rel = relacionados(c);
  const meta = [c.criador && esc(c.criador), c.plataforma !== 'Outro' && esc(c.plataforma), c.data_analise && `analisado em ${dm(c.data_analise)}`].filter(Boolean).join(' · ');
  return `
    <div class="small muted">${esc(c.assunto)}</div>
    <h2 style="margin-top:-8px">${esc(c.titulo)}</h2>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${selo(c.status)}${c.veredito ? selo(c.veredito) : ''}</div>
    ${(c.tags || []).length ? `<div class="kc-tags">${c.tags.map((t) => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
    ${meta ? `<div class="small muted">${meta}</div>` : ''}
    ${c.revisar_em ? `<div class="${vencido(c) ? 'kc-rev' : 'small muted'}">Revisar em ${dm(c.revisar_em)}${vencido(c) ? ' (já passou)' : ''}</div>` : ''}
    ${url(c.video_link) ? `<a class="btn ghost" href="${esc(url(c.video_link))}" target="_blank" rel="noopener noreferrer">${ic('link', 16)} Abrir o vídeo</a>` : ''}
    ${c.status === 'Descartado' ? bloco('Por que foi descartado', c.motivo_descarte) : ''}
    ${bloco('O que é', c.o_que_e)}
    ${bloco('Como aplicar', c.como_aplicar)}
    ${bloco('Quando usar', c.quando_usar)}
    ${bloco('Limitações', c.limitacoes)}
    ${bloco('Contradições', c.contradicoes)}
    ${fontes.length ? `<div class="kc-bloco"><div class="label" style="margin-bottom:6px">Fontes</div>
      ${fontes.map((f) => `<a class="kc-fonte" href="${esc(url(f.url))}" target="_blank" rel="noopener noreferrer">${ic('link', 14)}<span>${esc(f.titulo || url(f.url))}</span></a>`).join('')}</div>` : ''}
    ${rel.length ? `<div class="kc-bloco"><div class="label" style="margin-bottom:6px">Relacionados</div>
      <div class="stack" style="gap:8px">${rel.map((r) => `<button class="kc-rel" data-act="sheet" data-type="kc-ver" data-id="${r.id}"><span>${esc(r.titulo)}</span>${selo(r.veredito || r.status, true)}</button>`).join('')}</div></div>` : ''}
    <button class="btn" data-act="sheet" data-type="kc-edit" data-id="${c.id}">${ic('edit', 16)} Editar</button>`;
}

function editar(c) {
  const { esc } = C;
  const novo = !c;
  c = c || { titulo: '', assunto: ui.assunto || 'Outros', tags: [], status: 'Pendente', veredito: '', o_que_e: '', como_aplicar: '', quando_usar: '', limitacoes: '',
    motivo_descarte: '', fontes: [], video_link: '', plataforma: 'Instagram', criador: '', data_analise: hoje(), revisar_em: '', relacionados: [], contradicoes: '' };
  const sel = (name, opts, atual, vazio) => `<select name="${name}">${vazio != null ? `<option value="">${vazio}</option>` : ''}${opts.map((o) => `<option ${o === atual ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const area = (label, name, h = 90, ph = '') => `<label class="field">${label}<textarea name="${name}" style="min-height:${h}px" placeholder="${ph}">${esc(c[name] || '')}</textarea></label>`;
  const fontesTxt = (Array.isArray(c.fontes) ? c.fontes : []).map((f) => (f.titulo ? `${f.titulo} | ${f.url}` : f.url)).join('\n');
  const outros = D.filter((x) => x.id !== c.id);
  return `<h2>${novo ? 'Novo conhecimento' : 'Editar'}</h2>
    <form class="stack" data-form="kc" data-id="${c.id || ''}">
      <label class="field">Título<input name="titulo" required maxlength="140" value="${esc(c.titulo)}"></label>
      <div class="kc-2"><label class="field">Assunto${sel('assunto', ASSUNTOS, c.assunto)}</label>
        <label class="field">Status${sel('status', STATUS, c.status)}</label></div>
      <label class="field">Veredito${sel('veredito', VEREDITOS, c.veredito || '', '—')}</label>
      <label class="field">Tags<input name="tags" value="${esc((c.tags || []).join(', '))}" placeholder="separe por vírgula: reels, gancho, alcance"></label>
      ${area('O que é', 'o_que_e', 90)}
      ${area('Como aplicar', 'como_aplicar', 90)}
      ${area('Quando usar', 'quando_usar', 70)}
      ${area('Limitações', 'limitacoes', 70)}
      ${area('Contradições', 'contradicoes', 60, 'fontes ou cards que dizem o contrário')}
      ${area('Motivo do descarte', 'motivo_descarte', 60, 'só pra descartados')}
      <label class="field">Fontes<textarea name="fontes" style="min-height:80px" placeholder="uma por linha: Título | https://link">${esc(fontesTxt)}</textarea></label>
      <label class="field">Link do vídeo<input name="video_link" type="url" value="${esc(c.video_link)}" placeholder="https://"></label>
      <div class="kc-2"><label class="field">Plataforma${sel('plataforma', PLATAFORMAS, c.plataforma)}</label>
        <label class="field">Criador<input name="criador" value="${esc(c.criador)}" placeholder="@perfil"></label></div>
      <div class="kc-2"><label class="field">Analisado em<input name="data_analise" type="date" value="${esc(c.data_analise || '')}"></label>
        <label class="field">Revisar em<input name="revisar_em" type="date" value="${esc(c.revisar_em || '')}"></label></div>
      ${outros.length ? `<div class="field">Relacionados<div class="kc-relbox">${outros.map((o) => `<label class="ck"><input type="checkbox" name="rel" value="${o.id}" ${(c.relacionados || []).includes(o.id) ? 'checked' : ''}> ${esc(o.titulo)}</label>`).join('')}</div></div>` : ''}
      <button class="btn full">Salvar</button>
    </form>
    ${novo ? '' : `<button class="btn danger" data-act="kc-del" data-id="${c.id}">Apagar card</button>`}`;
}

/* ---------- ações ---------- */
export async function act(el, a, id) {
  if (a === 'kc-vista') { ui.vista = el.dataset.v; ui.status = ''; ui.assunto = ''; return C.render(); }
  if (a === 'kc-assunto') { ui.assunto = el.dataset.v; return C.render(); }
  if (a === 'kc-status') { ui.status = el.dataset.v; return C.render(); }
  if (a === 'kc-del') {
    if (!C.confirmTwice(el)) return;
    const { error } = await C.sb.from('conhecimentos').delete().eq('id', id);
    if (error) return C.toast('Não apagou', error.message, 'x');
    D = D.filter((c) => c.id !== id);
    D.forEach((c) => { c.relacionados = (c.relacionados || []).filter((r) => r !== id); });
    C.S.ui.sheet = null;
    return C.render();
  }
}

export async function submit(f, v) {
  const id = f.dataset.id;
  const fontes = String(v.fontes || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.lastIndexOf('|');
    const [titulo, link] = i >= 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : ['', l];
    return { titulo, url: link };
  }).filter((x) => url(x.url));
  const row = {
    titulo: v.titulo.trim(), assunto: v.assunto, status: v.status, veredito: v.veredito || null,
    tags: String(v.tags || '').split(',').map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean),
    o_que_e: v.o_que_e, como_aplicar: v.como_aplicar, quando_usar: v.quando_usar, limitacoes: v.limitacoes, contradicoes: v.contradicoes,
    motivo_descarte: v.motivo_descarte, fontes, video_link: (v.video_link || '').trim(), plataforma: v.plataforma, criador: (v.criador || '').trim(),
    data_analise: v.data_analise || null, revisar_em: v.revisar_em || null,
    relacionados: [...f.querySelectorAll('input[name="rel"]:checked')].map((x) => x.value)
  };
  if (!row.titulo) return;
  const q = id ? C.sb.from('conhecimentos').update(row).eq('id', id) : C.sb.from('conhecimentos').insert(row);
  const { data, error } = await q.select().single();
  if (error) return C.toast('Não salvou', error.message, 'x');
  if (id) D = D.map((c) => (c.id === id ? data : c)); else D.unshift(data);
  C.S.ui.sheet = { type: 'kc-ver', id: data.id };
  C.toast('Salvo', '', 'check');
  C.render();
}
