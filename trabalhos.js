// TRABALHOS (extras): feed de prévia, calendário do mês, legendas pra postar,
// "Em alta" (virais que a Claude Code encontra) e a ponte com a Claude Code.

let C; // funções e dados do app
const IG_MAX = 2200; // limite de caracteres da legenda no Instagram

export function init(ctx) {
  C = ctx;
  document.addEventListener('change', (e) => {
    if (e.target.matches?.('[data-post-media]')) subirArtes(e.target);
  });
}

export async function load() {
  const { data, error } = await C.sb.from('trends').select('*').order('created_at', { ascending: false });
  C.S.d.trends = error ? [] : data.map((t) => ({ ...t, brand: C.normBrand(t.brand) }));
  const [gd, sn, rv] = await Promise.all([
    C.sb.from('brand_guides').select('*'),
    C.sb.from('snippets').select('*').order('created_at'),
    C.sb.from('reviews').select('*').order('week_start', { ascending: false }).limit(30)
  ]);
  C.S.d.guides = gd.error ? [] : gd.data.map((x) => ({ ...x, brand: C.normBrand(x.brand) }));
  C.S.d.snippets = sn.error ? [] : sn.data.map((x) => ({ ...x, brand: C.normBrand(x.brand) }));
  C.S.d.reviews = rv.error ? [] : rv.data.map((x) => ({ ...x, brand: C.normBrand(x.brand) }));
}

/* ---------- utilidades ---------- */
const esc = (s) => C.esc(s);
const ic = (...a) => C.ic(...a);
export const mediaUrl = (path) => (path ? C.sb.storage.from('refs').getPublicUrl(path).data.publicUrl : '');
const media = (p) => (Array.isArray(p.media) ? p.media : []);
const ordemFeed = (a, b) => (b.date + (b.post_time || '')).localeCompare(a.date + (a.post_time || '')) || String(b.created_at).localeCompare(String(a.created_at));
const iniciais = (b) => b.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const HANDLE = { 'IPHONE CAPIXABA': 'iphonecapixaba', 'Sol de Celine': 'soldeceline', 'SHEIN mamãe': 'shein mamãe' };
const nfmt = (n) => (n == null || n === '' ? '' : Number(n) >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : Number(n) >= 1e3 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : String(n));
const dm = (s) => { const d = C.parse(s); return `${d.getDate()}/${d.getMonth() + 1}`; };

function comprimir(file, max = 1440) {
  return createImageBitmap(file).then((bmp) => {
    const k = Math.min(1, max / bmp.width);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok) => c.toBlob((b) => ok(b || file), 'image/jpeg', 0.86));
  }).catch(() => file);
}

/* ---------- Posts > subabas ---------- */
export function subTabs() {
  const v = C.S.ui.pv || 'semana';
  const b = (k, l) => `<button class="${v === k ? 'on' : ''}" data-act="tb-pv" data-v="${k}">${l}</button>`;
  return `<div class="seg mini">${b('semana', 'Semana')}${b('mes', 'Mês')}${b('legendas', 'Legendas')}</div>`;
}

/* ---------- calendário do mês ---------- */
export function mes() {
  const S = C.S;
  const off = S.ui.mes || 0;
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + off, 1);
  const y = first.getFullYear(), m = first.getMonth();
  const dias = new Date(y, m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // semana começa na segunda
  const pref = `${y}-${String(m + 1).padStart(2, '0')}`;
  const posts = S.d.posts.filter((p) => p.date.startsWith(pref) && C.brandOk(p));
  const t0 = C.today();
  const sel = S.ui.dia && S.ui.dia.startsWith(pref) ? S.ui.dia : (t0.startsWith(pref) ? t0 : `${pref}-01`);
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= dias; d++) {
    const ds = `${pref}-${String(d).padStart(2, '0')}`;
    const ps = posts.filter((p) => p.date === ds);
    const dots = ps.slice(0, 4).map((p) => `<i style="${p.stage === 3 ? `background:${C.BRANDS[p.brand] || '#555'}` : `box-shadow:inset 0 0 0 1.5px ${C.BRANDS[p.brand] || '#555'}`}"></i>`).join('');
    cells.push(`<button class="cd ${ds === t0 ? 'hoje' : ''} ${ds === sel ? 'sel' : ''}" data-act="tb-dia" data-v="${ds}" aria-label="${d}${ps.length ? `, ${ps.length} post${ps.length > 1 ? 's' : ''}` : ''}">${d}<span class="dots">${dots}</span></button>`);
  }
  const doDia = S.d.posts.filter((p) => p.date === sel && C.brandOk(p));
  const postados = posts.filter((p) => p.stage === 3).length;
  const porMarca = C.BRAND_LIST.map((b) => [b, posts.filter((p) => p.brand === b).length]).filter(([, n]) => n);
  return `
    <div class="week">
      <button class="icon-btn" data-act="tb-mes" data-v="-1" aria-label="Mês anterior">${ic('left', 20)}</button>
      <span style="font-weight:600;font-size:14px">${C.MESES[m]} ${y !== now.getFullYear() ? y : ''}</span>
      <button class="icon-btn" data-act="tb-mes" data-v="1" aria-label="Próximo mês">${ic('right', 20)}</button>
    </div>
    <div class="card stack" style="gap:12px">
      <div class="mcal"><b>seg</b><b>ter</b><b>qua</b><b>qui</b><b>sex</b><b>sáb</b><b>dom</b>${cells.join('')}</div>
      <div class="legend" style="margin:0">
        <span><i class="ldot" style="background:var(--ink)"></i>postado</span><span><i class="ldot" style="box-shadow:inset 0 0 0 1.5px var(--ink)"></i>planejado</span>
        ${porMarca.map(([b, n]) => `<span><i class="ldot" style="background:${C.BRANDS[b]}"></i>${esc(b)} ${n}</span>`).join('')}
      </div>
      <div class="small muted">${posts.length} ${posts.length === 1 ? 'post' : 'posts'} no mês · ${postados} postados</div>
    </div>
    <p class="label" style="margin:20px 0 10px">${C.dLong(sel)}</p>
    <div class="stack">
      ${doDia.map(C.postCard).join('') || '<div class="empty" style="padding:10px">Nada marcado nesse dia.</div>'}
      <button class="add-dashed" data-act="tb-novo" data-v="${sel}">${ic('plus', 18)}Post em ${dm(sel)}</button>
    </div>`;
}

/* ---------- legendas pra ir postando ---------- */
export function legendas() {
  const S = C.S;
  const t0 = C.today();
  const lista = S.d.posts.filter((p) => p.stage < 3 && C.brandOk(p)).sort((a, b) => (a.date + (a.post_time || '')).localeCompare(b.date + (b.post_time || '')));
  const feitas = S.d.posts.filter((p) => p.stage === 3 && p.caption && C.brandOk(p)).sort(ordemFeed).slice(0, 10);
  const card = (p) => {
    const tags = (p.caption.match(/#[\wÀ-ú]+/g) || []).length;
    const atras = p.date < t0 && p.stage < 3;
    return `<div class="card stack cap-card" style="gap:10px">
      <div class="row-between" style="align-items:flex-start;gap:10px">
        <button class="linkish" style="color:var(--ink);min-width:0" data-act="sheet" data-type="post" data-id="${p.id}">
          <div class="brand" style="color:${C.BRANDS[p.brand] || '#555'}">${esc(p.brand)} · ${C.dShort(p.date)}${p.post_time ? ` · ${esc(p.post_time)}` : ''}${atras ? ' · <span class="neg">atrasado</span>' : ''}</div>
          <div style="font-size:15px;font-weight:600;margin-top:4px">${esc(p.title)}</div>
        </button>
        ${media(p)[0] ? `<img class="cap-thumb" src="${esc(mediaUrl(media(p)[0]))}" alt="">` : ''}
      </div>
      ${p.caption ? `<div class="caption">${esc(p.caption)}</div>
      <div class="small muted">${p.caption.length} de ${IG_MAX} caracteres · ${tags} hashtag${tags === 1 ? '' : 's'}</div>
      <div class="actions"><button class="btn" data-act="tb-copiar" data-id="${p.id}">Copiar legenda</button>
      ${p.stage < 3 ? `<button class="btn ghost" data-act="tb-postei" data-id="${p.id}">${ic('check', 16)} Postei</button>` : ''}</div>`
      : `<button class="add-dashed" data-act="sheet" data-type="post" data-id="${p.id}">${ic('edit', 16)}Escrever legenda</button>`}
    </div>`;
  };
  return `<div class="stack">
    <p class="small muted" style="margin:0 2px;line-height:1.5">Na hora de postar: copie a legenda, cole no Instagram e toque em “Postei”.</p>
    <div class="actions">
      <button class="pill-btn" data-act="tb-agenda">${ic('clock', 14)}Lembretes na agenda</button>
      <button class="pill-btn" data-act="sheet" data-type="tb-snips">${ic('edit', 14)}Blocos prontos (${(S.d.snippets || []).filter((x) => C.brandOk(x) || !x.brand).length})</button>
    </div>
    ${lista.map(card).join('') || '<div class="empty">Nenhum post esperando legenda.</div>'}
    ${feitas.length ? `<details class="card"><summary class="row-between" style="cursor:pointer"><span style="font-weight:600">Já postadas</span><span class="small muted">${feitas.length}</span></summary>
      <div class="stack" style="margin-top:12px">${feitas.map(card).join('')}</div></details>` : ''}
  </div>`;
}

/* ---------- feed de prévia (igual o grid do Instagram) ---------- */
export function feed() {
  const S = C.S;
  const brand = C.BRAND_LIST.includes(S.ui.brand) ? S.ui.brand : (S.ui.feedBrand || C.BRAND_LIST[0]);
  S.ui.feedBrand = brand;
  const posts = S.d.posts.filter((p) => p.brand === brand && p.kind !== 'Story').sort(ordemFeed);
  const postados = posts.filter((p) => p.stage === 3).length;
  const cor = C.BRANDS[brand] || '#555';
  const capa = posts.find((p) => p.stage === 3 && media(p)[0]) || posts.find((p) => media(p)[0]);
  const chips = `<div class="chips" style="margin-bottom:14px">${C.BRAND_LIST.map((b) =>
    `<button class="chip ${brand === b ? 'on' : ''}" data-act="brand" data-v="${esc(b)}">${esc(b)}</button>`).join('')}</div>`;
  const troca = S.ui.troca;
  const t0 = C.today();
  const ate = C.iso(C.addDays(new Date(), 13));
  const stories = S.d.posts.filter((p) => p.brand === brand && p.kind === 'Story' && p.date >= t0 && p.date <= ate)
    .sort((a, b) => (a.date + (a.post_time || '')).localeCompare(b.date + (b.post_time || '')));
  const diasSt = [...new Set(stories.map((p) => p.date))];
  const tile = (p) => {
    const img = media(p)[0];
    const kindIc = p.kind === 'Carrossel' ? '<span class="ig-k" aria-label="carrossel"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><rect x="7" y="3" width="14" height="14" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12" stroke="#fff" stroke-width="2" fill="none"/></svg></span>'
      : p.kind === 'Reels' ? '<span class="ig-k" aria-label="reels"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg></span>' : '';
    return `<button class="ig ${troca && S.ui.trocaSel === p.id ? 'sel' : ''} ${p.stage < 3 ? 'plan' : ''}" data-act="tb-tile" data-id="${p.id}" aria-label="${esc(p.title)}">
      ${img ? `<img src="${esc(mediaUrl(img))}" alt="" loading="lazy">` : `<div class="ig-ph" style="background:${cor}14;color:${cor}"><span>${esc(p.title)}</span></div>`}
      ${kindIc}${p.stage < 3 ? `<span class="ig-when">${C.dShort(p.date)}</span>` : Number(p.stats?.alcance) ? `<span class="ig-st"><svg width="11" height="11" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg>${nfmt(p.stats.alcance)}</span>` : ''}
    </button>`;
  };
  return `${chips}
    <div class="igp">
      <div class="igp-top">
        <div class="igp-av ${diasSt.length ? 'ring' : ''}" style="border-color:${cor}" ${diasSt.length ? `role="button" data-act="tb-story" data-v="${diasSt[0]}" aria-label="Ver stories"` : ''}>${capa ? `<img src="${esc(mediaUrl(media(capa)[0]))}" alt="">` : `<span style="background:${cor}">${iniciais(brand)}</span>`}</div>
        <div class="igp-n"><div><b>${postados}</b><span>posts</span></div><div><b>${posts.length - postados}</b><span>planejados</span></div></div>
      </div>
      <div class="igp-h">@${esc(HANDLE[brand] || brand.toLowerCase().replace(/\s+/g, ''))}</div>
      <div class="hl">
        ${diasSt.map((d) => { const f = stories.find((p) => p.date === d && media(p)[0]); return `<button class="hl-i" data-act="tb-story" data-v="${d}"><span class="hl-c" style="border-color:${cor}">${f ? `<img src="${esc(mediaUrl(media(f)[0]))}" alt="">` : `<b style="color:${cor}">${C.parse(d).getDate()}</b>`}</span><span class="hl-l">${d === t0 ? 'hoje' : C.dShort(d)}</span></button>`; }).join('')}
        <button class="hl-i" data-act="tb-novo" data-v="" data-kind="Story"><span class="hl-c add">${ic('plus', 20)}</span><span class="hl-l">story</span></button>
      </div>
    </div>
    ${estrategia(brand)}
    ${melhorHorario(brand)}
    <div class="row-between" style="margin:12px 2px 8px">
      <span class="small muted">${troca ? (S.ui.trocaSel ? 'Agora toque no post pra trocar de lugar' : 'Toque no primeiro post') : 'Os planejados mostram o dia no canto'}</span>
      <button class="pill-btn ${troca ? 'dark' : ''}" data-act="tb-troca">${troca ? 'Pronto' : 'Trocar ordem'}</button>
    </div>
    ${posts.length ? `<div class="iggrid">${posts.map(tile).join('')}</div>` : '<div class="empty">Ainda não tem post dessa marca. Coloque os que já estão no ar e os planejados pra ver como fica.</div>'}
    <div class="stack" style="margin-top:14px">
      <button class="add-dashed" data-act="tb-novo" data-v="">${ic('plus', 18)}Post no feed</button>
      <p class="small muted" style="margin:0 2px;line-height:1.5">Dica: coloque também os últimos posts que já estão no ar (marque “Já foi postado”), aí a prévia fica igual ao perfil de verdade.</p>
    </div>`;
}

/* ---------- Em alta: virais pra dar ideia ---------- */
export function alta() {
  const S = C.S;
  const lista = (S.d.trends || []).filter((t) => t.status !== 'descartada' && (S.ui.brand === 'Todos' || !t.brand || t.brand === S.ui.brand));
  const card = (t) => `<div class="card stack trend ${t.status === 'usada' ? 'usada' : ''}" style="gap:8px">
    <div class="row-between" style="gap:10px;align-items:flex-start">
      <div class="small muted" style="min-width:0">${[t.account ? `@${esc(t.account.replace(/^@/, ''))}` : '', t.format, t.niche].filter(Boolean).join(' · ')}</div>
      ${t.views ? `<span class="tagv">${nfmt(t.views)} views${t.followers ? ` · ${(t.views / t.followers).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}x` : ''}</span>` : ''}
    </div>
    ${t.hook ? `<div style="font-size:15px;font-weight:600;line-height:1.35">“${esc(t.hook)}”</div>` : ''}
    ${t.why ? `<div class="small" style="line-height:1.5"><b>Por que funcionou:</b> ${esc(t.why)}</div>` : ''}
    ${t.idea ? `<div class="idea"><b>Ideia pra ${esc(t.brand || 'você')}:</b> ${esc(t.idea)}</div>` : ''}
    <div class="actions">
      ${t.url ? `<a class="btn ghost" href="${esc(t.url)}" target="_blank" rel="noopener">Abrir</a>` : ''}
      ${t.status === 'usada' ? '<span class="small muted" style="align-self:center">virou post</span>' : `<button class="btn" data-act="tb-virar" data-id="${t.id}">Virar post</button>`}
      <button class="btn danger" data-act="tb-trend-del" data-id="${t.id}">Descartar</button>
    </div>
  </div>`;
  return `<div class="stack">
    <div class="card stack" style="gap:10px">
      <div style="font-weight:600;font-size:15px">O que está bombando</div>
      <div class="small muted" style="line-height:1.5">A Claude Code procura os reels que estão indo muito melhor do que o normal no seu nicho e salva aqui, com o gancho, o porquê e uma ideia pra sua marca.</div>
      <div class="actions"><button class="btn" data-act="sheet" data-type="tb-claude">Pedir pra Claude</button><button class="btn ghost" data-act="sheet" data-type="tb-trend-new">+ Salvar um viral</button></div>
    </div>
    ${lista.map(card).join('') || '<div class="empty">Nada aqui ainda.</div>'}
    <details class="card"><summary class="row-between" style="cursor:pointer"><span style="font-weight:600">Conectar ao Instagram</span><span class="small muted">depois</span></summary>
      <div class="small" style="line-height:1.6;margin-top:10px">
        Hoje a Claude Code pesquisa na internet. Pra ler direto do Instagram, cada perfil precisa ser <b>conta profissional</b> ligada a uma <b>página do Facebook</b>, e a gente cria um app no Meta for Developers. Aí dá pra:
        <ul style="margin:8px 0 0;padding-left:18px"><li>ver os posts que estão em alta numa hashtag (até 30 hashtags por semana);</li><li>puxar o alcance e os salvamentos dos seus próprios posts pro feed daqui.</li></ul>
        Quando quiser, é só falar com a Claude que a gente faz junto.
      </div>
    </details>
  </div>`;
}

/* ---------- sheets ---------- */
export function sheet(sh) {
  const S = C.S;
  if (sh.type === 'tb-claude') {
    if (!S.key) C.loadKey();
    const pedido = (txt) => `<button class="opt" data-act="copy" data-v="${esc(txt)}"><span>${esc(txt)}</span>${ic('link', 16)}</button>`;
    return `<h2>Claude Code</h2>
      <p class="small muted" style="margin:0;line-height:1.5">A Claude Code do seu PC já sabe entrar aqui. Ela lê suas referências e seus posts, e monta o calendário direto no sistema. Abra outra conversa e peça, por exemplo:</p>
      <div class="opts">
        ${pedido('Monta o calendário da semana que vem da Sol de Celine usando minhas referências do meu sistema')}
        ${pedido('Escreve as legendas dos posts dessa semana no meu sistema')}
        ${pedido('Procura o que está viralizando no nicho de óculos de sol e salva no Em alta do meu sistema')}
      </div>
      <p class="small muted" style="margin:0;line-height:1.5">Toque num pedido pra copiar. Os posts que ela criar aparecem em Posts, no Mês e no Feed, com as referências ligadas.</p>
      <div class="card stack" style="gap:8px;background:#F7F7F4">
        <div style="font-weight:600;font-size:14px">Primeira vez</div>
        <div class="small muted" style="line-height:1.5">A Claude vai pedir a sua chave uma única vez. Copie e cole na conversa dela. Não mande pra mais ninguém.</div>
        <button class="btn ghost" data-act="copy" data-v="${esc(S.key || '')}" ${S.key ? '' : 'disabled'}>${S.key ? 'Copiar chave' : 'Carregando…'}</button>
      </div>
      <details><summary class="linkish">Usar em outro lugar (claude.ai, outro PC)</summary>
        <div class="stack" style="margin-top:10px">
          <p class="small muted" style="margin:0;line-height:1.5">Copie as instruções e cole no começo da conversa. Elas levam a sua chave: não mande pra outras pessoas.</p>
          <button class="btn ghost" data-act="copy" data-v="${esc(instrucoes())}" ${S.key ? '' : 'disabled'}>${S.key ? 'Copiar instruções' : 'Carregando…'}</button>
        </div></details>`;
  }
  if (sh.type === 'tb-guide') {
    const g = (S.d.guides || []).find((x) => x.brand === sh.brand) || {};
    return `<h2>Estratégia · ${esc(sh.brand)}</h2>
      <p class="small muted" style="margin:0;line-height:1.5">A Claude Code lê isso antes de planejar qualquer post dessa marca. Pode escrever do seu jeito.</p>
      <form class="stack" data-form="tb-guide" data-id="${esc(sh.brand)}">
        ${GUIA.map(([k, l, ph]) => `<label class="field">${l}<textarea name="${k}" placeholder="${esc(ph)}" style="min-height:${k === 'notas' || k === 'pilares' || k === 'regras' ? 110 : 70}px">${esc(g[k] || '')}</textarea></label>`).join('')}
        <button class="btn full">Salvar</button></form>`;
  }
  if (sh.type === 'tb-snips') {
    const lista = (S.d.snippets || []).filter((x) => S.ui.brand === 'Todos' || !x.brand || x.brand === S.ui.brand);
    return `<h2>Blocos prontos</h2>
      <p class="small muted" style="margin:0;line-height:1.5">Hashtags e frases que você usa sempre. Dentro do post, um toque cola o bloco no fim da legenda.</p>
      ${lista.map((x) => `<div class="card stack" style="gap:6px;padding:12px 14px">
        <div class="row-between"><span style="font-weight:600;font-size:14px">${esc(x.label)}</span><span class="brand" style="color:${C.BRANDS[x.brand] || '#555'}">${esc(x.brand || 'todas')}</span></div>
        <div class="small" style="white-space:pre-wrap;line-height:1.45;color:var(--mute)">${esc(x.body)}</div>
        <button class="linkish neg" data-act="tb-snip-del" data-id="${x.id}">Apagar</button></div>`).join('') || '<div class="empty" style="padding:8px">Nenhum bloco ainda.</div>'}
      <form class="stack" data-form="tb-snip">
        <div class="two"><label class="field">Nome<input name="label" required placeholder="ex.: hashtags verão"></label>
        <label class="field">Marca<select name="brand"><option value="">Todas</option>${C.BRAND_LIST.map((b) => `<option ${S.ui.brand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label></div>
        <label class="field">Texto<textarea name="body" required placeholder="#soldeceline #oculosdesol ..." style="min-height:90px"></textarea></label>
        <button class="btn full">Salvar bloco</button></form>`;
  }
  if (sh.type === 'tb-trend-new') {
    return `<h2>Salvar um viral</h2><form class="stack" data-form="tb-trend">
      <label class="field">Link do reel ou post<input name="url" inputmode="url" placeholder="https://instagram.com/reel/..."></label>
      <div class="two"><label class="field">Perfil<input name="account" placeholder="@perfil"></label>
      <label class="field">Views<input name="views" inputmode="numeric" placeholder="ex.: 850000"></label></div>
      <label class="field">Gancho (a primeira frase ou o texto da tela)<input name="hook"></label>
      <label class="field">Por que funcionou<textarea name="why" style="min-height:70px"></textarea></label>
      <label class="field">Ideia pra mim<textarea name="idea" style="min-height:70px"></textarea></label>
      <label class="field">Marca<select name="brand"><option value="">Qualquer uma</option>${C.BRAND_LIST.map((b) => `<option ${S.ui.brand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
      <button class="btn full">Salvar</button></form>`;
  }
  return '';
}

function instrucoes() {
  const S = C.S;
  return `Você pode ler e escrever no meu sistema de posts (Supabase) com estas chamadas HTTP:
URL base: ${C.SUPABASE_URL}/rest/v1/rpc/
Cabeçalhos: apikey: ${C.SUPABASE_KEY} e Content-Type: application/json
- POST claude_ler com {"k":"${S.key}"} devolve minhas marcas, referências (com link da imagem e o que eu gostei), posts dos últimos 60 dias e os virais salvos.
- POST claude_salvar_posts com {"k":"${S.key}","itens":[{"marca":"Sol de Celine","titulo":"...","formato":"Post único|Carrossel|Story|Reels","dia":"AAAA-MM-DD","horario":"19:00","legenda":"...","prompt":"...","observacoes":"...","referencias":["id da referência"]}]} cria posts (mande "id" pra editar um que já existe).
- POST claude_salvar_ideias com {"k":"${S.key}","itens":[{"marca":"...","nicho":"...","link":"...","conta":"...","views":123,"seguidores":456,"formato":"Reels","gancho":"...","por_que":"...","ideia":"..."}]} salva virais na aba Em alta.
Sempre leia as referências antes de planejar: referência salva = é pra seguir igual.`;
}

/* ---------- ações ---------- */
export async function act(el, a, id) {
  const S = C.S;
  if (a === 'tb-pv') { S.ui.pv = el.dataset.v; return C.render(); }
  if (a === 'tb-mes') { S.ui.mes = (S.ui.mes || 0) + Number(el.dataset.v); S.ui.dia = null; return C.render(); }
  if (a === 'tb-dia') { S.ui.dia = el.dataset.v; return C.render(); }
  if (a === 'tb-novo') { S.ui.err = ''; S.ui.sheet = { type: 'post-new', date: el.dataset.v || C.today(), brand: S.ui.tab === 'feed' ? S.ui.feedBrand : null, kind: el.dataset.kind || null }; return C.render(); }
  if (a === 'tb-troca') { S.ui.troca = !S.ui.troca; S.ui.trocaSel = null; return C.render(); }
  if (a === 'tb-tile') {
    if (!S.ui.troca) { S.ui.err = ''; S.ui.sheet = { type: 'post', id }; return C.render(); }
    if (!S.ui.trocaSel || S.ui.trocaSel === id) { S.ui.trocaSel = S.ui.trocaSel === id ? null : id; return C.render(); }
    const p1 = S.d.posts.find((x) => x.id === S.ui.trocaSel), p2 = S.d.posts.find((x) => x.id === id);
    [p1.date, p2.date] = [p2.date, p1.date];
    [p1.post_time, p2.post_time] = [p2.post_time || '', p1.post_time || ''];
    S.ui.trocaSel = null; C.render();
    await Promise.all([p1, p2].map((p) => C.db(C.sb.from('posts').update({ date: p.date, post_time: p.post_time }).eq('id', p.id))));
    return C.toast('Trocados', `${p1.title} agora é ${C.dShort(p1.date)}`, 'check');
  }
  if (a === 'tb-copiar') {
    const p = S.d.posts.find((x) => x.id === id);
    try { await navigator.clipboard.writeText(p.caption || ''); C.toast('Legenda copiada!', 'é só colar no Instagram', 'check'); }
    catch { C.toast('Não consegui copiar', 'segure o texto e copie', 'x'); }
    return;
  }
  if (a === 'tb-postei') return C.marcarPostado(id);
  if (a === 'tb-media-del' || a === 'tb-media-capa') {
    const p = S.d.posts.find((x) => x.id === id);
    const i = Number(el.dataset.i);
    const list = [...media(p)];
    const [path] = list.splice(i, 1);
    if (a === 'tb-media-capa') list.unshift(path);
    p.media = list; C.render();
    await C.db(C.sb.from('posts').update({ media: list }).eq('id', id));
    if (a === 'tb-media-del') await C.sb.storage.from('refs').remove([path]);
    return;
  }
  if (a === 'tb-virar') {
    const t = S.d.trends.find((x) => x.id === id);
    const brand = t.brand || (C.BRAND_LIST.includes(S.ui.brand) ? S.ui.brand : C.BRAND_LIST[0]);
    const row = await C.db(C.sb.from('posts').insert({
      brand, title: (t.idea || t.hook || 'Ideia de viral').slice(0, 80), kind: t.format === 'Carrossel' ? 'Carrossel' : 'Reels', date: C.today(),
      notes: [t.url && `Viral: ${t.url}`, t.hook && `Gancho: ${t.hook}`, t.why && `Por que funcionou: ${t.why}`, t.idea && `Ideia: ${t.idea}`].filter(Boolean).join('\n')
    }).select().single());
    row.brand = C.normBrand(row.brand);
    S.d.posts.push(row);
    t.status = 'usada';
    await C.db(C.sb.from('trends').update({ status: 'usada' }).eq('id', id));
    S.ui.sheet = { type: 'post', id: row.id }; C.render();
    return C.toast('Virou post!', 'escolha o dia e escreva a legenda', 'check');
  }
  if (a === 'tb-snip') {
    const x = S.d.snippets.find((y) => y.id === id);
    const ta = document.querySelector('[data-form="post"] textarea[name="caption"]');
    if (!x || !ta) return;
    ta.value = ta.value.trim() ? `${ta.value.replace(/\s+$/, '')}\n\n${x.body}` : x.body;
    ta.focus();
    return C.toast('Bloco colado', 'lembre de salvar o post', 'check');
  }
  if (a === 'tb-snip-del') {
    S.d.snippets = S.d.snippets.filter((x) => x.id !== id); C.render();
    return C.db(C.sb.from('snippets').delete().eq('id', id));
  }
  if (a === 'tb-agenda') return agenda(el.dataset.todos === '1');
  if (a === 'tb-story') {
    const brand = S.ui.feedBrand;
    const ids = S.d.posts.filter((p) => p.brand === brand && p.kind === 'Story' && p.date >= C.today())
      .sort((x, y) => (x.date + (x.post_time || '')).localeCompare(y.date + (y.post_time || ''))).map((p) => p.id);
    const i = Math.max(0, ids.findIndex((pid) => S.d.posts.find((p) => p.id === pid).date === el.dataset.v));
    S.ui.sheet = { type: 'tb-story', ids, i }; return C.render();
  }
  if (a === 'tb-story-nav') {
    const sh = S.ui.sheet;
    const i = sh.i + Number(el.dataset.v);
    if (i < 0 || i >= sh.ids.length) { S.ui.sheet = null; return C.render(); }
    sh.i = i; return C.render();
  }
  if (a === 'tb-story-close') { S.ui.sheet = null; return C.render(); }
  if (a === 'tb-revisao') {
    try { await navigator.clipboard.writeText(el.dataset.v); C.toast('Pedido copiado!', 'cole numa conversa da Claude Code', 'check'); } catch { /* sem permissão */ }
    return;
  }
  if (a === 'tb-trend-del') {
    S.d.trends = S.d.trends.filter((x) => x.id !== id); C.render();
    return C.db(C.sb.from('trends').delete().eq('id', id));
  }
}

export async function submit(f, v) {
  const S = C.S;
  if (f.dataset.form === 'tb-guide') {
    const brand = f.dataset.id;
    const data = { brand, updated_at: new Date().toISOString() };
    GUIA.forEach(([k]) => { data[k] = String(v[k] || '').trim(); });
    const row = await C.db(C.sb.from('brand_guides').upsert(data, { onConflict: 'user_id,brand' }).select().single());
    row.brand = C.normBrand(row.brand);
    S.d.guides = [...(S.d.guides || []).filter((x) => x.brand !== row.brand), row];
    S.ui.sheet = null; S.ui.guiaAberta = row.brand; C.render();
    return C.toast('Estratégia salva', '', 'check');
  }
  if (f.dataset.form === 'tb-snip') {
    const row = await C.db(C.sb.from('snippets').insert({ label: v.label.trim(), brand: v.brand, body: v.body.trim() }).select().single());
    row.brand = C.normBrand(row.brand);
    S.d.snippets.push(row); C.render();
    return C.toast('Bloco salvo!', '', 'check');
  }
  if (f.dataset.form === 'tb-trend') {
    if (!v.url.trim() && !v.hook.trim() && !v.idea.trim()) return C.toast('Coloque pelo menos o link ou a ideia', '', 'x');
    const row = await C.db(C.sb.from('trends').insert({
      url: v.url.trim(), account: v.account.trim().replace(/^@/, ''), views: Number(String(v.views).replace(/\D/g, '')) || null,
      hook: v.hook.trim(), why: v.why.trim(), idea: v.idea.trim(), brand: v.brand, source: 'manual'
    }).select().single());
    S.d.trends.unshift(row);
    S.ui.sheet = null; C.render();
    return C.toast('Viral salvo!', '', 'check');
  }
}

/* ---------- artes do post (aparecem no feed) ---------- */
export function mediaField(p) {
  const list = media(p);
  return `<div class="field">Artes${list.length > 1 ? ' (a primeira é a capa)' : ''}
    <div class="thumbs">${list.map((path, i) => `<div class="mthumb"><img src="${esc(mediaUrl(path))}" alt="">
      <button type="button" class="mx" data-act="tb-media-del" data-id="${p.id}" data-i="${i}" aria-label="Tirar arte">${ic('x', 12, '#fff', 3)}</button>
      ${i ? `<button type="button" class="mcapa" data-act="tb-media-capa" data-id="${p.id}" data-i="${i}">capa</button>` : ''}</div>`).join('')}
      <label class="ph addm" aria-label="Adicionar artes">${ic('plus', 18)}<input type="file" accept="image/*" multiple data-post-media="${p.id}" hidden></label>
    </div>
    <span class="small muted" style="font-weight:400" id="media-st"></span>
  </div>`;
}

export function preview(p) {
  const list = media(p);
  if (!list.length) return '';
  return `<div class="igprev ${list.length > 1 ? 'multi' : ''}">${list.map((path) => `<img src="${esc(mediaUrl(path))}" alt="">`).join('')}</div>
    ${list.length > 1 ? `<div class="small muted" style="text-align:center;margin-top:-6px">${list.length} imagens · arraste pro lado</div>` : ''}`;
}

async function subirArtes(input) {
  const S = C.S;
  const p = S.d.posts.find((x) => x.id === input.dataset.postMedia);
  const files = [...input.files];
  if (!p || !files.length) return;
  const st = document.getElementById('media-st');
  const novos = [];
  try {
    for (const [n, file] of files.entries()) {
      if (st) st.textContent = `Enviando ${n + 1} de ${files.length}…`;
      const blob = await comprimir(file);
      const path = `${C.uid()}/posts/${crypto.randomUUID()}.jpg`;
      const { error } = await C.sb.storage.from('refs').upload(path, blob, { contentType: 'image/jpeg' });
      if (error) throw error;
      novos.push(path);
    }
    p.media = [...media(p), ...novos];
    await C.db(C.sb.from('posts').update({ media: p.media }).eq('id', p.id));
    C.render();
  } catch (e) {
    if (st) st.textContent = '';
    C.toast('Não consegui subir a arte', e.message || '', 'x');
  }
}

/* ---------- quando posta melhor (por marca) ---------- */
const DIAS_L = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const STATS = [['alcance', 'Alcance'], ['curtidas', 'Curtidas'], ['comentarios', 'Comentários'], ['salvos', 'Salvos'], ['compartilhamentos', 'Compart.']];

function melhorHorario(brand) {
  const com = C.S.d.posts.filter((p) => p.brand === brand && p.stage === 3 && Number(p.stats?.alcance) > 0);
  const head = '<summary class="row-between" style="cursor:pointer"><span style="font-weight:600">Quando posta melhor</span><span class="small muted">' + com.length + ' com resultado</span></summary>';
  if (com.length < 3) {
    return `<details class="card" style="margin-top:12px">${head}<div class="small muted" style="line-height:1.5;margin-top:10px">Depois de postar, abra o post e anote o alcance (o Instagram mostra em “Ver insights”). Com 3 posts anotados eu calculo o melhor dia e horário da ${esc(brand)}.</div></details>`;
  }
  const media2 = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const grupo = (key) => {
    const g = {};
    com.forEach((p) => { const k = key(p); if (k != null) (g[k] ||= []).push(Number(p.stats.alcance)); });
    return Object.entries(g).map(([k, v]) => [k, media2(v), v.length]).sort((a, b) => b[1] - a[1]);
  };
  const dias = grupo((p) => C.parse(p.date).getDay());
  const horas = grupo((p) => (p.post_time ? Number(p.post_time.slice(0, 2)) : null));
  const max = Math.max(...dias.map((x) => x[1]), ...horas.map((x) => x[1]));
  const barras = (lista, lab) => lista.slice(0, 4).map(([k, v, n]) => `<div class="bar"><span>${lab(k)}</span><i><b style="width:${Math.max(4, (v / max) * 100)}%"></b></i><span>${nfmt(Math.round(v))}<small> · ${n}</small></span></div>`).join('');
  const top = [...com].sort((a, b) => b.stats.alcance - a.stats.alcance)[0];
  const salva = [...com].sort((a, b) => ((Number(b.stats.salvos) || 0) + (Number(b.stats.compartilhamentos) || 0)) - ((Number(a.stats.salvos) || 0) + (Number(a.stats.compartilhamentos) || 0)))[0];
  return `<details class="card" style="margin-top:12px" open>${head}
    <div class="stack" style="gap:12px;margin-top:12px">
      <div class="fmsg" style="margin:0">Melhor dia: <b>${DIAS_L[dias[0][0]]}</b>${horas.length ? ` · melhor horário: <b>${horas[0][0]}h</b>` : ''}</div>
      <div><div class="label" style="margin-bottom:6px">Alcance médio por dia</div>${barras(dias, (k) => DIAS_L[k].slice(0, 3))}</div>
      ${horas.length ? `<div><div class="label" style="margin-bottom:6px">Por horário</div>${barras(horas, (k) => `${k}h`)}</div>` : '<div class="small muted">Preencha o horário dos posts pra ver o melhor horário.</div>'}
      <div class="small" style="line-height:1.5">Maior alcance: <b>${esc(top.title)}</b> (${nfmt(top.stats.alcance)})${salva && (Number(salva.stats.salvos) || Number(salva.stats.compartilhamentos)) ? `<br>Mais salvo e compartilhado: <b>${esc(salva.title)}</b>` : ''}</div>
      <div class="small muted">O número pequeno é quantos posts entraram na média: com poucos posts, é só uma pista.</div>
    </div></details>`;
}

/* ---------- resultado do post (aparece no post já postado) ---------- */
export function statsField(p) {
  if (p.stage !== 3) return '';
  const st = p.stats || {};
  return `<div class="field">Resultado (olhe nos insights uns 3 dias depois)
    <div class="statgrid">${STATS.map(([k, l]) => `<label><span>${l}</span><input name="st_${k}" inputmode="numeric" value="${esc(st[k] ?? '')}"></label>`).join('')}</div></div>`;
}
export function readStats(v, p) {
  if (!('st_alcance' in v)) return null;
  const st = { ...(p.stats || {}) };
  STATS.forEach(([k]) => { const n = String(v['st_' + k] ?? '').replace(/\D/g, ''); if (n) st[k] = Number(n); else delete st[k]; });
  return st;
}

/* ---------- blocos prontos dentro do post ---------- */
export function snipChips(p) {
  const lista = (C.S.d.snippets || []).filter((x) => !x.brand || x.brand === p.brand);
  if (!lista.length) return '<span class="small muted" style="font-weight:400">Crie blocos de hashtags e frases em Posts > Legendas > Blocos prontos.</span>';
  return `<div class="chips" style="flex-wrap:wrap">${lista.map((x) => `<button type="button" class="chip" data-act="tb-snip" data-id="${x.id}">+ ${esc(x.label)}</button>`).join('')}</div>`;
}

/* ---------- revisão da semana ---------- */
export function revisao(w) {
  const S = C.S;
  const t0 = C.today();
  const posts = S.d.posts.filter((p) => p.date >= w.a && p.date <= w.b && C.brandOk(p));
  const revs = (S.d.reviews || []).filter((r) => r.week_start === w.a && C.brandOk(r));
  const domingo = new Date().getDay() === 0 || new Date().getDay() === 6;
  const postados = posts.filter((p) => p.stage === 3);
  if (!revs.length && !postados.length && !(w.a <= t0 && t0 <= w.b && domingo)) return '';
  const faltam = postados.filter((p) => !Number(p.stats?.alcance) && p.date < t0);
  const top = postados.filter((p) => Number(p.stats?.alcance)).sort((a, b) => b.stats.alcance - a.stats.alcance)[0];
  const ini = C.parse(w.a);
  const pedido = `Faz a revisão da semana de ${ini.getDate()}/${ini.getMonth() + 1} no meu sistema${S.ui.brand !== 'Todos' ? ` (só ${S.ui.brand})` : ''}: o que funcionou, o que não funcionou e já monta a próxima semana.`;
  return `<div class="card stack" style="gap:10px">
    <div class="row-between"><span style="font-size:15px;font-weight:600">Revisão da semana</span><span class="small muted">${postados.length} de ${posts.length} postados</span></div>
    ${top ? `<div class="small">Melhor da semana: <b>${esc(top.title)}</b> · ${nfmt(top.stats.alcance)} de alcance</div>` : ''}
    ${faltam.length ? `<div class="small muted">Anote o resultado pra revisão ficar boa:</div><div class="chips" style="flex-wrap:wrap">${faltam.map((p) => `<button class="chip" data-act="sheet" data-type="post" data-id="${p.id}">${esc(p.title)}</button>`).join('')}</div>` : ''}
    ${revs.map((r) => `<div class="caption" style="max-height:none">${revs.length > 1 || r.brand ? `<b style="color:${C.BRANDS[r.brand] || 'inherit'}">${esc(r.brand)}</b>\n` : ''}${esc(r.body)}</div>`).join('')}
    <button class="btn ${revs.length ? 'ghost' : ''}" data-act="tb-revisao" data-v="${esc(pedido)}">${revs.length ? 'Pedir outra revisão' : 'Pedir revisão pra Claude Code'}</button>
  </div>`;
}

/* ---------- stories: prévia em tela cheia ---------- */
export function storyViewer(sh) {
  const S = C.S;
  const p = S.d.posts.find((x) => x.id === sh.ids[sh.i]);
  if (!p) return '';
  const img = media(p)[0];
  const cor = C.BRANDS[p.brand] || '#555';
  return `<div class="story-wrap" role="dialog" aria-modal="true" aria-label="Prévia dos stories">
    <div class="story">
      <div class="st-bars">${sh.ids.map((_, i) => `<i class="${i < sh.i ? 'done' : i === sh.i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="st-top"><span class="st-av" style="background:${cor}">${iniciais(p.brand)}</span><b>${esc(HANDLE[p.brand] || p.brand)}</b><span>${C.dShort(p.date)}${p.post_time ? ` · ${esc(p.post_time)}` : ''}</span>
        <button class="st-x" data-act="tb-story-close" aria-label="Fechar">${ic('x', 22, '#fff', 2.4)}</button></div>
      ${img ? `<img src="${esc(mediaUrl(img))}" alt="">` : `<div class="st-ph" style="background:linear-gradient(160deg,${cor},#1A1A1A)"><b>${esc(p.title)}</b>${p.notes ? `<span>${esc(p.notes)}</span>` : ''}<small>sem arte ainda</small></div>`}
      <button class="st-nav l" data-act="tb-story-nav" data-v="-1" aria-label="Anterior"></button>
      <button class="st-nav r" data-act="tb-story-nav" data-v="1" aria-label="Próximo"></button>
      <button class="st-edit" data-act="sheet" data-type="post" data-id="${p.id}">Abrir o story</button>
    </div></div>`;
}

/* ---------- lembretes: arquivo de agenda (.ics) com alarme na hora de postar ---------- */
async function agenda(todos) {
  const S = C.S;
  const t0 = C.today();
  const app = location.href.split('#')[0] + '#/trabalhos';
  const chave = (p) => `${p.date} ${p.post_time || ''}`;
  const lista = S.d.posts.filter((p) => p.stage < 3 && p.date >= t0 && C.brandOk(p) && (todos || localStorage.getItem('agenda:' + p.id) !== chave(p)));
  if (!lista.length) return C.toast('Tudo já está na agenda', 'só entram posts novos ou que mudaram de dia', 'check');
  const e = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const dt = (d, t) => d.replace(/-/g, '') + 'T' + (t || '10:00').replace(':', '').padEnd(4, '0') + '00';
  const fold = (l) => { const c = [...l]; const out = []; for (let i = 0; i < c.length; i += 60) out.push((i ? ' ' : '') + c.slice(i, i + 60).join('')); return out.join('\r\n'); };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = lista.map((p) => [
    'BEGIN:VEVENT', `UID:${p.id}@meu-sistema`, `DTSTAMP:${stamp}`, `DTSTART:${dt(p.date, p.post_time)}`, 'DURATION:PT15M',
    `SUMMARY:${e(`Postar: ${p.title} (${p.brand})`)}`,
    `DESCRIPTION:${e(`${p.kind}${p.caption ? `\n\nLEGENDA:\n${p.caption}` : '\n\n(sem legenda ainda)'}\n\nAbrir no sistema: ${app}`)}`,
    `URL:${app}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(`Hora de postar: ${p.title}`)}`, 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT'
  ].map(fold).join('\r\n'));
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//meu-sistema//posts//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...ev, 'END:VCALENDAR'].join('\r\n');
  const w = window.open('', '_blank');
  try {
    const path = `${C.uid()}/agenda/${crypto.randomUUID()}.ics`;
    const { error } = await C.sb.storage.from('refs').upload(path, new Blob([ics], { type: 'text/calendar' }), { contentType: 'text/calendar' });
    if (error) throw error;
    const url = mediaUrl(path);
    if (w) w.location = url; else location.href = url;
    lista.forEach((p) => localStorage.setItem('agenda:' + p.id, chave(p)));
    C.toast(`${lista.length} ${lista.length === 1 ? 'lembrete' : 'lembretes'}`, 'toque em “Adicionar tudo” na agenda', 'check');
  } catch (err) {
    w?.close();
    C.toast('Não consegui criar os lembretes', err.message || '', 'x');
  }
}

/* ---------- estratégia de cada marca ---------- */
const GUIA = [
  ['objetivo', 'Objetivo', 'ex.: vender mais iPhone seminovo pelo direct'],
  ['publico', 'Público', 'quem compra, idade, cidade, o que procura'],
  ['tom', 'Tom de voz', 'como a marca fala: próximo, direto, divertido…'],
  ['pilares', 'Pilares de conteúdo', 'os temas que se repetem (um por linha)'],
  ['regras', 'Sempre / nunca', 'ex.: sempre preço no post; nunca travessão'],
  ['campanha', 'Campanha atual', 'nome, período, oferta, meta'],
  ['notas', 'Outras anotações', 'tudo o mais que a Claude precisa saber']
];

function estrategia(brand) {
  const g = (C.S.d.guides || []).find((x) => x.brand === brand);
  const cheios = g ? GUIA.filter(([k]) => g[k]) : [];
  const head = `<summary class="row-between" style="cursor:pointer"><span style="font-weight:600">Estratégia da marca</span><span class="small muted">${cheios.length ? `${cheios.length} de ${GUIA.length} partes` : 'vazia'}</span></summary>`;
  return `<details class="card" style="margin-top:12px" ${C.S.ui.guiaAberta === brand ? 'open' : ''}>${head}
    <div class="stack" style="gap:10px;margin-top:12px">
      ${cheios.map(([k, l]) => `<div><div class="label" style="margin-bottom:4px">${l}</div><div class="small" style="white-space:pre-wrap;line-height:1.5">${esc(g[k])}</div></div>`).join('') || '<div class="small muted" style="line-height:1.5">Objetivo, público, tom de voz, pilares e campanha atual. A Claude Code segue isso em todo post. Você escreve aqui ou pede pra ela preencher.</div>'}
      <button class="btn ghost" data-act="sheet" data-type="tb-guide" data-brand="${esc(brand)}">${cheios.length ? 'Editar' : 'Escrever a estratégia'}</button>
    </div></details>`;
}
