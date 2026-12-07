// COMPRAS: pastas por loja (e pastas dentro de pastas), produtos com foto e preço,
// carrinho organizado e uma carteira que usa os dados de Finanças pra dizer se vale a pena.
import * as Fin from './financas.js';

let C; // funções do app
let D = { folders: [], items: [] };
let falta = ''; // aviso se as tabelas ainda não existem
const ui = { tab: 'pastas', folder: null, q: '', sort: 'recentes', n: 1, card: null, total: '', ver: false };
const ocr = new Map(); // arquivo → promessa do preço lido no print

export function init(ctx) {
  C = ctx;
  document.addEventListener('change', (e) => {
    if (e.target.matches?.('[data-shop-photo]')) escolheuFotos(e.target);
    if (e.target.dataset?.actChange) change(e.target);
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'shop-q') { ui.q = e.target.value; const pos = e.target.selectionStart; C.render(); const q = document.getElementById('shop-q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }
  });
}

/* ---------- utilidades ---------- */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (s) => { s = String(s ?? '').trim().replace(/[R$\s]/g, ''); if (!s) return 0; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s) || 0; };
const inV = (n) => (n ? String(r2(n)).replace('.', ',') : '');
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mLab = (m) => `${MES[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}`;
const mLong = (m) => MESES[Number(m.slice(5)) - 1];
const addM = (m, n) => { let [y, mo] = m.split('-').map(Number); mo += n - 1; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12 + 1; return `${y}-${String(mo).padStart(2, '0')}`; };
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const img = (it) => (it.image_path ? C.sb.storage.from('refs').getPublicUrl(it.image_path).data.publicUrl : '');
const preco = (it) => Number(it.price) || 0;
const hist = (it) => (Array.isArray(it.prices) ? it.prices : []);
const menor = (it) => Math.min(...hist(it).map((h) => h.p).filter((p) => p > 0), preco(it) || Infinity);
const primeiro = (it) => hist(it).find((h) => h.p > 0)?.p || preco(it);
const ativo = (it) => it.status === 'quero' || it.status === 'carrinho';

// lojas conhecidas: nome bonito e cor
const LOJAS = [
  [/shein/i, 'SHEIN', '#1A1A1A'], [/amazon|amzn/i, 'Amazon', '#FF9900'], [/shopee/i, 'Shopee', '#EE4D2D'],
  [/mercadoli[vb]re|meli\.la|mlb/i, 'Mercado Livre', '#FFE600'], [/aliexpress/i, 'AliExpress', '#E43225'], [/temu/i, 'Temu', '#FB7701'],
  [/magazineluiza|magalu/i, 'Magalu', '#0086FF'], [/tiktok/i, 'TikTok Shop', '#111111'], [/americanas/i, 'Americanas', '#E60014'],
  [/zara/i, 'Zara', '#1A1A1A'], [/renner/i, 'Renner', '#D6001C'], [/riachuelo/i, 'Riachuelo', '#1A1A1A'], [/netshoes/i, 'Netshoes', '#5C2D91']
];
const CORES = ['#1A1A1A', '#FF9900', '#EE4D2D', '#FFE600', '#E43225', '#0086FF', '#5C2D91', '#2E9E62', '#D45D8C', '#8A6E4B'];
const lojaDoLink = (url) => LOJAS.find(([re]) => re.test(url || ''));
const claro = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 160; };

/* ---------- pastas ---------- */
const pasta = (id) => D.folders.find((f) => f.id === id);
const filhas = (id) => D.folders.filter((f) => (f.parent_id || null) === (id || null)).sort((a, b) => (a.position - b.position) || a.name.localeCompare(b.name));
const raiz = (f) => { while (f?.parent_id && pasta(f.parent_id)) f = pasta(f.parent_id); return f; };
const corDe = (f) => raiz(f)?.color || '#8A8A84';
const caminho = (f) => { const p = []; while (f) { p.unshift(f); f = f.parent_id ? pasta(f.parent_id) : null; } return p; };
const nomeCaminho = (f) => caminho(f).map((x) => x.name).join(' › ');
const descendentes = (id) => { const out = new Set([id]); let mudou = true; while (mudou) { mudou = false; D.folders.forEach((f) => { if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); mudou = true; } }); } return out; };
const itensEm = (id) => { const ids = descendentes(id); return D.items.filter((i) => ids.has(i.folder_id)); };
const todasPastas = () => { const out = []; const walk = (id, nv) => filhas(id).forEach((f) => { out.push({ f, nv }); walk(f.id, nv + 1); }); walk(null, 0); return out; };
const selPastas = (sel, vazio = 'Sem pasta') => `<option value="">${vazio}</option>${todasPastas().map(({ f, nv }) => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${'  '.repeat(nv)}${nv ? '└ ' : ''}${C.esc(f.name)}</option>`).join('')}`;
const selo = (f, s = 22) => { const c = corDe(f); const r = raiz(f) || f; return `<span class="sbadge" style="width:${s}px;height:${s}px;background:${c};color:${claro(c) ? '#1A1A1A' : '#fff'}">${C.esc((r?.name || '?').slice(0, 1).toUpperCase())}</span>`; };

/* ---------- dados ---------- */
export async function load() {
  const [f, i] = await Promise.all([
    C.sb.from('shop_folders').select('*').order('position'),
    C.sb.from('shop_items').select('*').order('created_at', { ascending: false })
  ]);
  if (f.error || i.error) { falta = (f.error || i.error).message; D = { folders: [], items: [] }; return; }
  falta = '';
  D = { folders: f.data, items: i.data };
  // primeira vez: começa com as lojas que ela mais usa
  const flag = `compras:semente:${C.uid()}`;
  if (!D.folders.length && !D.items.length && !localStorage.getItem(flag)) {
    localStorage.setItem(flag, '1');
    const base = [['SHEIN', '#1A1A1A'], ['Amazon', '#FF9900'], ['Shopee', '#EE4D2D'], ['Mercado Livre', '#FFE600']];
    const { data } = await C.sb.from('shop_folders').insert(base.map(([name, color], position) => ({ name, color, position }))).select();
    if (data) {
      D.folders.push(...data);
      const sh = data.find((x) => x.name === 'SHEIN');
      const { data: subs } = await C.sb.from('shop_folders').insert(['Bolsas', 'Casa', 'Roupas'].map((name, position) => ({ name, parent_id: sh.id, position }))).select();
      if (subs) D.folders.push(...subs);
    }
  }
}

async function db(p) {
  const { data, error } = await p;
  if (error) { C.toast('Ops, não salvou', error.message, 'x'); throw error; }
  return data;
}

/* ---------- fotos: diminui o print e tenta ler o preço ---------- */
async function comprimir(file, max = 1080) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / bmp.width);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b || file), 'image/jpeg', 0.84));
  } catch { return file; }
}

async function subir(file) {
  const blob = await comprimir(file);
  const path = `${C.uid()}/compras/${crypto.randomUUID()}.jpg`;
  const { error } = await C.sb.storage.from('refs').upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

let leitor = null;
async function lerPreco(file) {
  try {
    if (!window.Tesseract) {
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    }
    leitor ||= await window.Tesseract.createWorker('por');
    const { data } = await leitor.recognize(await comprimir(file, 1100));
    return acharPreco(data);
  } catch { return null; }
}

// o preço principal costuma ser o "R$" com a letra maior; ignora as linhas de parcelas ("4x de R$ ...")
export function acharPreco(data) {
  const cands = [];
  for (const line of data.lines || []) {
    const t = line.text || '';
    if (/\b\d{1,2}\s?x\b/i.test(t) || /parcela|frete|cupom|economi/i.test(t)) continue;
    for (const m of t.matchAll(/R\s?[$S]\s?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/g)) {
      cands.push({ v: num(m[1]), h: line.bbox.y1 - line.bbox.y0, y: line.bbox.y0 });
    }
  }
  cands.sort((a, b) => b.h - a.h || a.y - b.y);
  return cands.find((c) => c.v > 0)?.v || null;
}

const chaveArq = (f) => `${f.name}|${f.size}|${f.lastModified}`;
function escolheuFotos(input) {
  const files = [...input.files];
  const prev = document.getElementById('shop-prev');
  const dica = document.getElementById('shop-ocr');
  if (!files.length) return;
  files.forEach((f) => { if (!ocr.has(chaveArq(f))) ocr.set(chaveArq(f), lerPreco(f)); });
  if (prev) prev.innerHTML = files.slice(0, 6).map((f) => `<img src="${URL.createObjectURL(f)}" alt="">`).join('');
  if (files.length > 1) { if (dica) dica.textContent = `${files.length} prints: vou criar ${files.length} produtos e ler o preço de cada um.`; return; }
  if (dica) dica.textContent = 'Lendo o preço do print…';
  ocr.get(chaveArq(files[0])).then((v) => {
    const campo = document.querySelector('[data-form="shop-new"] [name="price"], [data-form="shop-photo"] [name="price"]');
    if (!dica?.isConnected) return;
    if (v && campo && !campo.value) { campo.value = inV(v); dica.textContent = `Li ${brl(v)} no print. Confira se está certo.`; }
    else dica.textContent = v ? `Li ${brl(v)} no print.` : 'Não achei o preço no print: digite ali embaixo.';
  });
}

/* ---------- carteira inteligente ---------- */
// compras que já ocupam a sobra de cada mês (carrinho planejado e compras no Pix)
function comprasMes(m, sem) {
  return r2(D.items.filter((i) => i.id !== sem && (
    (i.status === 'carrinho' && i.plan_month === m) ||
    (i.status === 'comprado' && i.paid_method === 'pix' && (i.paid_at || '').slice(0, 7) === m)
  )).reduce((t, i) => t + (Number(i.status === 'comprado' ? i.paid : i.price) || 0), 0));
}

function carteira(sem) {
  const w = Fin.carteira();
  if (!w) return null;
  const pct = w.verba / 100;
  const m0 = w.meses[0].m;
  const faltaReserva = Math.max(0, 150 - w.reserva);
  const meses = w.meses.map((x) => {
    const sobra = r2(x.entradas - x.contas - (x.m === m0 ? faltaReserva : 0));
    const compras = comprasMes(x.m, sem);
    return { ...x, sobra, compras, verba: r2(Math.max(0, sobra) * pct - compras), livre: r2(sobra - compras) };
  });
  return { ...w, pct, m0, meses, faltaReserva };
}

// quando cabe no Pix, juntando o que sobra mês a mês
function quandoCabe(W, valor, need) {
  let acc = 0;
  for (const x of W.meses) {
    acc = r2(acc + (need ? x.livre : x.verba));
    if (acc >= valor - 0.009) return { m: x.m, acc };
  }
  return null;
}

function avaliar(it) {
  const W = carteira(it.id);
  if (!W) return null;
  const P = preco(it);
  const need = !!it.need;
  const m0 = W.m0;
  const r = { W, P, need, motivos: [] };
  if (!P) return { ...r, nivel: 'wait', titulo: 'Falta o preço', frase: 'Coloque o preço pra eu calcular.' };
  const cabe = quandoCabe(W, P, need);
  r.cabe = cabe;
  const x0 = W.meses[0];
  const media = W.meses.slice(0, 3).reduce((t, x) => t + x.entradas, 0) / 3;
  r.dias = media > 0 ? Math.max(1, Math.round(P / (media / 30))) : null;
  const horas = (Date.now() - new Date(it.created_at).getTime()) / 36e5;
  const esfriando = !need && it.status === 'quero' && horas < 48;
  const alvo = Number(it.target) || 0;

  if (cabe?.m === m0) {
    r.nivel = 'ok'; r.titulo = 'Pode comprar no Pix';
    const base = need ? x0.livre : Math.max(0, x0.verba);
    r.frase = `Cabe em ${mLong(m0)}${base > 0 ? ` e ainda sobram ${brl(Math.max(0, base - P))} ${need ? 'do mês' : 'da verba de compras'}` : ''}.`;
  } else if (cabe) {
    const n = Math.max(1, (Number(cabe.m.slice(0, 4)) - Number(m0.slice(0, 4))) * 12 + Number(cabe.m.slice(5)) - Number(m0.slice(5)));
    r.nivel = n <= 3 ? 'wait' : 'no';
    r.titulo = n <= 3 ? `Espere até ${mLong(cabe.m)}` : 'Agora não';
    r.frase = `Juntando ${need ? 'a sobra' : 'a verba de compras'} de cada mês, dá pra pagar no Pix em ${mLong(cabe.m)}/${cabe.m.slice(2, 4)}.`;
  } else {
    r.nivel = 'no'; r.titulo = 'Agora não';
    r.frase = `Não cabe no Pix nos próximos 12 meses sem atrapalhar o plano.`;
  }
  if (esfriando && r.nivel === 'ok') {
    const ate = new Date(new Date(it.created_at).getTime() + 48 * 36e5);
    r.nivel = 'wait'; r.titulo = 'Cabe, mas espere 48h';
    r.frase += ` Se ainda quiser ${ate.getDate()}/${String(ate.getMonth() + 1).padStart(2, '0')} às ${ate.getHours()}h, compra sem culpa.`;
  }
  if (alvo && P > alvo) r.motivos.push(['wait', `Você quer pagar ${brl(alvo)}: faltam ${brl(P - alvo)} pra chegar lá.`]);
  if (alvo && P <= alvo) r.motivos.push(['ok', `Chegou no seu preço (${brl(alvo)})!`]);
  const mn = menor(it);
  if (mn < P - 0.009) r.motivos.push(['wait', `Já esteve por ${brl(mn)}: vale esperar baixar de novo.`]);
  const p1 = primeiro(it);
  if (p1 > P + 0.009) r.motivos.push(['ok', `Baixou ${brl(p1 - P)} desde que você salvou.`]);
  if (r.dias) r.motivos.push(['', `Custa o equivalente a ${r.dias} ${r.dias === 1 ? 'dia' : 'dias'} do que você recebe.`]);
  if (x0.sobra > 0 && P > 0 && !need) r.motivos.push(['', `É ${Math.round((P / x0.sobra) * 100)}% do que sobra em ${mLong(m0)} depois das contas.`]);
  if (x0.sobra <= 0) r.motivos.push(['no', `${mLong(m0)[0].toUpperCase() + mLong(m0).slice(1)} já está no limite: as contas usam tudo que entra.`]);
  if (Number(it.uses) > 0) r.motivos.push(['', `Usando ${it.uses} vezes, sai ${brl(P / it.uses)} por uso.`]);
  return r;
}

// simulação no cartão: quanto pesa por mês e o que acontece com o plano
function simularCartao(it, W, n, total, cid) {
  const valor = total || preco(it);
  const parc = r2(valor / n);
  const first = cid ? Fin.mesPrimeiraParcela(cid) : addM(W.m0, 1);
  const meses = Array.from({ length: n }, (_, i) => addM(first, i));
  const vermelho = meses.filter((m) => { const x = W.meses.find((y) => y.m === m); return x && x.livre - parc < 0; });
  const last = meses[meses.length - 1];
  const juros = r2(valor - preco(it));
  const empurra = W.ultimo && last > W.ultimo ? last : null;
  return { parc, first, last, vermelho, juros, empurra, valor };
}

/* ---------- telas ---------- */
const TABS = [['pastas', 'Pastas'], ['carrinho', 'Carrinho'], ['historico', 'Histórico'], ['carteira', 'Carteira']];

export function view() {
  const { esc, ic } = C;
  if (falta) {
    return `<main class="shell"><div class="head"><div><p class="sub">listas organizadas</p><h1 class="title">Compras</h1></div></div>
      <div class="card small" style="background:#FFF7E6;border-color:#F3E2BF;line-height:1.5">Falta criar as tabelas de Compras no Supabase (o trecho “COMPRAS” do schema.sql).<br><span class="muted">${esc(falta)}</span></div></main>`;
  }
  const noCarrinho = D.items.filter((i) => i.status === 'carrinho');
  const body = { pastas, carrinho, historico, carteira: carteiraTela }[ui.tab]();
  return `<main class="shell">
    <div class="head">
      <div><p class="sub">listas organizadas + carteira</p><h1 class="title">Compras</h1></div>
      <div class="streak">${ic('bag', 14, '#1A1A1A', 2.2)}${noCarrinho.length} no carrinho</div>
    </div>
    <div class="seg">${TABS.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="shop-tab" data-v="${k}">${l}</button>`).join('')}</div>
    ${body}
  </main>`;
}

function resumoCarteira() {
  const W = carteira();
  if (!W) return '';
  const x0 = W.meses[0];
  const prox = W.meses.slice(1, 3);
  const desistiu = D.items.filter((i) => i.status === 'desisti').reduce((t, i) => t + preco(i), 0);
  return `<button class="card dark stack wallet" data-act="shop-tab" data-v="carteira" style="gap:8px;text-align:left;width:100%">
    <span class="small" style="color:#BDBDB6">Verba de compras em ${mLong(x0.m)}</span>
    <span class="big-num" style="font-size:30px">${brl(Math.max(0, x0.verba))}</span>
    <span class="small" style="color:#BDBDB6">${prox.map((x) => `${mLong(x.m)}: ${brl(Math.max(0, x.verba))}`).join(' · ')}</span>
    ${W.devo > 0 ? `<span class="small" style="color:#E8E8E2;display:flex;gap:6px;align-items:center">${C.ic('lock', 13, '#E8E8E2', 2.2)}Cartão fechado até quitar tudo: só Pix</span>` : ''}
    ${desistiu > 0 ? `<span class="small" style="color:#5BD48C">${brl(desistiu)} economizados desistindo</span>` : ''}
  </button>`;
}

function tilePasta(f) {
  const its = itensEm(f.id).filter(ativo);
  const fotos = its.filter((i) => i.image_path).slice(0, 4);
  const total = its.reduce((t, i) => t + preco(i), 0);
  const subs = filhas(f.id).length;
  return `<button class="ftile" data-act="shop-folder" data-id="${f.id}">
    <div class="mos n${fotos.length}">${fotos.length ? fotos.map((i) => `<img src="${C.esc(img(i))}" alt="" loading="lazy">`).join('') : `<span class="mos-vazio">${selo(f, 34)}</span>`}</div>
    <div class="nm">${f.parent_id ? '' : selo(f, 18)}<span>${C.esc(f.name)}</span></div>
    <div class="meta">${its.length} ${its.length === 1 ? 'item' : 'itens'}${subs ? ` · ${subs} ${subs === 1 ? 'pasta' : 'pastas'}` : ''}${total ? ` · ${brl(total)}` : ''}</div>
  </button>`;
}

function cardProduto(it) {
  const P = preco(it);
  const p1 = primeiro(it);
  const alvo = Number(it.target) || 0;
  const f = pasta(it.folder_id);
  const tags = [];
  if (it.status === 'carrinho') tags.push(`<span class="tagx cart">${it.plan_month ? `Pix ${mLab(it.plan_month)}` : 'no carrinho'}</span>`);
  if (alvo && P && P <= alvo) tags.push('<span class="tagx alvo">no seu preço</span>');
  else if (p1 > P + 0.009 && P) tags.push(`<span class="tagx down">-${brl(p1 - P)}</span>`);
  if (it.status === 'comprado') tags.push('<span class="tagx cart">comprado</span>');
  if (it.status === 'desisti') tags.push('<span class="tagx">desisti</span>');
  if (it.need) tags.push('<span class="tagx">preciso</span>');
  return `<button class="prod ${ativo(it) ? '' : 'apagado'}" data-act="sheet" data-type="shop-item" data-id="${it.id}">
    <div class="ph">${it.image_path ? `<img src="${C.esc(img(it))}" alt="" loading="lazy">` : `<span class="noimg">${f ? selo(f, 30) : C.ic('bag', 26, '#A5A59F')}</span>`}
      ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}</div>
    <div class="cap">
      <div class="pr">${P ? brl(P) : '<span class="muted" style="font-weight:500;font-size:13px">sem preço</span>'}</div>
      <div class="n">${C.esc(it.title || (f ? f.name : 'Produto'))}</div>
      ${ui.q || ui.folder === null ? `<div class="small muted" style="margin-top:2px">${f ? C.esc(nomeCaminho(f)) : 'Sem pasta'}</div>` : ''}
    </div>
  </button>`;
}

function ordenar(list) {
  const s = ui.sort;
  if (s === 'barato') return list.sort((a, b) => (preco(a) || 1e9) - (preco(b) || 1e9));
  if (s === 'baixou') return list.sort((a, b) => (primeiro(b) - preco(b)) - (primeiro(a) - preco(a)));
  if (s === 'cabe') {
    const W = carteira();
    const rank = (i) => { const c = W && preco(i) ? quandoCabe(W, preco(i), i.need) : null; return c ? c.m : '9999'; };
    return list.sort((a, b) => rank(a).localeCompare(rank(b)) || preco(a) - preco(b));
  }
  return list;
}

function pastas() {
  const { esc, ic } = C;
  const q = ui.q.trim().toLowerCase();
  const busca = `<label class="search" style="margin-bottom:14px">${ic('search', 16, '#8A8A84', 2.2)}<input id="shop-q" value="${esc(ui.q)}" placeholder="Buscar em todas as pastas" aria-label="Buscar produto" autocomplete="off"></label>`;
  if (q) {
    const hits = D.items.filter((i) => [i.title, i.note, nomeCaminho(pasta(i.folder_id))].join(' ').toLowerCase().includes(q));
    return `${busca}<div class="shop-grid">${hits.map(cardProduto).join('')}</div>${hits.length ? '' : '<div class="empty">Nada com esse nome.</div>'}`;
  }
  const f = ui.folder ? pasta(ui.folder) : null;
  if (ui.folder && !f) ui.folder = null;
  const subs = filhas(f?.id || null);
  const soltos = D.items.filter((i) => (i.folder_id || null) === (f?.id || null) && (ui.ver || ativo(i)));
  const escondidos = D.items.filter((i) => (i.folder_id || null) === (f?.id || null) && !ativo(i)).length;
  const sorts = [['recentes', 'Recentes'], ['barato', 'Menor preço'], ['baixou', 'Baixou'], ['cabe', 'Cabe antes']];
  const total = f ? itensEm(f.id).filter(ativo).reduce((t, i) => t + preco(i), 0) : 0;
  return `${f ? '' : resumoCarteira()}
    <div class="${f ? '' : 'section'}">${busca}</div>
    ${f ? `<div class="crumb">
        <button class="icon-btn" data-act="shop-folder" data-id="${f.parent_id || ''}" aria-label="Voltar" style="width:34px;height:34px;margin-left:-8px">${ic('left', 20)}</button>
        <button class="linkish" data-act="shop-folder" data-id="">Compras</button>
        ${caminho(f).map((x) => `<span>›</span><button class="linkish ${x.id === f.id ? 'atual' : ''}" data-act="shop-folder" data-id="${x.id}">${esc(x.name)}</button>`).join('')}
      </div>
      <div class="row-between" style="align-items:center;margin:6px 0 14px">
        <div style="display:flex;gap:10px;align-items:center">${selo(f, 30)}<div><div style="font-family:'Space Grotesk';font-size:22px;font-weight:700">${esc(f.name)}</div>
        <div class="small muted">${(() => { const k = itensEm(f.id).filter(ativo).length; return `${k} ${k === 1 ? "item" : "itens"}`; })()}${total ? ` · ${brl(total)} se comprar tudo` : ''}</div></div></div>
        <button class="pill-btn" data-act="sheet" data-type="shop-folder" data-id="${f.id}">${ic('edit', 14)}Editar</button>
      </div>` : ''}
    ${subs.length || !f ? `<h2 class="label">${f ? 'Pastas' : 'Lojas e apps'}</h2>
      <div class="shop-grid">${subs.map(tilePasta).join('')}
        <button class="ftile add" data-act="sheet" data-type="shop-folder-new" data-id="${f?.id || ''}">${ic('plus', 22)}<span>${f ? 'Nova pasta' : 'Nova loja'}</span></button>
      </div>` : ''}
    ${soltos.length || f ? `<div class="row-between section" style="align-items:center"><h2 class="label" style="margin:0">${f ? 'Produtos' : 'Sem pasta'}</h2></div>
      ${soltos.length > 1 ? `<div class="chips" style="margin:10px 0 12px">${sorts.map(([k, l]) => `<button class="chip ${ui.sort === k ? 'on' : ''}" data-act="shop-sort" data-v="${k}">${l}</button>`).join('')}</div>` : '<div style="height:10px"></div>'}
      <div class="shop-grid">${ordenar(soltos).map(cardProduto).join('')}</div>
      ${!soltos.length ? `<div class="empty">Nada aqui ainda.</div>` : ''}
      ${escondidos ? `<button class="linkish" style="margin-top:12px" data-act="shop-ver">${ui.ver ? 'Esconder' : 'Mostrar'} ${escondidos} ${escondidos === 1 ? 'comprado ou desistido' : 'comprados ou desistidos'}</button>` : ''}` : ''}
    <div class="actions section" style="justify-content:center">
      <button class="btn" data-act="sheet" data-type="shop-new" data-id="${f?.id || ''}">${ic('plus', 16)} Produto${f ? ' aqui' : ''}</button>
      ${f ? `<button class="btn ghost" data-act="sheet" data-type="shop-folder-new" data-id="${f.id}">${ic('folder', 16)} Subpasta</button>` : ''}
    </div>`;
}

function carrinho() {
  const { esc, ic } = C;
  const its = D.items.filter((i) => i.status === 'carrinho');
  if (!its.length) return '<div class="empty">Carrinho vazio.<br>Abra um produto e toque em “Carrinho”.</div>';
  const W = carteira();
  const grupos = {};
  its.forEach((i) => { const r = raiz(pasta(i.folder_id)); const k = r?.id || ''; (grupos[k] ||= { r, its: [] }).its.push(i); });
  const total = its.reduce((t, i) => t + preco(i), 0);
  const semMes = its.filter((i) => !i.plan_month).length;
  const meses = [...new Set(its.map((i) => i.plan_month).filter(Boolean))].sort();
  return `<div class="stack">
    <div class="card stack" style="gap:10px">
      <div class="row-between"><span style="font-weight:600">Total do carrinho</span><span class="big-num" style="font-size:22px">${brl(total)}</span></div>
      ${meses.map((m) => { const x = W?.meses.find((y) => y.m === m); const v = its.filter((i) => i.plan_month === m).reduce((t, i) => t + preco(i), 0);
        return `<div class="row-between small"><span>Pix em ${mLong(m)}</span><span><b>${brl(v)}</b>${x ? ` <span class="${x.verba < 0 ? 'neg' : 'muted'}">· ${x.verba < 0 ? `passa ${brl(-x.verba)} da verba` : `sobra ${brl(x.verba)} da verba`}</span>` : ''}</span></div>`; }).join('')}
      ${semMes ? `<div class="small muted">${semMes} ${semMes === 1 ? 'item ainda sem mês' : 'itens ainda sem mês'}.</div>` : ''}
      <button class="btn" data-act="shop-planejar">Organizar no Pix pra mim</button>
      <span class="small muted" style="margin-top:-4px;line-height:1.45">Coloca cada item no primeiro mês em que ele cabe na verba, primeiro o que você marcou como “preciso”.</span>
    </div>
    ${Object.values(grupos).map((g) => `<div class="section" style="margin-top:10px">
      <h2 class="label" style="display:flex;gap:8px;align-items:center">${g.r ? selo(g.r, 18) : ''}${esc(g.r?.name || 'Sem pasta')} · ${brl(g.its.reduce((t, i) => t + preco(i), 0))}</h2>
      <div class="list">${g.its.map((i) => `<div class="li">
        <button class="thumb" data-act="sheet" data-type="shop-item" data-id="${i.id}">${i.image_path ? `<img src="${esc(img(i))}" alt="" loading="lazy">` : ''}</button>
        <button class="grow" data-act="sheet" data-type="shop-item" data-id="${i.id}" style="border:none;background:none;padding:0;text-align:left">
          <div class="t" style="font-size:14px">${esc(i.title || pasta(i.folder_id)?.name || 'Produto')}</div>
          <div class="m">${brl(preco(i))} · ${i.plan_month ? `Pix em ${mLab(i.plan_month)}` : 'sem mês'}${i.need ? ' · preciso' : ''}</div>
        </button>
        <button class="pill-btn" data-act="sheet" data-type="shop-buy" data-id="${i.id}">Comprei</button>
      </div>`).join('')}</div></div>`).join('')}
  </div>`;
}

function historico() {
  const { esc } = C;
  const comprados = D.items.filter((i) => i.status === 'comprado').sort((a, b) => (b.paid_at || '').localeCompare(a.paid_at || ''));
  const desist = D.items.filter((i) => i.status === 'desisti');
  const eco = desist.reduce((t, i) => t + preco(i), 0);
  const gastoPix = comprados.filter((i) => i.paid_method === 'pix').reduce((t, i) => t + (Number(i.paid) || 0), 0);
  const gastoCartao = comprados.filter((i) => i.paid_method !== 'pix').reduce((t, i) => t + (Number(i.paid) || 0), 0);
  const linha = (i, sub) => `<div class="li"><button class="thumb" data-act="sheet" data-type="shop-item" data-id="${i.id}">${i.image_path ? `<img src="${esc(img(i))}" alt="" loading="lazy">` : ''}</button>
    <button class="grow" data-act="sheet" data-type="shop-item" data-id="${i.id}" style="border:none;background:none;padding:0;text-align:left"><div class="t" style="font-size:14px">${esc(i.title || pasta(i.folder_id)?.name || 'Produto')}</div><div class="m">${sub}</div></button></div>`;
  return `<div class="stack">
    <div class="tiles">
      <div class="card tile"><span class="big-num" style="font-size:22px;color:var(--green-ink)">${brl(eco)}</span><span class="tlab">economizados desistindo</span><span class="small muted">${desist.length} ${desist.length === 1 ? 'coisa' : 'coisas'} que você não comprou</span></div>
      <div class="card tile"><span class="big-num" style="font-size:22px">${brl(gastoPix + gastoCartao)}</span><span class="tlab">gastos em compras</span><span class="small muted">${brl(gastoPix)} no Pix${gastoCartao ? ` · ${brl(gastoCartao)} no cartão` : ''}</span></div>
    </div>
    ${comprados.length ? `<h2 class="label section" style="margin-bottom:0">Comprei</h2><div class="list">${comprados.map((i) => linha(i, `${brl(i.paid)} · ${i.paid_method === 'pix' ? 'Pix' : `cartão${i.paid_n > 1 ? ` ${i.paid_n}x` : ''}`} · ${i.paid_at ? dm(i.paid_at) : ''}`)).join('')}</div>` : ''}
    ${desist.length ? `<h2 class="label section" style="margin-bottom:0">Desisti</h2><div class="list">${desist.map((i) => linha(i, `${brl(preco(i))} que ficaram com você`)).join('')}</div>` : ''}
    ${!comprados.length && !desist.length ? '<div class="empty">Quando você comprar ou desistir de algo, aparece aqui.</div>' : ''}
  </div>`;
}

function carteiraTela() {
  const { esc, ic } = C;
  const W = carteira();
  if (!W) return '<div class="empty">Carregando Finanças…</div>';
  const pct = Math.round(W.pct * 100);
  return `<div class="stack">
    <div class="card stack" style="gap:10px">
      <div style="font-weight:600;font-size:15px">Como a carteira pensa</div>
      <div class="small" style="line-height:1.55;color:var(--mute)">Ela pega Finanças: o que entra no mês menos as faturas${W.faltaReserva ? ` e o que falta da reserva de R$ 150 (${brl(W.faltaReserva)})` : ''}. Do que sobra, <b style="color:var(--ink)">${pct}%</b> pode ir pra compras: o resto vai pra quitar as dívidas mais rápido. Coisas marcadas como “preciso” podem usar a sobra toda.</div>
      <form class="two" data-form="shop-verba" style="align-items:end">
        <label class="field">Verba de compras (% da sobra)<input name="pct" inputmode="numeric" value="${pct}"></label>
        <button class="btn">Salvar</button>
      </form>
    </div>
    <div class="list">${W.meses.slice(0, 6).map((x) => `<div class="li" style="display:grid;grid-template-columns:1fr auto;gap:2px 10px">
      <div style="font-weight:600">${mLong(x.m)}/${x.m.slice(2, 4)}</div>
      <div class="big-num ${x.verba < 0 ? 'neg' : ''}" style="font-size:16px;text-align:right">${brl(Math.max(0, x.verba))}</div>
      <div class="small muted">entra ${brl(x.entradas)} · contas ${brl(x.contas)}${x.compras ? ` · compras ${brl(x.compras)}` : ''}</div>
      <div class="small muted" style="text-align:right">${x.sobra <= 0 ? 'no limite' : `sobra ${brl(x.sobra)}`}</div>
    </div>`).join('')}</div>
    <div class="card small" style="line-height:1.55">${ic('lock', 14)} ${W.devo > 0 ? `Enquanto tiver ${brl(W.devo)} de dívida, o cartão fica fora: a carteira sempre mostra o que parcelar faria com o seu plano, mas a recomendação é Pix.` : 'Você está livre das dívidas! Pix continua sendo o melhor caminho.'}</div>
  </div>`;
}

/* ---------- folhas ---------- */
const field = (label, name, value = '', extra = '') => `<label class="field">${label}<input name="${name}" value="${C.esc(value)}" ${extra}></label>`;
const money = (label, name, value) => field(label, name, inV(value), 'inputmode="decimal" placeholder="0,00"');

export function sheet(sh) {
  const { esc, ic } = C;
  const t = sh.type;
  if (t === 'shop-new') {
    return `<h2>Novo produto</h2>
      <form class="stack" data-form="shop-new">
        <label class="add-dashed foto">${ic('cam', 20)}<span>Print ou foto do produto</span><input type="file" name="photo" accept="image/*" multiple data-shop-photo hidden></label>
        <div id="shop-prev" class="thumbs"></div>
        <div id="shop-ocr" class="small muted" style="margin-top:-6px">Dica: tire um print da página do produto. Eu leio o preço dele. Pode escolher vários prints de uma vez.</div>
        <div class="field">Link do produto (opcional)
          <div style="display:flex;gap:8px"><input name="url" inputmode="url" placeholder="https://" style="flex:1;min-width:0"><button type="button" class="btn ghost" data-act="shop-colar">Colar</button></div></div>
        ${field('Nome', 'title', '', 'placeholder="ex.: bolsa baguete marrom"')}
        <div class="two">${money('Preço', 'price', '')}${money('Quero pagar até (opcional)', 'target', '')}</div>
        <label class="field">Pasta<select name="folder">${selPastas(sh.id || '', 'Escolher pela loja do link')}</select></label>
        <label class="ck"><input type="checkbox" name="need"> Eu preciso disso (não é só vontade)</label>
        ${C.S.ui.err ? `<div class="err">${esc(C.S.ui.err)}</div>` : ''}
        <button class="btn full">Salvar</button>
      </form>`;
  }
  if (t === 'shop-folder-new' || t === 'shop-folder') {
    const f = t === 'shop-folder' ? pasta(sh.id) : { name: '', parent_id: sh.id || null, color: CORES[D.folders.filter((x) => !x.parent_id).length % CORES.length] };
    if (!f) return '';
    const top = !f.parent_id;
    const proib = f.id ? descendentes(f.id) : new Set();
    return `<h2>${f.id ? 'Pasta' : top ? 'Nova loja ou app' : 'Nova pasta'}</h2>
      <form class="stack" data-form="shop-folder" data-id="${f.id || ''}">
        ${field('Nome', 'name', f.name, `required placeholder="${top ? 'ex.: Amazon' : 'ex.: Bolsas'}"`)}
        <label class="field">Dentro de<select name="parent">${`<option value="">Nada (é uma loja/app)</option>${todasPastas().filter(({ f: x }) => !proib.has(x.id)).map(({ f: x, nv }) => `<option value="${x.id}" ${x.id === f.parent_id ? 'selected' : ''}>${'  '.repeat(nv)}${nv ? '└ ' : ''}${esc(x.name)}</option>`).join('')}`}</select></label>
        <div class="field">Cor (lojas)<div class="cores">${CORES.map((c) => `<label><input type="radio" name="color" value="${c}" ${c === (f.color || CORES[0]) ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div></div>
        <button class="btn full">Salvar</button>
      </form>
      ${f.id ? `<button class="btn danger" data-act="shop-folder-del" data-id="${f.id}">Apagar pasta (os produtos vão pra “Sem pasta”)</button>` : ''}`;
  }
  if (t === 'shop-item') {
    const it = D.items.find((x) => x.id === sh.id);
    if (!it) return '';
    const f = pasta(it.folder_id);
    const A = avaliar(it);
    const h = hist(it);
    const st = [['quero', 'Quero'], ['carrinho', 'Carrinho'], ['comprado', 'Comprei'], ['desisti', 'Desisti']];
    return `<div class="item-top">
        ${it.image_path ? `<a class="item-img" href="${esc(img(it))}" target="_blank" rel="noopener"><img src="${esc(img(it))}" alt=""></a>` : ''}
        <div class="stack" style="gap:6px;min-width:0">
          <div class="small muted" style="display:flex;gap:6px;align-items:center">${f ? `${selo(f, 16)}${esc(nomeCaminho(f))}` : 'Sem pasta'}</div>
          <h2 style="overflow-wrap:anywhere">${esc(it.title || f?.name || 'Produto')}</h2>
          <div class="big-num" style="font-size:28px">${preco(it) ? brl(preco(it)) : '—'}</div>
          <div class="small muted" style="line-height:1.45">${h.length > 1 ? `menor visto ${brl(menor(it))} · ` : ''}${h.length ? `atualizado ${dm(h[h.length - 1].d)}` : ''}${Number(it.target) ? `<br>quero pagar até ${brl(it.target)}` : ''}</div>
          <div class="actions" style="margin-top:4px">
            ${it.url ? `<a class="pill-btn" href="${esc(it.url)}" target="_blank" rel="noopener">${ic('link', 14)}Ver na loja</a>` : ''}
            <button class="pill-btn" data-act="sheet" data-type="shop-price" data-id="${it.id}">${ic('edit', 14)}Preço mudou</button>
          </div>
        </div>
      </div>
      <div class="seg" style="margin:0">${st.map(([k, l]) => `<button class="${it.status === k ? 'on' : ''}" data-act="shop-status" data-id="${it.id}" data-v="${k}">${l}</button>`).join('')}</div>
      ${it.status === 'carrinho' ? planoMes(it, A) : ''}
      ${it.status === 'comprado' ? `<div class="card fmsg">${ic('check', 18, '#16723D', 2.4)}<span>Comprado em ${it.paid_at ? dm(it.paid_at) : '—'} por ${brl(it.paid)} no ${it.paid_method === 'pix' ? 'Pix' : `cartão${it.paid_n > 1 ? ` em ${it.paid_n}x` : ''}`}.</span></div>` : ''}
      ${it.status === 'desisti' ? `<div class="card fmsg">${ic('trophy', 18, '#16723D', 2.2)}<span>${brl(preco(it))} ficaram com você. Boa!</span></div>` : ''}
      ${ativo(it) && A ? cartaoCarteira(it, A) : ''}
      <details class="card"><summary style="font-weight:600;cursor:pointer">Editar produto</summary>
        <form class="stack" data-form="shop-item" data-id="${it.id}" style="margin-top:12px">
          ${field('Nome', 'title', it.title)}
          <div class="two">${money('Preço', 'price', it.price)}${money('Quero pagar até', 'target', it.target)}</div>
          ${field('Link', 'url', it.url, 'inputmode="url" placeholder="https://"')}
          <label class="field">Pasta<select name="folder">${selPastas(it.folder_id || '')}</select></label>
          <div class="two">${field('Quantas vezes vou usar?', 'uses', it.uses || '', 'inputmode="numeric" placeholder="ex.: 30"')}
          <label class="field">Foto nova<input type="file" name="photo" accept="image/*"></label></div>
          <label class="ck"><input type="checkbox" name="need" ${it.need ? 'checked' : ''}> Eu preciso disso (não é só vontade)</label>
          ${field('Anotação', 'note', it.note, 'placeholder="tamanho, cor, cupom…"')}
          <button class="btn full">Salvar</button>
        </form>
        <button class="btn danger" style="margin-top:12px;width:100%" data-act="shop-del" data-id="${it.id}">Apagar produto</button>
      </details>`;
  }
  if (t === 'shop-price') {
    const it = D.items.find((x) => x.id === sh.id);
    if (!it) return '';
    const h = hist(it).slice(-8).reverse();
    return `<h2>Preço de hoje</h2>
      <p class="small muted" style="margin:0;line-height:1.5">Abra o produto na loja, veja o preço e coloque aqui. Ou mande um print novo: eu leio o preço.</p>
      ${it.url ? `<a class="btn ghost" href="${esc(it.url)}" target="_blank" rel="noopener">${ic('link', 16)} Abrir na loja</a>` : ''}
      <form class="stack" data-form="shop-photo" data-id="${it.id}">
        <label class="add-dashed foto">${ic('cam', 20)}<span>Print novo (opcional)</span><input type="file" name="photo" accept="image/*" data-shop-photo hidden></label>
        <div id="shop-prev" class="thumbs"></div><div id="shop-ocr" class="small muted" style="margin-top:-6px"></div>
        ${money('Preço agora', 'price', '')}
        <button class="btn full">Salvar preço</button>
      </form>
      ${h.length ? `<div class="list">${h.map((x, i) => { const ant = h[i + 1]; const d = ant ? r2(x.p - ant.p) : 0; return `<div class="li" style="padding:10px 0"><span class="grow">${dm(x.d)}</span><b>${brl(x.p)}</b>${d ? `<span class="small ${d < 0 ? 'pos' : 'neg'}" style="min-width:70px;text-align:right">${d < 0 ? '▼' : '▲'} ${brl(Math.abs(d))}</span>` : '<span style="min-width:70px"></span>'}</div>`; }).join('')}</div>` : ''}`;
  }
  if (t === 'shop-buy') {
    const it = D.items.find((x) => x.id === sh.id);
    if (!it) return '';
    const W = carteira(it.id);
    const cards = W?.cards || [];
    const pix = sh.via !== 'cartao';
    return `<h2>Comprei!</h2>
      <div class="seg" style="margin:0"><button class="${pix ? 'on' : ''}" data-act="shop-via" data-v="pix">${ic('pix', 14)} Pix</button><button class="${pix ? '' : 'on'}" data-act="shop-via" data-v="cartao">${ic('card', 14)} Cartão</button></div>
      <form class="stack" data-form="shop-buy" data-id="${it.id}">
        <input type="hidden" name="via" value="${pix ? 'pix' : 'cartao'}">
        ${money('Quanto paguei (total)', 'paid', it.price)}
        ${pix ? '' : `<div class="two"><label class="field">Cartão<select name="card">${cards.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
          ${field('Parcelas', 'n', '1', 'inputmode="numeric"')}</div>
          <div class="card small" style="background:#FCECEA;border-color:#F3D3CE;color:#8E2B20;line-height:1.5">As parcelas entram em Finanças e os seus ${W?.semCartao || 0} dias sem cartão voltam pro zero. Tudo bem: o importante é estar registrado.</div>`}
        <button class="btn full">Registrar compra</button>
      </form>`;
  }
  return '';
}

function planoMes(it, A) {
  const W = A?.W;
  if (!W) return '';
  const opts = W.meses.slice(0, 8);
  return `<div class="field">Pagar no Pix em
    <div class="chips">${opts.map((x) => `<button class="chip ${it.plan_month === x.m ? 'on' : ''}" data-act="shop-mes" data-id="${it.id}" data-v="${x.m}">${mLab(x.m)}</button>`).join('')}</div></div>`;
}

function cartaoCarteira(it, A) {
  const { esc, ic } = C;
  const W = A.W;
  const icone = { ok: 'check', wait: 'clock', no: 'x' }[A.nivel];
  const n = ui.n;
  const cards = W.cards;
  const cid = ui.card && cards.some((c) => c.id === ui.card) ? ui.card : cards[0]?.id;
  const sim = n > 1 && A.P ? simularCartao(it, W, n, num(ui.total), cid) : null;
  return `<div class="card stack" style="gap:12px">
    <div class="label" style="margin:0">Carteira inteligente</div>
    <div class="verdict ${A.nivel}">${ic(icone, 20, 'currentColor', 2.4)}<div><b>${esc(A.titulo)}</b><span>${esc(A.frase)}</span></div></div>
    ${A.motivos.length ? `<ul class="motivos">${A.motivos.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>` : ''}
    ${A.P ? `<div class="field">E se eu parcelar?
      <div class="chips">${[1, 2, 3, 4, 6, 10, 12].map((k) => `<button class="chip ${n === k ? 'on' : ''}" data-act="shop-n" data-v="${k}">${k === 1 ? 'à vista' : `${k}x`}</button>`).join('')}</div></div>
    ${sim ? `<div class="two">
        <label class="field">Cartão<select data-act-change="shop-card">${cards.map((c) => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field">Total parcelado (se tiver juros)<input data-act-change="shop-total" inputmode="decimal" placeholder="${inV(A.P)}" value="${esc(ui.total)}"></label>
      </div>
      <div class="fgrid">
        <div><span>Parcela</span><b>${brl(sim.parc)}</b></div>
        <div><span>Meses</span><b>${mLab(sim.first)} a ${mLab(sim.last)}</b></div>
        <div><span>Juros</span><b>${sim.juros > 0 ? brl(sim.juros) : 'sem juros'}</b></div>
        <div><span>Meses no vermelho</span><b class="${sim.vermelho.length ? 'neg' : ''}">${sim.vermelho.length ? sim.vermelho.map(mLab).join(', ') : 'nenhum'}</b></div>
      </div>
      <ul class="motivos">
        ${W.devo > 0 ? `<li class="no">Você ainda deve ${brl(W.devo)} e prometeu só Pix até quitar. Parcelar agora é uma dívida nova.</li>` : ''}
        ${sim.empurra ? `<li class="no">Sua liberdade passa de ${mLab(W.ultimo)} para ${mLab(sim.empurra)}.</li>` : ''}
        ${sim.vermelho.length ? `<li class="no">Em ${sim.vermelho.map(mLong).join(', ')} as contas passariam do que entra.</li>` : ''}
        ${sim.juros > 0 ? `<li class="no">Você pagaria ${brl(sim.juros)} a mais só de juros (${Math.round((sim.juros / A.P) * 100)}%).</li>` : ''}
        ${A.cabe ? `<li class="ok">No Pix, em ${mLong(A.cabe.m)}, sai ${brl(A.P)} e nada fica preso nos próximos meses.</li>` : ''}
      </ul>` : ''}` : ''}
    ${it.status === 'quero' ? `<div class="actions">
      <button class="btn" data-act="shop-status" data-id="${it.id}" data-v="carrinho">${ic('bag', 16)} Pôr no carrinho${A.cabe ? ` (Pix ${mLab(A.cabe.m)})` : ''}</button>
      <button class="btn ghost" data-act="shop-status" data-id="${it.id}" data-v="desisti">Desisti</button></div>` : ''}
  </div>`;
}

/* ---------- ações ---------- */
async function atualizar(id, data) {
  const it = D.items.find((x) => x.id === id);
  Object.assign(it, data);
  C.render();
  await db(C.sb.from('shop_items').update(data).eq('id', id));
}

export async function act(el, a, id) {
  const S = C.S;
  if (a === 'shop-tab') { ui.tab = el.dataset.v; ui.q = ''; return C.render(); }
  if (a === 'shop-folder') { ui.folder = el.dataset.id || null; ui.tab = 'pastas'; ui.q = ''; ui.ver = false; C.render(); return window.scrollTo(0, 0); }
  if (a === 'shop-sort') { ui.sort = el.dataset.v; return C.render(); }
  if (a === 'shop-ver') { ui.ver = !ui.ver; return C.render(); }
  if (a === 'shop-n') { ui.n = Number(el.dataset.v); return C.render(); }
  if (a === 'shop-via') { S.ui.sheet.via = el.dataset.v; return C.render(); }
  if (a === 'shop-colar') {
    try { const t = await navigator.clipboard.readText(); const u = (t.match(/https?:\/\/\S+/) || [t])[0]; el.parentElement.querySelector('input').value = u.trim(); }
    catch { C.toast('Não consegui colar', 'segure no campo e toque em Colar', 'x'); }
    return;
  }
  if (a === 'shop-status') {
    const it = D.items.find((x) => x.id === id);
    const v = el.dataset.v;
    if (v === 'comprado') { S.ui.sheet = { type: 'shop-buy', id, via: 'pix' }; return C.render(); }
    const data = { status: v };
    if (v === 'carrinho' && !it.plan_month) { const A = avaliar(it); data.plan_month = A?.cabe?.m || null; }
    if (v !== 'comprado') Object.assign(data, { paid: null, paid_method: null, paid_at: null, paid_n: null });
    await atualizar(id, data);
    if (v === 'desisti') C.toast(`${brl(preco(it))} ficaram com você`, 'desistir também é vitória', 'trophy');
    if (v === 'carrinho') C.toast('No carrinho', data.plan_month ? `planejado pro Pix em ${mLong(data.plan_month)}` : 'escolha o mês do Pix', 'bag');
    return;
  }
  if (a === 'shop-mes') { const it = D.items.find((x) => x.id === id); return atualizar(id, { plan_month: it.plan_month === el.dataset.v ? null : el.dataset.v }); }
  if (a === 'shop-planejar') {
    const its = D.items.filter((i) => i.status === 'carrinho').sort((x, y) => (!!y.need - !!x.need) || preco(x) - preco(y));
    its.forEach((i) => { i.plan_month = null; });
    const mudou = [];
    for (const i of its) { const W = carteira(i.id); const c = preco(i) && W ? quandoCabe(W, preco(i), i.need) : null; i.plan_month = c?.m || null; mudou.push(i); }
    C.render();
    await Promise.all(mudou.map((i) => C.sb.from('shop_items').update({ plan_month: i.plan_month }).eq('id', i.id)));
    const sem = mudou.filter((i) => !i.plan_month).length;
    return C.toast('Carrinho organizado', sem ? `${sem} não ${sem === 1 ? 'cabe' : 'cabem'} nos próximos 12 meses` : 'cada item no mês em que cabe', 'check');
  }
  if (a === 'shop-del') {
    if (!C.confirmTwice(el)) return;
    const it = D.items.find((x) => x.id === id);
    D.items = D.items.filter((x) => x.id !== id); S.ui.sheet = null; C.render();
    if (it.image_path) await C.sb.storage.from('refs').remove([it.image_path]);
    return db(C.sb.from('shop_items').delete().eq('id', id));
  }
  if (a === 'shop-folder-del') {
    if (!C.confirmTwice(el)) return;
    const ids = descendentes(id);
    D.items.forEach((i) => { if (ids.has(i.folder_id)) i.folder_id = null; });
    D.folders = D.folders.filter((f) => !ids.has(f.id));
    if (ids.has(ui.folder)) ui.folder = null;
    S.ui.sheet = null; C.render();
    return db(C.sb.from('shop_folders').delete().eq('id', id));
  }
}

export function change(el) {
  if (el.dataset.actChange === 'shop-card') { ui.card = el.value; C.render(); }
  if (el.dataset.actChange === 'shop-total') { ui.total = el.value; C.render(); }
}

async function pastaDaLoja(url) {
  const l = lojaDoLink(url);
  if (!l) return null;
  let f = D.folders.find((x) => !x.parent_id && x.name.toLowerCase() === l[1].toLowerCase());
  if (!f) {
    f = await db(C.sb.from('shop_folders').insert({ name: l[1], color: l[2], position: D.folders.filter((x) => !x.parent_id).length }).select().single());
    D.folders.push(f);
  }
  return f.id;
}

export async function submit(f, v) {
  const S = C.S;
  const kind = f.dataset.form;
  const id = f.dataset.id;
  const btn = f.querySelector('button.btn.full');
  const fim = (txt = 'Salvar') => { if (btn) { btn.disabled = false; btn.textContent = txt; } };
  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }
    if (kind === 'shop-verba') { Fin.setVerba(num(v.pct)); C.render(); return C.toast('Verba salva', `${Math.round(num(v.pct))}% da sobra pra compras`, 'check'); }
    if (kind === 'shop-folder') {
      const data = { name: v.name.trim(), parent_id: v.parent || null, color: v.color || null };
      if (!data.name) return fim();
      if (id) { await db(C.sb.from('shop_folders').update(data).eq('id', id)); Object.assign(pasta(id), data); }
      else {
        data.position = filhas(data.parent_id).length;
        const row = await db(C.sb.from('shop_folders').insert(data).select().single());
        D.folders.push(row); ui.folder = row.id;
      }
      S.ui.sheet = null; ui.tab = 'pastas'; return C.render();
    }
    if (kind === 'shop-new') {
      const files = [...(f.photo?.files || [])];
      const url = (v.url || '').trim();
      let folder = v.folder || null;
      if (!folder && url) folder = await pastaDaLoja(url);
      if (!folder && ui.folder) folder = ui.folder;
      const base = { folder_id: folder, url, title: v.title.trim(), target: num(v.target) || null, need: !!v.need, status: 'quero' };
      if (!files.length && !base.title && !url) { S.ui.err = 'Mande um print, um link ou pelo menos o nome.'; return C.render(); }
      const rows = [];
      const lista = files.length ? files : [null];
      for (const [k, file] of lista.entries()) {
        if (btn && lista.length > 1) btn.textContent = `Salvando ${k + 1} de ${lista.length}…`;
        const path = file ? await subir(file) : '';
        let p = lista.length === 1 ? num(v.price) : 0;
        if (!p && file) p = (await (ocr.get(chaveArq(file)) || lerPreco(file))) || 0;
        rows.push({ ...base, title: lista.length === 1 ? base.title : '', image_path: path, price: p || null, prices: p ? [{ d: C.today(), p }] : [] });
      }
      const saved = await db(C.sb.from('shop_items').insert(rows).select());
      D.items.unshift(...saved);
      S.ui.sheet = null;
      if (folder) ui.folder = folder;
      ui.tab = 'pastas';
      C.render();
      const fp = pasta(folder);
      return C.toast(saved.length > 1 ? `${saved.length} produtos salvos` : 'Produto salvo', fp ? `em ${nomeCaminho(fp)}` : 'em Sem pasta', 'bag');
    }
    if (kind === 'shop-item') {
      const it = D.items.find((x) => x.id === id);
      const p = num(v.price);
      const data = { title: v.title.trim(), url: v.url.trim(), folder_id: v.folder || null, target: num(v.target) || null, need: !!v.need, uses: parseInt(v.uses, 10) || null, note: v.note.trim(), price: p || null };
      if (p && p !== preco(it)) data.prices = [...hist(it), { d: C.today(), p }];
      const file = f.photo?.files?.[0];
      if (file) { data.image_path = await subir(file); if (it.image_path) C.sb.storage.from('refs').remove([it.image_path]); }
      S.ui.sheet = null;
      await atualizar(id, data);
      return C.toast('Salvo', '', 'check');
    }
    if (kind === 'shop-photo') {
      const it = D.items.find((x) => x.id === id);
      const file = f.photo?.files?.[0];
      let p = num(v.price);
      if (!p && file) p = (await (ocr.get(chaveArq(file)) || lerPreco(file))) || 0;
      if (!p) { fim('Salvar preço'); return C.toast('Coloque o preço', 'não consegui ler no print', 'x'); }
      const antes = preco(it);
      const data = { price: p, prices: [...hist(it), { d: C.today(), p }] };
      if (file) { data.image_path = await subir(file); if (it.image_path) C.sb.storage.from('refs').remove([it.image_path]); }
      S.ui.sheet = { type: 'shop-item', id };
      await atualizar(id, data);
      const alvo = Number(it.target) || 0;
      if (alvo && p <= alvo) return C.toast('Chegou no seu preço!', `${brl(p)}: hora de ver se cabe no Pix`, 'trophy');
      if (antes && p < antes) return C.toast(`Baixou ${brl(antes - p)}!`, `de ${brl(antes)} pra ${brl(p)}`, 'check');
      if (antes && p > antes) return C.toast(`Subiu ${brl(p - antes)}`, 'talvez valha esperar', 'x');
      return C.toast('Preço salvo', '', 'check');
    }
    if (kind === 'shop-buy') {
      const it = D.items.find((x) => x.id === id);
      const paid = num(v.paid) || preco(it);
      const data = { status: 'comprado', paid, paid_method: v.via === 'pix' ? 'pix' : 'cartao', paid_at: C.today(), paid_n: 1, plan_month: null };
      if (v.via !== 'pix') {
        const n = Math.max(1, parseInt(v.n, 10) || 1);
        data.paid_n = n;
        Fin.compraNoCartao({ cid: v.card, total: paid, n, label: it.title || pasta(it.folder_id)?.name || 'Compra' });
      }
      S.ui.sheet = null;
      await atualizar(id, data);
      return C.toast(v.via === 'pix' ? 'Comprado no Pix!' : 'Compra registrada', v.via === 'pix' ? 'sem dívida nova, do jeito certo' : 'as parcelas já estão em Finanças', v.via === 'pix' ? 'pix' : 'card');
    }
  } catch (err) {
    S.ui.err = err.message || 'Algo deu errado.';
    if (S.ui.sheet) C.render();
  } finally { fim(); }
}
