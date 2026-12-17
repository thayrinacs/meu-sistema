import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY, NOME } from './config.js';
import * as Fin from './financas.js';
import * as Cp from './compras.js';
import * as Kc from './conhecimento.js';
import * as Tb from './trabalhos.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $app = document.getElementById('app');

const BRANDS = { 'iPhone Capixaba': '#004AAD', 'Sol de Celine': '#B4561F', 'Celine Acessórios': '#B0567A', 'SHEIN': '#6B4FA8', 'Glacial Car': '#1C8FA6' };
// nomes antigos que ainda podem chegar (Atalho do iPhone, dados velhos)
const BRAND_ALIAS = { 'shein mamãe': 'SHEIN', 'shein mamae': 'SHEIN' };
const BRAND_LIST = Object.keys(BRANDS);
// o Atalho do iPhone às vezes manda a marca com espaço sobrando ("Sol de Celine "): aqui sempre volta pro nome certo
const normBrand = (b) => { const t = String(b ?? '').replace(/\s+/g, ' ').trim(); return BRAND_LIST.find((x) => x.toLowerCase() === t.toLowerCase()) || BRAND_ALIAS[t.toLowerCase()] || t; };
const KINDS = ['Post único', 'Carrossel', 'Story', 'Reels'];
const STAGES = ['Ideia', 'Prompt', 'Arte', 'Postado'];
const NEXT = ['Escrever prompt', 'Marcar arte pronta', 'Marcar como postado'];
const ITEM_KINDS = { aula: 'Aula', prova: 'Prova', trabalho: 'Trabalho', resumo: 'Resumo', outro: 'Outro' };
const PTS = { post: 20, item: 5, ref: 2, bonus: 30 };
const LEVEL = 500;

const S = {
  session: null,
  d: { tasks: [], posts: [], refs: [], postRefs: [], subjects: [], items: [], trends: [], snippets: [], reviews: [] },
  ui: { tab: 'posts', brand: 'Todos', week: 0, open: null, sem: null, sheet: null, pop: null, err: '' },
  urls: {}
};

/* ---------- utilidades ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_L = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const FRASES = ['Feito é melhor que perfeito.', 'Um passo de cada vez ainda é andar pra frente.', 'Constância vence intensidade.', 'Você já fez coisas mais difíceis do que isso.', 'Pequenos hábitos, grandes mudanças.', 'Organiza hoje, respira amanhã.', 'Começa pequeno, mas começa.', 'Descansar também faz parte do plano.', 'O que você planta hoje floresce depois.', 'Seu ritmo, suas regras.'];
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dShort = (s) => { const d = parse(s); return `${DIAS[d.getDay()]} ${d.getDate()}`; };
const dLong = (s) => { const d = parse(s); return `${DIAS[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}`; };
const localDay = (ts) => (ts ? iso(new Date(ts)) : null);
const mb = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const refImg = (r) => (r.image_path ? sb.storage.from('refs').getPublicUrl(r.image_path).data.publicUrl : '');
const uid = () => S.session.user.id;

const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  wallet: '<path d="M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12v3"/><path d="M16 13.5h1"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
  pix: '<path d="M12 3l9 9-9 9-9-9z"/><path d="M8 12h8"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M9 7h6"/>',
  bag: '<path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  cam: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M9 7l1.5-3h3L15 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  out: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>'
};
const ic = (n, size = 22, color = 'currentColor', w = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

function toast(title, sub = '', icon = 'trophy') {
  const t = document.getElementById('toast');
  t.innerHTML = `${ic(icon, 22, '#5BD48C', 2.4)}<div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 2600);
}

/* ---------- pontos, nível e sequência ---------- */
function score() {
  const d = S.d;
  let xp = 0;
  d.tasks.forEach((t) => t.done_at && (xp += t.points));
  d.posts.forEach((p) => p.stage === 3 && (xp += PTS.post));
  d.items.forEach((i) => i.done && (xp += PTS.item));
  xp += d.refs.length * PTS.ref;
  const byDay = {};
  d.tasks.forEach((t) => { (byDay[t.due] ||= []).push(t); });
  Object.entries(byDay).forEach(([day, ts]) => {
    if (day <= today() && ts.every((t) => t.done_at)) xp += PTS.bonus;
  });
  const days = new Set();
  d.tasks.forEach((t) => t.done_at && days.add(localDay(t.done_at)));
  d.posts.forEach((p) => p.posted_at && days.add(localDay(p.posted_at)));
  d.items.forEach((i) => i.done_at && days.add(localDay(i.done_at)));
  let streak = 0;
  let cur = new Date();
  if (!days.has(iso(cur))) cur = addDays(cur, -1);
  while (days.has(iso(cur))) { streak++; cur = addDays(cur, -1); }
  return { xp, level: Math.floor(xp / LEVEL) + 1, inLevel: xp % LEVEL, streak };
}

/* ---------- dados ---------- */
async function load() {
  const q = (t, o = 'created_at') => sb.from(t).select('*').order(o);
  const [tasks, posts, refs, postRefs, subjects, items] = await Promise.all([
    q('tasks'), q('posts', 'date'), sb.from('refs').select('*').order('created_at', { ascending: false }),
    sb.from('post_refs').select('*'), q('subjects', 'position'), q('items')
  ]);
  const err = [tasks, posts, refs, postRefs, subjects, items].find((r) => r.error);
  if (err) throw err.error;
  const nb = (x) => ({ ...x, brand: normBrand(x.brand) });
  S.d = { ...S.d, tasks: tasks.data, posts: posts.data.map(nb), refs: refs.data.map(nb), postRefs: postRefs.data, subjects: subjects.data, items: items.data };
}

// chave do Atalho do iPhone: cria na primeira vez
async function loadKey() {
  let { data } = await sb.from('share_keys').select('key').maybeSingle();
  if (!data) ({ data } = await sb.from('share_keys').insert({}).select('key').single());
  S.key = data?.key || '';
  if (S.ui.sheet?.type === 'atalho' || S.ui.sheet?.type === 'tb-claude') render();
}

async function db(promise) {
  const { data, error } = await promise;
  if (error) { toast('Ops, não salvou', error.message, 'x'); throw error; }
  return data;
}

/* ---------- telas ---------- */
const route = () => (location.hash.replace(/^#\/?/, '') || 'inicio').split('/')[0];

function nav(r) {
  const a = (h, n, label) => `<a href="#/${h}" class="${r === h ? 'on' : ''}">${ic(n)}${label}</a>`;
  return `<nav class="nav">${a('inicio', 'home', 'Início')}${a('trabalhos', 'work', 'Trabalhos')}${a('faculdade', 'cap', 'Faculdade')}${a('financas', 'wallet', 'Finanças')}${a('compras', 'bag', 'Compras')}${a('conhecimento', 'book', 'Conhecimento')}</nav>`;
}

function viewInicio() {
  const t0 = today();
  const now = new Date();
  const h = now.getHours();
  const hi = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const list = S.d.tasks.filter((t) => (t.due <= t0 && !t.done_at) || localDay(t.done_at) === t0)
    .sort((a, b) => (!!a.done_at - !!b.done_at) || a.due.localeCompare(b.due));
  const done = list.filter((t) => t.done_at).length;
  const sc = score();
  const C = 213.6;
  const off = list.length ? C * (1 - done / list.length) : C;
  const soon = S.d.tasks.filter((t) => t.due > t0 && !t.done_at).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4);
  const wk = weekRange(0);
  const wkPosts = S.d.posts.filter((p) => p.date >= wk.a && p.date <= wk.b);
  const atrasadas = S.d.tasks.filter((t) => t.due < t0 && !t.done_at).length;
  const em7 = iso(addDays(now, 7));
  const prox7 = S.d.tasks.filter((t) => t.due > t0 && t.due <= em7 && !t.done_at).length;
  const doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
  return `<main class="shell">
    <div class="planner">
      <div class="pl-top">
        <div><p class="pl-sub">${DIAS_L[now.getDay()]}, ${now.getDate()} de ${MESES[now.getMonth()]}</p><h1 class="pl-title">${hi}, <em>${esc(NOME)}</em></h1></div>
        <div class="streak">${ic('flame', 14, '#F6B8C4', 2.2)}${sc.streak} ${sc.streak === 1 ? 'dia' : 'dias'}</div>
      </div>
      <div class="pl-tiles">
        <div class="pl-tile t1"><b>${atrasadas}</b><span>Atrasadas</span></div>
        <div class="pl-tile t2"><b>${prox7}</b><span>Próx. 7 dias</span></div>
        <div class="pl-tile t3"><b>${list.length - done}</b><span>Pra hoje</span></div>
        <div class="pl-tile t4"><b>${wkPosts.filter((p) => p.stage === 3).length}/${wkPosts.length}</b><span>Posts semana</span></div>
      </div>
    </div>
    <div class="quote"><div class="q"><small>Frase do dia</small><p>${FRASES[doy % FRASES.length]}</p></div></div>
    <div class="card hero">
      <div class="ring-box">
        <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label="Progresso do dia">
          <circle cx="42" cy="42" r="34" fill="none" stroke="#F2E5E2" stroke-width="9"/>
          <circle class="ring" cx="42" cy="42" r="34" fill="none" stroke="#7A2E40" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off}" transform="rotate(-90 42 42)"/>
        </svg>
        <div class="in"><span class="big-num" style="font-size:22px">${done}/${list.length}</span><span class="small muted" style="font-size:10px">hoje</span></div>
      </div>
      <div style="flex:1;display:flex;flex-direction:column;gap:8px">
        <div class="row-between"><span style="font-size:15px;font-weight:600">Nível ${sc.level}</span><span class="small muted">${sc.inLevel} / ${LEVEL} pts</span></div>
        <div class="track"><div class="fill" style="width:${(sc.inLevel / LEVEL) * 100}%"></div></div>
        <span class="small muted">faltam ${LEVEL - sc.inLevel} pts pro nível ${sc.level + 1}</span>
      </div>
    </div>
    <div class="section">
      <h2 class="label">Pra hoje</h2>
      <div class="list">
        ${list.map((t) => `<div class="li ${t.done_at ? 'done' : ''}">
          <button class="check ${t.done_at ? 'on' : ''} ${S.ui.pop === t.id ? 'pop' : ''}" data-act="task" data-id="${t.id}" aria-pressed="${!!t.done_at}" aria-label="Marcar como feito">${ic('check', 14, '#fff', 3.2)}</button>
          <div class="grow"><div class="t">${esc(t.title)}</div><div class="m">${esc(t.area || '')}${t.due < t0 && !t.done_at ? ` · <span style="color:var(--red)">atrasada (${dShort(t.due)})</span>` : ''}</div></div>
          <span class="pts">+${t.points}</span>
          <button class="icon-btn" data-act="task-del" data-id="${t.id}" aria-label="Apagar tarefa">${ic('x', 16)}</button>
        </div>`).join('')}
        <form class="add-row" data-form="task">
          <input name="title" placeholder="+ Nova tarefa pra hoje" aria-label="Nova tarefa" autocomplete="off">
        </form>
      </div>
    </div>
    <div class="section">
      <h2 class="label">Vem aí</h2>
      <div class="stack">
        <div class="card row-between" style="align-items:center">
          <div><div class="small" style="font-weight:700;color:var(--wine2);letter-spacing:1px">POSTS DA SEMANA</div><div style="font-weight:600;margin-top:4px">${wkPosts.filter((p) => p.stage === 3).length} de ${wkPosts.length} postados</div></div>
          <a class="pill-btn" href="#/trabalhos">Ver</a>
        </div>
        ${soon.map((t) => `<div class="card row-between" style="align-items:center"><div><div style="font-weight:600">${esc(t.title)}</div><div class="small muted" style="margin-top:2px">${esc(t.area || '')}</div></div><span class="small" style="font-weight:600">${dLong(t.due)}</span></div>`).join('')}
        <button class="add-dashed" data-act="sheet" data-type="task-future">${ic('plus', 18)}Agendar tarefa ou prova</button>
      </div>
    </div>
    <div class="actions" style="justify-content:center;margin-top:28px">
      <button class="pill-btn" data-act="sheet" data-type="atalho">${ic('link', 14)}Atalho do iPhone</button>
      <button class="pill-btn" data-act="logout">${ic('out', 14)}Sair</button>
    </div>
  </main>`;
}

function weekRange(off) {
  const d = new Date();
  const mon = addDays(d, -((d.getDay() + 6) % 7) + off * 7);
  return { a: iso(mon), b: iso(addDays(mon, 6)), mon };
}

function brandChips() {
  return `<div class="chips" style="margin-bottom:14px">${['Todos', ...BRAND_LIST].map((b) =>
    `<button class="chip ${S.ui.brand === b ? 'on' : ''}" data-act="brand" data-v="${esc(b)}">${esc(b)}</button>`).join('')}</div>`;
}
const brandOk = (x) => S.ui.brand === 'Todos' || x.brand === S.ui.brand;

function viewTrabalhos() {
  const tab = ['posts', 'feed', 'refs', 'alta'].includes(S.ui.tab) ? S.ui.tab : 'posts';
  let body = '';
  if (tab === 'posts') {
    const pv = S.ui.pv || 'semana';
    if (pv === 'mes') body = Tb.mes();
    else if (pv === 'legendas') body = Tb.legendas();
    else {
      const w = weekRange(S.ui.week);
      const posts = S.d.posts.filter((p) => p.date >= w.a && p.date <= w.b && brandOk(p)).sort((a, b) => (a.date + (a.post_time || '')).localeCompare(b.date + (b.post_time || '')));
      const posted = posts.filter((p) => p.stage === 3).length;
      const end = parse(w.b);
      body = `
      <div class="week">
        <button class="icon-btn" data-act="week" data-v="-1" aria-label="Semana anterior">${ic('left', 20)}</button>
        <span style="font-weight:600;font-size:14px">${S.ui.week === 0 ? 'Esta semana' : `${w.mon.getDate()} ${MES[w.mon.getMonth()]} a ${end.getDate()} ${MES[end.getMonth()]}`}</span>
        <button class="icon-btn" data-act="week" data-v="1" aria-label="Próxima semana">${ic('right', 20)}</button>
      </div>
      <div class="stack">
        <div class="card stack" style="gap:10px">
          <div class="row-between"><span style="font-size:15px;font-weight:600">Meta da semana</span><span class="big-num" style="font-size:18px">${posted}/${posts.length} <span class="small muted" style="font-family:Inter;font-weight:500">postados</span></span></div>
          <div class="track"><div class="fill" style="width:${posts.length ? (posted / posts.length) * 100 : 0}%"></div></div>
        </div>
        ${Tb.revisao(w)}
        ${posts.map(postCard).join('') || '<div class="empty">Nenhum post nessa semana.</div>'}
        <button class="add-dashed" data-act="tb-novo" data-v="${S.ui.week === 0 ? today() : w.a}">${ic('plus', 18)}Novo post</button>
        <button class="linkish" style="text-align:center;padding:6px" data-act="sheet" data-type="tb-claude">Pedir pra Claude Code montar a semana</button>
      </div>`;
    }
    body = Tb.subTabs() + brandChips() + body;
  } else if (tab === 'feed') {
    body = Tb.feed();
  } else if (tab === 'alta') {
    body = brandChips() + Tb.alta();
  } else {
    const refs = S.d.refs.filter(brandOk);
    body = brandChips() + `
      <button class="add-dashed" data-act="sheet" data-type="ref-new">${ic('plus', 18, '#E60023', 2.4)}Mandar do Pinterest</button>
      <p class="small muted" style="margin:10px 0 14px;line-height:1.5">Salvou aqui = é pra seguir igual. Toque num pin pra ver e ligar a um post.</p>
      ${refs.length ? `<div class="masonry">${refs.map((r) => `<button class="pin" data-act="sheet" data-type="ref" data-id="${r.id}">
        ${r.image_path ? `<img src="${esc(refImg(r))}" alt="${esc(r.note || 'referência')}" loading="lazy">` : '<div class="noimg">sem imagem</div>'}
        <div class="cap"><div class="brand" style="color:${BRANDS[r.brand] || '#555'}">${esc(r.brand)}</div>${r.note ? `<div class="n">${esc(r.note)}</div>` : ''}</div>
      </button>`).join('')}</div>` : `<div class="empty">${S.ui.brand === 'Todos' ? 'Ainda não tem referência aqui.' : `Nenhuma referência da ${esc(S.ui.brand)} ainda.`}</div>`}`;
  }
  const t = (k, l) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`;
  return `<main class="shell">
    <div class="head"><div><p class="sub">posts, campanhas e ideias</p><h1 class="title">Trabalhos</h1></div></div>
    <div class="seg">${t('posts', 'Posts')}${t('feed', 'Feed')}${t('refs', 'Referências')}${t('alta', 'Em alta')}</div>
    ${body}
  </main>`;
}

function postCard(p) {
  const n = S.d.postRefs.filter((x) => x.post_id === p.id).length;
  return `<div class="card post"><button class="post-open" data-act="sheet" data-type="post" data-id="${p.id}">
    <div class="row-between" style="align-items:flex-start;width:100%">
      <div style="min-width:0">
        <div class="brand" style="color:${BRANDS[p.brand] || '#555'}">${esc(p.brand)} · ${dShort(p.date)}</div>
        <div style="font-size:15px;font-weight:600;margin-top:4px">${esc(p.title)}</div>
        <div class="small muted" style="margin-top:2px">${esc(p.kind)}${p.post_time ? ` · ${esc(p.post_time)}` : ''}${n ? ` · ${n} ${n === 1 ? 'referência' : 'referências'}` : ''}${p.caption ? ' · legenda pronta' : ''}</div>
      </div>
      ${p.stage === 3 ? `<span class="stamp ${S.ui.pop === p.id ? 'new' : ''}">+${PTS.post} pts</span>` : ''}
    </div>
    ${steps(p.stage)}
  </button>${p.stage < 3 || p.notes ? `<div class="post-foot">${p.notes ? `<details class="roteiro"><summary>Roteiro e observações</summary><div>${esc(p.notes)}</div></details>` : ''}${p.stage < 3 ? `<button class="btn ghost" data-act="tb-postei" data-id="${p.id}">${ic('check', 16)} Já foi postado</button>` : ''}</div>` : ''}</div>`;
}
const steps = (s) => `<div class="steps ${s === 3 ? 'done' : ''}" style="width:100%">${STAGES.map((l, i) =>
  `<div class="${i <= s ? 'on' : ''}"><i></i><span style="${i === s ? 'font-weight:600' : ''}">${l}</span></div>`).join('')}</div>`;

const PER = (n) => `${n}º período`;
const perNum = (t) => Number(String(t || '').match(/\d+/)?.[0]) || 0;
const BIM_ORD = ['1º bimestre', '2º bimestre', 'Recuperação', 'Geral'];
const bimOrd = (b) => (BIM_ORD.indexOf(b) + 1) || 9;

function viewFaculdade() {
  const subs = S.d.subjects;
  // períodos: sempre mostra do 1º até o mais alto que existir (mínimo 1º e 2º)
  const nums = subs.map((s) => perNum(s.semester)).filter(Boolean);
  const maxP = Math.max(2, ...nums);
  const pers = Array.from({ length: maxP }, (_, i) => PER(i + 1));
  if (!S.ui.semEscolhido || !pers.includes(S.ui.sem)) S.ui.sem = PER(nums.length ? Math.max(...nums) : 1);
  const mine = subs.filter((s) => s.semester === S.ui.sem);
  const ids = new Set(mine.map((s) => s.id));
  const its = S.d.items.filter((i) => ids.has(i.subject_id));
  const files = its.filter((i) => i.file_path);
  const bytes = files.reduce((a, i) => a + Number(i.file_size || 0), 0);
  const tot = its.length;
  const rev = its.filter((i) => i.done).length;
  return `<main class="shell">
    <div class="head">
      <div><p class="sub">UVV</p><h1 class="title">Faculdade</h1></div>
    </div>
    <div class="seg">${pers.map((p) => `<button class="${p === S.ui.sem ? 'on' : ''}" data-act="sem" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div>
    <div class="card dark stack" style="gap:10px">
      <div class="row-between"><span style="font-size:14px;font-weight:600">${esc(S.ui.sem)} · revisado</span><span class="big-num" style="font-size:20px">${tot ? Math.round((rev / tot) * 100) : 0}%</span></div>
      <div class="track"><div class="fill" style="width:${tot ? (rev / tot) * 100 : 0}%"></div></div>
      <span class="small" style="color:#BDBDB6">${mine.length} matérias · ${files.length} arquivos · ${mb(bytes)} MB</span>
    </div>
    <div class="stack section">
      ${mine.map(subjectCard).join('') || `<div class="empty">Nada no ${esc(S.ui.sem)} ainda.${perNum(S.ui.sem) === 1 ? '<br>As matérias vêm do portal do aluno.' : ''}</div>`}
      <button class="add-dashed" data-act="sheet" data-type="subject-new">${ic('plus', 18)}Matéria</button>
    </div>
  </main>`;
}

function subjectCard(s) {
  const items = S.d.items.filter((i) => i.subject_id === s.id);
  const d = items.filter((i) => i.done).length;
  const open = S.ui.open === s.id;
  const bims = [...new Set(items.map((i) => i.bimester || ''))].sort((a, b) => bimOrd(a) - bimOrd(b));
  return `<div class="subj">
    <button class="subj-h" data-act="open" data-id="${s.id}" aria-expanded="${open}">
      <div class="badge">${esc(s.short || s.name.slice(0, 2).toUpperCase())}</div>
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:7px">
        <div class="row-between"><span style="font-size:15px;font-weight:600">${esc(s.name)}</span><span class="small muted" style="flex:none">${d}/${items.length}</span></div>
        <div class="track thin"><div class="fill ${d === items.length && d ? '' : 'ink'}" style="width:${items.length ? (d / items.length) * 100 : 0}%"></div></div>
      </div>
    </button>
    ${open ? `<div class="subj-b">
      ${bims.map((b) => { const l = items.filter((i) => (i.bimester || '') === b); return `<div class="bim"><span>${esc(b || 'Sem bimestre')}</span><span>${l.length}</span></div>${l.map(itemRow).join('')}`; }).join('')}
      <div class="actions" style="margin-top:12px">
        <button class="btn ghost" data-act="sheet" data-type="item-new" data-id="${s.id}">${ic('plus', 16)} Adicionar</button>
        <button class="btn ghost" data-act="sheet" data-type="subject" data-id="${s.id}">Editar matéria</button>
      </div>
    </div>` : ''}
  </div>`;
}

function itemRow(i) {
  const meta = [ITEM_KINDS[i.kind], i.file_size ? `${mb(i.file_size)} MB` : '', i.link && !i.file_path ? 'link' : ''].filter(Boolean).join(' · ');
  return `<div class="li ${i.done ? 'done' : ''}" style="padding:11px 0">
    <button class="check sq ${i.done ? 'on' : ''} ${S.ui.pop === i.id ? 'pop' : ''}" data-act="item" data-id="${i.id}" aria-pressed="${i.done}" aria-label="Marcar como revisado">${ic('check', 12, '#fff', 3.4)}</button>
    <button class="grow" data-act="sheet" data-type="item" data-id="${i.id}" style="border:none;background:none;padding:0;text-align:left">
      <div class="t" style="font-size:14px">${esc(i.title)}</div><div class="m" style="font-size:11px">${esc(meta)}</div>
    </button>
  </div>`;
}

/* ---------- folhas (sheets) ---------- */
const opt = (list, v) => list.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');

function sheet() {
  const sh = S.ui.sheet;
  if (!sh) return '';
  let html = '';
  const t = sh.type;
  if (t === 'tb-story') return Tb.storyViewer(sh);
  if (t === 'task-future') {
    html = `<h2>Agendar</h2><form class="stack" data-form="task-future">
      <label class="field">O quê<input name="title" required placeholder="ex.: Prova de recuperação ArqComp"></label>
      <div class="two"><label class="field">Dia<input type="date" name="due" required value="${today()}"></label>
      <label class="field">Área<input name="area" placeholder="Faculdade, iPhone Capixaba…"></label></div>
      <label class="field">Pontos<select name="points">${[5, 10, 15, 20, 30].map((p) => `<option ${p === 15 ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <button class="btn full">Salvar</button></form>`;
  }
  if (t === 'post-new' || t === 'post') {
    const p = t === 'post' ? S.d.posts.find((x) => x.id === sh.id) : { brand: sh.brand || (S.ui.brand !== 'Todos' ? S.ui.brand : BRAND_LIST[0]), kind: sh.kind || 'Post único', date: sh.date || today(), stage: 0 };
    if (!p) return '';
    const linked = t === 'post' ? S.d.postRefs.filter((x) => x.post_id === p.id).map((x) => S.d.refs.find((r) => r.id === x.ref_id)).filter(Boolean) : [];
    html = `<h2>${t === 'post' ? 'Post' : 'Novo post'}</h2>
      ${t === 'post' ? Tb.preview(p) : ''}
      ${t === 'post' ? `${steps(p.stage)}${p.stage < 3 ? `<button class="btn" data-act="advance" data-id="${p.id}">${NEXT[p.stage]}</button>` : `<button class="btn ghost" data-act="back" data-id="${p.id}">Voltar etapa</button>`}` : ''}
      <form class="stack" data-form="post" data-id="${p.id || ''}">
        <label class="field">Título<input name="title" required value="${esc(p.title)}"></label>
        <div class="two"><label class="field">Marca<select name="brand">${opt(BRAND_LIST, p.brand)}</select></label>
        <label class="field">Formato<select name="kind">${opt(KINDS, p.kind)}</select></label></div>
        <div class="two"><label class="field">Dia<input type="date" name="date" value="${p.date}"></label>
        <label class="field">Horário<input type="time" name="post_time" value="${esc(p.post_time || '')}"></label></div>
        ${t === 'post-new' ? '<label class="ck"><input type="checkbox" name="ja"> Já foi postado (pra montar o feed)</label>' : ''}
        ${t === 'post' ? `${Tb.statsField(p)}${Tb.mediaField(p)}
        <div class="field">Referências
          <div class="thumbs">${linked.map((r) => r.image_path ? `<img src="${esc(refImg(r))}" alt="">` : '<div class="ph"></div>').join('')}
          <button type="button" class="ph" data-act="sheet" data-type="pick-refs" data-id="${p.id}" style="border:1.5px dashed #CFCFC8;display:flex;align-items:center;justify-content:center;background:#fff" aria-label="Ligar referências">${ic('plus', 18)}</button></div>
        </div>
        <label class="field">Prompt<textarea name="prompt">${esc(p.prompt)}</textarea></label>
        <label class="field"><span class="row-between">Legenda${p.caption ? `<button type="button" class="linkish" data-act="tb-copiar" data-id="${p.id}">Copiar</button>` : ''}</span><textarea name="caption" style="min-height:140px">${esc(p.caption)}</textarea>${Tb.snipChips(p)}</label>
        <label class="field">Link da arte final<input name="art_url" value="${esc(p.art_url)}" placeholder="Canva, Drive…"></label>
        <label class="field">Observações<textarea name="notes" style="min-height:70px">${esc(p.notes)}</textarea></label>` : ''}
        <button class="btn full">Salvar</button>
      </form>
      ${t === 'post' ? `<button class="btn danger" data-act="post-del" data-id="${p.id}">Apagar post</button>` : ''}`;
  }
  if (t === 'pick-refs') {
    const p = S.d.posts.find((x) => x.id === sh.id);
    const on = new Set(S.d.postRefs.filter((x) => x.post_id === p.id).map((x) => x.ref_id));
    const refs = S.d.refs.filter((r) => r.brand === p.brand).concat(S.d.refs.filter((r) => r.brand !== p.brand));
    html = `<h2>Referências de “${esc(p.title)}”</h2><p class="small muted" style="margin:0">Toque pra ligar ou desligar.</p>
      ${refs.length ? `<div class="masonry">${refs.map((r) => `<button class="pin pick ${on.has(r.id) ? 'on' : ''}" data-act="link-ref" data-post="${p.id}" data-id="${r.id}" aria-pressed="${on.has(r.id)}">
        ${r.image_path ? `<img src="${esc(refImg(r))}" alt="" loading="lazy">` : '<div class="noimg">sem imagem</div>'}
        <div class="cap"><div class="brand" style="color:${BRANDS[r.brand] || '#555'}">${esc(r.brand)}</div>${r.note ? `<div class="n">${esc(r.note)}</div>` : ''}</div></button>`).join('')}</div>` : '<div class="empty">Sem referências ainda.</div>'}
      <button class="btn full" data-act="sheet" data-type="post" data-id="${p.id}">Pronto</button>`;
  }
  if (t === 'ref-new') {
    html = `<h2>Nova referência</h2><form class="stack" data-form="ref">
      <label class="field">Link do pin<input name="url" inputmode="url" placeholder="https://pin.it/..."></label>
      <label class="field">Ou a imagem<input type="file" name="file" accept="image/*"></label>
      <label class="field">O que eu gostei (opcional)<input name="note" placeholder="ex.: fundo liso, foto grande, texto curto"></label>
      <label class="field">Marca<select name="brand">${opt(BRAND_LIST, S.ui.brand !== 'Todos' ? S.ui.brand : BRAND_LIST[0])}</select></label>
      ${S.ui.err ? `<div class="err">${esc(S.ui.err)}</div>` : ''}
      <button class="btn full">Salvar referência</button></form>`;
  }
  if (t === 'ref') {
    const r = S.d.refs.find((x) => x.id === sh.id);
    if (!r) return '';
    const posts = S.d.postRefs.filter((x) => x.ref_id === r.id).map((x) => S.d.posts.find((p) => p.id === x.post_id)).filter(Boolean);
    html = `${r.image_path ? `<img class="sheet-img" src="${esc(refImg(r))}" alt="">` : ''}
      <form class="stack" data-form="ref-edit" data-id="${r.id}">
        <label class="field">O que eu gostei<input name="note" value="${esc(r.note)}"></label>
        <label class="field">Marca<select name="brand">${opt(BRAND_LIST, r.brand)}</select></label>
        <button class="btn full">Salvar</button></form>
      ${posts.length ? `<div class="small muted">Usada em: ${posts.map((p) => esc(p.title)).join(', ')}</div>` : ''}
      <div class="actions">${r.pin_url ? `<a class="btn ghost" href="${esc(r.pin_url)}" target="_blank" rel="noopener">Abrir no Pinterest</a>` : ''}
      <button class="btn danger" data-act="ref-del" data-id="${r.id}">Apagar</button></div>`;
  }
  if (t === 'subject-new' || t === 'subject') {
    const s = t === 'subject' ? S.d.subjects.find((x) => x.id === sh.id) : { semester: S.ui.sem || '', name: '', short: '' };
    html = `<h2>${t === 'subject' ? 'Matéria' : 'Nova matéria'}</h2><form class="stack" data-form="subject" data-id="${s.id || ''}">
      <label class="field">Nome<input name="name" required value="${esc(s.name)}"></label>
      <div class="two"><label class="field">Sigla<input name="short" maxlength="3" value="${esc(s.short)}" placeholder="SO"></label>
      <label class="field">Período<select name="semester">${Array.from({ length: 10 }, (_, i) => PER(i + 1)).map((p) => `<option ${p === s.semester ? 'selected' : ''}>${p}</option>`).join('')}</select></label></div>
      <button class="btn full">Salvar</button></form>
      ${t === 'subject' ? `<button class="btn danger" data-act="subject-del" data-id="${s.id}">Apagar matéria e tudo dentro</button>` : ''}`;
  }
  if (t === 'item-new') {
    html = `<h2>Adicionar</h2><form class="stack" data-form="item-new" data-id="${sh.id}">
      <label class="field">Arquivos<input type="file" name="files" multiple></label>
      <label class="field">Título (se for 1 arquivo ou só link)<input name="title" placeholder="ex.: Prova do 2º bimestre"></label>
      <div class="two"><label class="field">Tipo<select name="kind">${Object.entries(ITEM_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="field">Bimestre<select name="bimester">${opt(['1º bimestre', '2º bimestre', 'Recuperação', 'Geral'], '2º bimestre')}</select></label></div>
      <label class="field">Ou um link<input name="link" placeholder="https://"></label>
      ${S.ui.err ? `<div class="err">${esc(S.ui.err)}</div>` : ''}
      <button class="btn full">Guardar</button></form>`;
  }
  if (t === 'item') {
    const i = S.d.items.find((x) => x.id === sh.id);
    if (!i) return '';
    html = `<h2>${esc(i.title)}</h2>
      <div class="actions">${i.file_path ? `<button class="btn" data-act="open-file" data-id="${i.id}">Abrir</button><button class="btn ghost" data-act="save-file" data-id="${i.id}">${ic('down', 16)} Baixar</button><button class="btn ghost" data-act="share-file" data-id="${i.id}">${ic('link', 16)} Compartilhar</button>` : ''}
      ${i.link ? `<a class="btn ghost" href="${esc(i.link)}" target="_blank" rel="noopener">Abrir link</a>` : ''}</div>
      <form class="stack" data-form="item" data-id="${i.id}">
        <label class="field">Título<input name="title" value="${esc(i.title)}"></label>
        <div class="two"><label class="field">Tipo<select name="kind">${Object.entries(ITEM_KINDS).map(([k, v]) => `<option value="${k}" ${k === i.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field">Bimestre<input name="bimester" value="${esc(i.bimester)}"></label></div>
        <button class="btn full">Salvar</button></form>
      <button class="btn danger" data-act="item-del" data-id="${i.id}">Apagar</button>`;
  }
  if (t === 'atalho') {
    const fn = `${SUPABASE_URL}/functions/v1/pin-import`;
    const step = (n, txt) => `<div class="li" style="align-items:flex-start;padding:10px 0"><span class="badge" style="width:28px;height:28px;font-size:13px;border-radius:9px">${n}</span><div class="grow" style="font-size:14px;line-height:1.45">${txt}</div></div>`;
    html = `<h2>Atalho do iPhone</h2>
      <p class="small muted" style="margin:0;line-height:1.5">Depois de pronto, no Pinterest é só tocar em Compartilhar e em “Mandar pro meu sistema”.</p>
      <div class="field">Sua chave (não mande pra ninguém)
        <div style="display:flex;gap:8px"><input readonly value="${esc(S.key || 'carregando…')}" style="flex:1;min-width:0;font-size:13px"><button class="btn" data-act="copy" data-v="${esc(S.key || '')}">Copiar</button></div></div>
      <div class="field">Endereço
        <div style="display:flex;gap:8px"><input readonly value="${esc(fn)}" style="flex:1;min-width:0;font-size:13px"><button class="btn" data-act="copy" data-v="${esc(fn)}">Copiar</button></div></div>
      <div class="list" style="padding:2px 14px">
        ${step(1, 'Abra o app <b>Atalhos</b>, toque em <b>+</b> e dê o nome <b>Mandar pro meu sistema</b>.')}
        ${step(2, 'Toque no <b>i</b> embaixo e ligue <b>Mostrar na Folha de Compartilhamento</b>. Em “Tipos”, deixe só <b>URLs</b>.')}
        ${step(3, 'Adicione <b>Escolher no Menu</b> com as opções: iPhone Capixaba, Sol de Celine, Celine Acessórios, SHEIN, Glacial Car. Dentro de cada opção, adicione <b>Texto</b> com o mesmo nome.')}
        ${step(4, 'Depois do menu, adicione <b>Pedir Entrada</b> (texto) com a pergunta “O que eu gostei?”.')}
        ${step(5, 'Adicione <b>Obter Conteúdo do URL</b>: cole o <b>Endereço</b>, Método <b>POST</b>, Cabeçalho <b>apikey</b> = <span style="overflow-wrap:anywhere">${esc(SUPABASE_KEY)}</span>, Corpo <b>JSON</b> com: <b>url</b> = Entrada do Atalho, <b>brand</b> = Menu Escolhido, <b>note</b> = Entrada Fornecida, <b>key</b> = sua chave.')}
        ${step(6, 'Adicione <b>Mostrar Notificação</b> com “Salvo!”. Pronto.')}
      </div>
      <button class="btn ghost" data-act="copy" data-v="${esc(SUPABASE_KEY)}">Copiar o valor do apikey</button>`;
  }
  if (t.startsWith('fin-')) html = Fin.sheet(sh);
  if (t.startsWith('shop-')) html = Cp.sheet(sh);
  if (t.startsWith('tb-')) html = Tb.sheet(sh);
  if (t.startsWith('kc-')) html = Kc.sheet(sh);
  return `<div class="overlay" data-act="close"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
}

/* ---------- página pública de provas ---------- */
async function renderProvas() {
  const { data, error } = await sb.rpc('public_provas');
  const rows = data || [];
  const subs = [...new Set(rows.map((r) => r.subject))];
  $app.innerHTML = `<main class="shell" style="padding-bottom:40px">
    <span class="tag-pub">link público · só leitura</span>
    <h1 class="title" style="margin-top:10px">Provas antigas · Computação UVV</h1>
    <p class="sub" style="margin:6px 0 18px;line-height:1.5">Organizadas por matéria. Compartilhado por ${esc(NOME)}, bons estudos!</p>
    <label class="search">${ic('search', 16, '#8A8A84', 2.2)}<input id="q" placeholder="Buscar matéria" aria-label="Buscar matéria"></label>
    <div id="pl" class="stack section">
      ${error ? '<div class="empty">Não deu pra carregar agora.</div>' : ''}
      ${subs.map((s) => `<div class="stack" data-s="${esc(s.toLowerCase())}" style="gap:8px"><h2 class="label" style="margin:8px 0 0">${esc(s)}</h2>
        ${rows.filter((r) => r.subject === s).map((r) => `<button class="dl" data-path="${esc(r.file_path)}" data-link="${esc(r.link)}">
          <div style="flex:1"><div style="font-weight:600">${esc(r.title)}</div><div class="small muted" style="margin-top:2px">${esc([r.semester, r.bimester].filter(Boolean).join(' · '))}</div></div>${ic('down', 20)}</button>`).join('')}
      </div>`).join('') || (error ? '' : '<div class="empty">Nenhuma prova compartilhada ainda.</div>')}
    </div></main>`;
  document.getElementById('q').oninput = (e) => {
    const v = e.target.value.toLowerCase();
    document.querySelectorAll('[data-s]').forEach((el) => (el.style.display = el.dataset.s.includes(v) ? '' : 'none'));
  };
  $app.onclick = async (e) => {
    const b = e.target.closest('.dl');
    if (!b) return;
    if (b.dataset.path) {
      const { data: u } = await sb.storage.from('faculdade').createSignedUrl(b.dataset.path, 600);
      if (u) window.open(u.signedUrl, '_blank');
    } else if (b.dataset.link) window.open(b.dataset.link, '_blank');
  };
}

/* ---------- login ---------- */
function renderLogin(msg = '') {
  $app.innerHTML = `<div class="center"><form class="login" id="login">
    <h1 class="title">Meu Sistema</h1><p class="sub">Entre pra continuar.</p>
    <label class="field">E-mail<input type="email" name="email" required autocomplete="email"></label>
    <label class="field">Senha<input type="password" name="password" required autocomplete="current-password" minlength="6"></label>
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <button class="btn full">Entrar</button>
  </form></div>`;
  const f = document.getElementById('login');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value, password: f.password.value });
    if (error) renderLogin('E-mail ou senha errados.');
  };
}

/* ---------- render principal ---------- */
function render() {
  const r = route();
  if (r === 'provas') return renderProvas();
  if (!S.session) return renderLogin();
  const view = r === 'trabalhos' ? viewTrabalhos() : r === 'faculdade' ? viewFaculdade() : r === 'financas' ? Fin.view() : r === 'compras' ? Cp.view() : r === 'conhecimento' ? Kc.view() : viewInicio();
  const y = window.scrollY;
  const sameRoute = render.last === r;
  $app.innerHTML = view + nav(r) + sheet();
  if (sameRoute) window.scrollTo(0, y);
  render.last = r;
  S.ui.pop = null;
}

/* ---------- ações ---------- */
const sheetOpen = (type, id) => { S.ui.err = ''; S.ui.sheet = { type, id }; render(); };
const closeSheet = () => { S.ui.sheet = null; render(); };

async function act(el, e) {
  const a = el.dataset.act;
  const id = el.dataset.id;
  if (a === 'close') { if (e.target === el) closeSheet(); return; }
  e.preventDefault();
  if (a === 'sheet') {
    if (el.dataset.type === 'atalho' && !S.key) loadKey();
    if (el.dataset.brand) { S.ui.err = ''; S.ui.sheet = { type: el.dataset.type, id, brand: el.dataset.brand }; return render(); }
    return sheetOpen(el.dataset.type, id);
  }
  if (a === 'copy') {
    try { await navigator.clipboard.writeText(el.dataset.v); toast('Copiado!', '', 'check'); } catch { /* sem permissão */ }
    return;
  }
  if (a === 'tab') { S.ui.tab = el.dataset.v; return render(); }
  if (a === 'brand') { S.ui.brand = el.dataset.v; return render(); }
  if (a === 'week') { S.ui.week += Number(el.dataset.v); return render(); }
  if (a === 'sem') { S.ui.sem = el.dataset.v; S.ui.semEscolhido = true; return render(); }
  if (a === 'open') { S.ui.open = S.ui.open === id ? null : id; return render(); }
  if (a === 'logout') { await sb.auth.signOut(); return; }
  if (a.startsWith('fin-') || a === 'close-sheet') return Fin.act(el, a, id);
  if (a.startsWith('shop-')) return Cp.act(el, a, id);
  if (a.startsWith('tb-')) return Tb.act(el, a, id);
  if (a.startsWith('kc-')) return Kc.act(el, a, id);

  if (a === 'task') {
    const t = S.d.tasks.find((x) => x.id === id);
    const before = score().level;
    t.done_at = t.done_at ? null : new Date().toISOString();
    S.ui.pop = t.done_at ? id : null;
    render();
    await db(sb.from('tasks').update({ done_at: t.done_at }).eq('id', id));
    if (t.done_at) celebrate(before, `+${t.points} pts`);
    return;
  }
  if (a === 'task-del') {
    S.d.tasks = S.d.tasks.filter((x) => x.id !== id); render();
    return db(sb.from('tasks').delete().eq('id', id));
  }
  if (a === 'advance' || a === 'back') {
    const p = S.d.posts.find((x) => x.id === id);
    const before = score().level;
    p.stage = Math.max(0, Math.min(3, p.stage + (a === 'advance' ? 1 : -1)));
    p.posted_at = p.stage === 3 ? new Date().toISOString() : null;
    if (p.stage === 3) { S.ui.sheet = null; S.ui.pop = p.id; }
    render();
    await db(sb.from('posts').update({ stage: p.stage, posted_at: p.posted_at }).eq('id', id));
    if (p.stage === 3) celebrate(before, `Postado! +${PTS.post} pts`);
    return;
  }
  if (a === 'post-del') {
    if (!confirmTwice(el)) return;
    S.d.posts = S.d.posts.filter((x) => x.id !== id); S.ui.sheet = null; render();
    return db(sb.from('posts').delete().eq('id', id));
  }
  if (a === 'link-ref') {
    const post = el.dataset.post;
    const has = S.d.postRefs.find((x) => x.post_id === post && x.ref_id === id);
    if (has) {
      S.d.postRefs = S.d.postRefs.filter((x) => x !== has); render();
      return db(sb.from('post_refs').delete().eq('post_id', post).eq('ref_id', id));
    }
    S.d.postRefs.push({ post_id: post, ref_id: id }); render();
    return db(sb.from('post_refs').insert({ post_id: post, ref_id: id }));
  }
  if (a === 'ref-del') {
    if (!confirmTwice(el)) return;
    const r = S.d.refs.find((x) => x.id === id);
    S.d.refs = S.d.refs.filter((x) => x.id !== id); S.ui.sheet = null; render();
    if (r.image_path) await sb.storage.from('refs').remove([r.image_path]);
    return db(sb.from('refs').delete().eq('id', id));
  }
  if (a === 'item') {
    const i = S.d.items.find((x) => x.id === id);
    const before = score().level;
    i.done = !i.done; i.done_at = i.done ? new Date().toISOString() : null;
    S.ui.pop = i.done ? id : null;
    render();
    await db(sb.from('items').update({ done: i.done, done_at: i.done_at }).eq('id', id));
    const sub = S.d.items.filter((x) => x.subject_id === i.subject_id);
    if (i.done && sub.every((x) => x.done)) toast('Matéria completa!', 'tudo revisado, que orgulho');
    else if (i.done) celebrate(before, `+${PTS.item} pts`);
    return;
  }
  if (a === 'item-del') {
    if (!confirmTwice(el)) return;
    const i = S.d.items.find((x) => x.id === id);
    S.d.items = S.d.items.filter((x) => x.id !== id); S.ui.sheet = null; render();
    // só apaga o arquivo se nenhuma outra matéria usa o mesmo
    if (i.file_path && !S.d.items.some((x) => x.file_path === i.file_path)) await sb.storage.from('faculdade').remove([i.file_path]);
    return db(sb.from('items').delete().eq('id', id));
  }
  if (a === 'subject-del') {
    if (!confirmTwice(el)) return;
    const paths = S.d.items.filter((x) => x.subject_id === id && x.file_path).map((x) => x.file_path);
    S.d.subjects = S.d.subjects.filter((x) => x.id !== id);
    S.d.items = S.d.items.filter((x) => x.subject_id !== id);
    S.ui.sheet = null; render();
    const livres = paths.filter((p) => !S.d.items.some((x) => x.file_path === p));
    if (livres.length) await sb.storage.from('faculdade').remove(livres);
    return db(sb.from('subjects').delete().eq('id', id));
  }
  if (a === 'open-file') {
    const i = S.d.items.find((x) => x.id === id);
    const w = window.open('', '_blank');
    const { data } = await sb.storage.from('faculdade').createSignedUrl(i.file_path, 3600);
    if (data && w) w.location = data.signedUrl; else if (data) location.href = data.signedUrl;
    return;
  }
  if (a === 'save-file' || a === 'share-file') {
    const i = S.d.items.find((x) => x.id === id);
    const name = i.file_path.split('/').pop().replace(/^[0-9a-f]{8}-/, '');
    const old = el.innerHTML; el.textContent = 'Preparando…';
    const { data, error } = await sb.storage.from('faculdade').download(i.file_path);
    el.innerHTML = old;
    if (error) return toast('Não consegui pegar o arquivo', error.message, 'x');
    const file = new File([data], name, { type: data.type });
    if (a === 'share-file' && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: i.title }); return; }
      catch (err) { if (err.name === 'AbortError') return; /* o Safari às vezes bloqueia: cai no download */ }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return;
  }
  if (a === 'copy-provas') {
    const url = location.href.split('#')[0] + '#/provas';
    try { await navigator.clipboard.writeText(url); toast('Link copiado!', 'é só mandar pra turma', 'link'); }
    catch { prompt('Copie o link:', url); }
  }
}

async function marcarPostado(id) {
  const p = S.d.posts.find((x) => x.id === id);
  const before = score().level;
  p.stage = 3; p.posted_at = new Date().toISOString(); S.ui.pop = p.id;
  render();
  await db(sb.from('posts').update({ stage: 3, posted_at: p.posted_at }).eq('id', id));
  celebrate(before, `Postado! +${PTS.post} pts`);
}

function confirmTwice(el) {
  if (el.dataset.sure) return true;
  el.dataset.sure = '1';
  el.textContent = 'Toque de novo pra confirmar';
  setTimeout(() => { delete el.dataset.sure; }, 4000);
  return false;
}

function celebrate(levelBefore, msg) {
  const sc = score();
  if (sc.level > levelBefore) return toast(`Subiu pro nível ${sc.level}!`, msg);
  const t0 = today();
  const list = S.d.tasks.filter((t) => (t.due <= t0 && !t.done_at) || localDay(t.done_at) === t0);
  if (list.length && list.every((t) => t.done_at) && route() === 'inicio') return toast('Dia completo!', `+${PTS.bonus} pts de bônus · sequência de ${sc.streak} ${sc.streak === 1 ? 'dia' : 'dias'}`);
  toast(msg, `${LEVEL - sc.inLevel} pts pro nível ${sc.level + 1}`, 'check');
}

async function upload(bucket, file) {
  const safe = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_');
  const path = `${uid()}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}

async function submit(f) {
  const kind = f.dataset.form;
  const id = f.dataset.id;
  const v = Object.fromEntries(new FormData(f));
  const btn = f.querySelector('button.btn.full');
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }
  if (kind.startsWith('tb-')) { if (btn) { btn.disabled = false; btn.textContent = 'Salvar'; } return Tb.submit(f, v); }
  if (kind.startsWith('shop-')) { if (btn) { btn.disabled = false; btn.textContent = 'Salvar'; } return Cp.submit(f, v); }
  if (kind === 'kc') { if (btn) { btn.disabled = false; btn.textContent = 'Salvar'; } return Kc.submit(f, v); }
  if (kind.startsWith('fin-')) { if (btn) { btn.disabled = false; btn.textContent = 'Salvar'; } return Fin.submit(f, v); }
  try {
    if (kind === 'task') {
      if (!v.title.trim()) return;
      const row = await db(sb.from('tasks').insert({ title: v.title.trim(), area: '', points: 10, due: today() }).select().single());
      S.d.tasks.push(row); render();
      document.querySelector('[data-form="task"] input')?.focus();
      return;
    }
    if (kind === 'task-future') {
      const row = await db(sb.from('tasks').insert({ title: v.title, area: v.area, due: v.due, points: Number(v.points) }).select().single());
      S.d.tasks.push(row); return closeSheet();
    }
    if (kind === 'post') {
      const data = { title: v.title, brand: v.brand, kind: v.kind, date: v.date || today(), post_time: v.post_time || '' };
      if (id) {
        Object.assign(data, { prompt: v.prompt, caption: v.caption, art_url: v.art_url, notes: v.notes });
        const st = Tb.readStats(v, S.d.posts.find((x) => x.id === id));
        if (st) data.stats = st;
        await db(sb.from('posts').update(data).eq('id', id));
        Object.assign(S.d.posts.find((x) => x.id === id), data);
        toast('Salvo', '', 'check');
        return closeSheet();
      }
      if (v.ja) Object.assign(data, { stage: 3, posted_at: new Date(`${data.date}T12:00:00`).toISOString() });
      const row = await db(sb.from('posts').insert(data).select().single());
      S.d.posts.push(row);
      S.ui.sheet = { type: 'post', id: row.id };
      return render();
    }
    if (kind === 'ref') {
      const file = f.file.files[0];
      if (!file && !v.url.trim()) { S.ui.err = 'Cole o link do pin ou escolha a imagem.'; return render(); }
      let row;
      if (file) {
        const path = await upload('refs', file);
        row = await db(sb.from('refs').insert({ brand: v.brand, note: v.note, pin_url: v.url.trim(), image_path: path }).select().single());
      } else {
        const { data, error } = await sb.functions.invoke('pin-import', { body: { url: v.url.trim(), brand: v.brand, note: v.note } });
        if (error || !data?.ref) {
          row = await db(sb.from('refs').insert({ brand: v.brand, note: v.note, pin_url: v.url.trim() }).select().single());
          toast('Salvei o link', 'não consegui puxar a imagem: anexe ela abrindo o pin', 'x');
        } else row = data.ref;
      }
      S.d.refs.unshift(row);
      S.ui.sheet = null; render();
      return toast('Referência salva!', `+${PTS.ref} pts`, 'check');
    }
    if (kind === 'ref-edit') {
      await db(sb.from('refs').update({ note: v.note, brand: v.brand }).eq('id', id));
      Object.assign(S.d.refs.find((x) => x.id === id), { note: v.note, brand: v.brand });
      return closeSheet();
    }
    if (kind === 'subject') {
      const data = { name: v.name, short: v.short.toUpperCase(), semester: v.semester };
      if (id) {
        await db(sb.from('subjects').update(data).eq('id', id));
        Object.assign(S.d.subjects.find((x) => x.id === id), data);
      } else {
        data.position = S.d.subjects.length;
        const row = await db(sb.from('subjects').insert(data).select().single());
        S.d.subjects.push(row); S.ui.sem = row.semester; S.ui.open = row.id;
      }
      return closeSheet();
    }
    if (kind === 'item-new') {
      const files = [...f.files.files];
      const base = { subject_id: id, kind: v.kind, bimester: v.bimester, is_public: false };
      if (!files.length && !v.link.trim()) { S.ui.err = 'Escolha um arquivo ou cole um link.'; return render(); }
      const rows = [];
      if (!files.length) rows.push({ ...base, title: v.title || 'Link', link: v.link.trim() });
      for (const [n, file] of files.entries()) {
        if (btn) btn.textContent = `Enviando ${n + 1} de ${files.length}…`;
        const path = await upload('faculdade', file);
        rows.push({ ...base, title: files.length === 1 && v.title ? v.title : file.name.replace(/\.[^.]+$/, ''), file_path: path, file_size: file.size, link: v.link.trim() });
      }
      const saved = await db(sb.from('items').insert(rows).select());
      S.d.items.push(...saved);
      S.ui.sheet = null; render();
      return toast(`${saved.length} ${saved.length === 1 ? 'item guardado' : 'itens guardados'}!`, 'menos coisa no PC', 'check');
    }
    if (kind === 'item') {
      const data = { title: v.title, kind: v.kind, bimester: v.bimester };
      await db(sb.from('items').update(data).eq('id', id));
      Object.assign(S.d.items.find((x) => x.id === id), data);
      return closeSheet();
    }
  } catch (err) {
    S.ui.err = err.message || 'Algo deu errado.';
    if (S.ui.sheet) render();
  } finally {
    if (btn && document.body.contains(btn)) { btn.disabled = false; }
  }
}

Fin.init({ sb, S, esc, ic, toast, render, confirmTwice, uid, today, parse, dLong });
Cp.init({ sb, S, esc, ic, toast, render, confirmTwice, uid, today, parse, dLong });
Kc.init({ sb, S, esc, ic, toast, render, confirmTwice, today });
Tb.init({ sb, S, esc, ic, toast, render, uid, today, parse, iso, addDays, dLong, dShort, db, loadKey, postCard: (p) => postCard(p), brandOk: (x) => brandOk(x), normBrand, marcarPostado,
  BRANDS, BRAND_LIST, MESES, SUPABASE_URL, SUPABASE_KEY });

$app.addEventListener('click', (e) => {
  if (route() === 'provas' || !S.session) return;
  const el = e.target.closest('[data-act]');
  if (el) act(el, e);
});
$app.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  submit(f);
});

/* ---------- início ---------- */
window.addEventListener('hashchange', () => { S.ui.sheet = null; render(); window.scrollTo(0, 0); });

// o Supabase pede pra não chamar o banco direto dentro desse aviso (pode travar): por isso o setTimeout
sb.auth.onAuthStateChange((_ev, session) => {
  setTimeout(async () => {
    const had = !!S.session;
    S.session = session;
    if (session && !had) {
      try { await Promise.all([load().then(() => Tb.load()), Fin.load().then(() => Cp.load()), Kc.load()]); } catch (e) { $app.innerHTML = `<div class="empty">Não consegui carregar: ${esc(e.message)}</div>`; return; }
    }
    render();
  }, 0);
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
