// FINANÇAS: quitar os cartões e passar a usar só Pix.
// Tudo fica num documento só (tabela finance no Supabase) e numa cópia no aparelho.

let C; // funções do app (sb, S, esc, ic, toast, render…)
let F = null; // os dados
let modo = 'nuvem'; // 'nuvem' ou 'local' (se a tabela ainda não existir)
const ui = { tab: 'painel', cal: 0, bar: null, open: null };

export function init(ctx) {
  C = ctx;
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && C.S.session && !salvando) {
      await load();
      if (location.hash.includes('financas') && !C.S.ui.sheet) C.render();
    }
  });
}

/* ---------- utilidades ---------- */
const pad = (n) => String(n).padStart(2, '0');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brl0 = (n) => `R$ ${Math.round(Number(n) || 0).toLocaleString('pt-BR')}`;
const num = (s) => { s = String(s ?? '').trim().replace(/[R$\s]/g, ''); if (!s) return 0; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s) || 0; };
const inV = (n) => (n || n === 0 ? String(r2(n)).replace('.', ',') : '');
const nid = () => Math.random().toString(36).slice(2, 10);
const sum = (a, f = (x) => x) => r2(a.reduce((t, x) => t + (Number(f(x)) || 0), 0));
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const addM = (m, n) => { let [y, mo] = m.split('-').map(Number); mo += n - 1; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12 + 1; return `${y}-${pad(mo)}`; };
const mDiff = (a, b) => { const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number); return (by * 12 + bm) - (ay * 12 + am); };
const mLab = (m) => { const [y, mo] = m.split('-').map(Number); return `${MES[mo - 1]}/${String(y).slice(2)}`; };
const mLong = (m) => MESES[Number(m.split('-')[1]) - 1];
const hoje = () => C.today();
const mesAtual = () => hoje().slice(0, 7);
const dias = (a, b) => Math.round((C.parse(b) - C.parse(a)) / 864e5);
const dm = (d) => { const [, m, dd] = d.split('-'); return `${dd}/${m}`; };

const card = (id) => F.cards.find((c) => c.id === id) || { name: '?', due: 1, rate: 0, color: '#999' };
const vence = (b) => `${b.month}-${pad(card(b.card).due)}`;
const ordem = (a, b) => vence(a).localeCompare(vence(b)) || (a.idx ?? 0) - (b.idx ?? 0) || a.label.localeCompare(b.label);
const abertas = () => F.bills.filter((b) => !b.paid && b.amount > 0).sort(ordem);
const dot = (c, s = 9) => `<span class="fdot" style="width:${s}px;height:${s}px;background:${c}"></span>`;

/* ---------- dados iniciais ----------
   Os valores reais NÃO ficam aqui (o repositório é público): ficam só no banco.
   financas-dados.js (fora do git) serve pra montar o primeiro documento. */
function seed(raw) {
  raw = raw || F?.inicial || { cards: [], plans: [], bills: [], incomes: [], overrides: {} };
  const D = {
    v: 1, inicial: raw,
    cards: structuredClone(raw.cards), plans: structuredClone(raw.plans), bills: [],
    incomes: structuredClone(raw.incomes), overrides: { ...raw.overrides },
    log: [], events: [], phases: {}, seen: [],
    settings: { meta: raw.meta || '2027-03-31', semCartao: hoje(), recorde: 0, reserva: 0, emergencia: 0, gastosMes: 0, msg: '' }
  };
  raw.bills.forEach(([cardId, month, label, amount, x]) => D.bills.push({ id: nid(), card: cardId, month, label, amount, note: '', parc: false, paid: null, paidAmount: 0, saved: 0, ...(x || {}) }));
  F = D;
  D.plans.forEach(regen);
  (raw.planNotes || []).forEach(([plan, idx, note]) => { const x = D.bills.find((y) => y.plan === plan && y.idx === idx); if (x) x.note = note; });
  return D;
}

/* ---------- salvar / carregar ---------- */
let salvando = false;
let timer;
const chave = () => `financas:${C.uid()}`;

export async function load() {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(chave()) || 'null'); } catch { /* cópia estragada */ }
  const { data, error } = await C.sb.from('finance').select('data').maybeSingle();
  if (error) { modo = 'local'; F = local || seed(await dadosLocais()); return; }
  modo = 'nuvem';
  if (data?.data?.v) F = data.data;
  else { F = local || seed(await dadosLocais()); save(); }
}

async function dadosLocais() {
  try { return (await import('./financas-dados.js')).default; } catch { return null; }
}

function save() {
  try { localStorage.setItem(chave(), JSON.stringify(F)); } catch { /* sem espaço */ }
  if (modo !== 'nuvem') return;
  clearTimeout(timer);
  salvando = true;
  timer = setTimeout(async () => {
    const { error } = await C.sb.from('finance').upsert({ user_id: C.uid(), data: F, updated_at: new Date().toISOString() });
    salvando = false;
    if (error) C.toast('Não salvou na nuvem', 'ficou guardado neste aparelho', 'x');
  }, 400);
}

/* ---------- parcelamentos ---------- */
function estimativa(p) {
  const pv = (p.fatura || 0) - (p.entrada || 0);
  if (pv <= 0 || !p.n) return 0;
  const i = card(p.card).rate / 100;
  return i ? (pv * i) / (1 - Math.pow(1 + i, -p.n)) : pv / p.n;
}

function regen(p) {
  const est = !(p.parcela > 0);
  const parc = r2(est ? estimativa(p) : p.parcela);
  const specs = [];
  if (p.entrada > 0) specs.push({ idx: 0, month: p.entradaMes || addM(p.start, -1), label: `Entrada · ${p.label}`, amount: r2(p.entrada), parc: false, est: false });
  for (let i = 1; i <= p.n; i++) specs.push({ idx: i, month: addM(p.start, i - 1), label: `Parcela ${i}/${p.n} · ${p.label}`, amount: parc, parc: true, est });
  const old = F.bills.filter((b) => b.plan === p.id);
  F.bills = F.bills.filter((b) => b.plan !== p.id || b.paid);
  specs.forEach((s) => {
    const ex = old.find((b) => b.idx === s.idx);
    if (ex?.paid) return;
    F.bills.push({ id: nid(), plan: p.id, card: p.card, note: '', paid: null, paidAmount: 0, saved: 0, ...(ex || {}), ...s });
  });
}

/* ---------- contas ---------- */
const entradaPrevista = (m) => (F.overrides[m] != null && F.overrides[m] !== ''
  ? Number(F.overrides[m])
  : sum(F.incomes.filter((i) => (!i.start || i.start <= m) && (!i.end || m <= i.end)), (i) => i.monthly));
const contasDoMes = (m) => sum(F.bills.filter((b) => b.month === m), (b) => b.amount);
const recebido = (m) => sum(F.log.filter((l) => l.date.slice(0, 7) === m), (l) => l.amount);

function resumo() {
  const ab = abertas();
  const devo = sum(ab, (b) => b.amount);
  const pagas = F.bills.filter((b) => b.paid);
  const pago = sum(pagas, (b) => b.amount);
  const total = r2(devo + pago);
  const economia = sum(pagas, (b) => b.saved);
  const ultimo = ab.length ? ab[ab.length - 1].month : null;
  const semCartao = Math.max(0, dias(F.settings.semCartao, hoje()));
  return { ab, devo, pago, total, economia, ultimo, semCartao, pct: total ? pago / total : 0 };
}

// vencimentos agrupados por cartão + mês
function grupos(bills) {
  const g = {};
  bills.forEach((b) => { const k = `${b.card}|${b.month}`; (g[k] ||= { card: b.card, month: b.month, date: vence(b), bills: [] }).bills.push(b); });
  return Object.values(g).sort((a, b) => a.date.localeCompare(b.date));
}

const quitado = (cid) => { const bs = F.bills.filter((b) => b.card === cid && b.amount > 0); return bs.length > 0 && bs.every((b) => b.paid); };

function marcos(R) {
  const list = F.cards.map((c) => ({ k: `q-${c.id}`, t: `${c.name} quitad${c.gen || 'o'}`, ok: quitado(c.id) }));
  list.push({ k: 'sem30', t: '30 dias sem cartão', ok: R.semCartao >= 30 || F.settings.recorde >= 30 });
  list.push({ k: 'livre', t: 'Livre das dívidas', ok: F.bills.some((b) => b.amount > 0) && R.devo === 0 });
  return list;
}

const MSGS = [
  'Menos uma! Cada pagamento é um passo pro só Pix.',
  'Você tá cumprindo o plano. Continua assim.',
  'Dívida diminuindo, liberdade chegando.',
  'Isso é disciplina. Orgulho de você.',
  'Pagou em dia = nenhum juro novo. Boa!',
  'Um mês de cada vez. Você tá conseguindo.',
  'Cada real pago hoje é um real livre amanhã.'
];

function comemorar(extra = '') {
  const R = resumo();
  const novos = marcos(R).filter((m) => m.ok && !F.seen.includes(m.k));
  novos.forEach((m) => F.seen.push(m.k));
  const msg = MSGS[Math.floor(Math.random() * MSGS.length)];
  F.settings.msg = msg;
  save();
  C.render();
  if (novos.length) C.toast(`Marco: ${novos[novos.length - 1].t}!`, 'que orgulho, de verdade');
  else C.toast(extra || 'Pagamento registrado', msg, 'check');
}

function pagar(b, valor, tipo, economia = 0) {
  valor = r2(valor);
  if (tipo === 'pagamento' && valor > 0 && valor < b.amount - 0.009) {
    // pagou só uma parte: o resto continua aberto
    F.bills.push({ ...b, id: nid(), amount: r2(b.amount - valor), label: `${b.label} (restante)`, idx: undefined, plan: undefined });
    b.amount = valor;
  }
  b.paid = hoje(); b.paidAmount = valor; b.saved = r2(Math.max(0, economia));
  F.events.push({ id: nid(), date: hoje(), bill: b.id, card: b.card, amount: valor, saved: b.saved, tipo });
}

// antecipar: valor presente da parcela, k meses antes
const antecipaveis = (cid) => abertas().filter((b) => b.parc && b.month > mesAtual() && (!cid || b.card === cid))
  .sort((a, b) => b.month.localeCompare(a.month));
function desconto(b) {
  const pl = b.plan && F.plans.find((x) => x.id === b.plan);
  const i = (pl && pl.rate != null ? pl.rate : card(b.card).rate) / 100;
  const k = Math.max(0, mDiff(mesAtual(), b.month));
  const vp = i ? b.amount / Math.pow(1 + i, k) : b.amount;
  return { vp: r2(vp), eco: r2(b.amount - vp), k, semJuros: !i };
}

// regra do dinheiro extra
function sugestao(valor) {
  let resto = r2(valor);
  const passos = [];
  const m = mesAtual();
  const faltaMes = sum(abertas().filter((b) => b.month <= m), (b) => b.amount);
  if (faltaMes > 0) {
    const v = Math.min(resto, faltaMes);
    passos.push({ t: `Garantir as faturas de ${mLong(m)} que faltam`, d: `faltam ${brl(faltaMes)}: pagar em dia vem antes de tudo`, v });
    resto = r2(resto - v);
  }
  const falta150 = Math.max(0, 150 - (F.settings.reserva || 0));
  if (falta150 > 0 && resto > 0) {
    const v = Math.min(resto, falta150);
    passos.push({ t: 'Reserva de R$ 150 pro mês seguinte', d: `já tem ${brl(F.settings.reserva || 0)}`, v, reserva: v });
    resto = r2(resto - v);
  }
  const antes = [];
  const ordemExtra = F.inicial?.ordemExtra || [...F.cards].sort((a, b) => b.rate - a.rate).map((c) => c.id);
  for (const cid of ordemExtra) {
    for (const b of antecipaveis(cid)) {
      const d = desconto(b);
      if (d.vp > resto) continue;
      antes.push({ b, ...d });
      resto = r2(resto - d.vp);
    }
  }
  antes.forEach((a) => passos.push({ t: `Antecipar ${card(a.b.card).name}: ${a.b.label}`, d: a.semJuros ? `vence ${mLab(a.b.month)} · juros do cartão não informados` : `vence ${mLab(a.b.month)} · economiza ${brl(a.eco)} de juros`, v: a.vp, ante: a }));
  return { passos, resto, economia: sum(antes, (a) => a.eco) };
}

/* ---------- ponte com Compras (carteira inteligente) ---------- */
// mês a mês: contas e entradas previstas dos próximos 12 meses + como está a dívida
export function carteira() {
  if (!F) return null;
  const R = resumo();
  const m0 = mesAtual();
  const meses = Array.from({ length: 12 }, (_, i) => { const m = addM(m0, i); return { m, contas: contasDoMes(m), entradas: entradaPrevista(m) }; });
  return {
    meses, devo: R.devo, ultimo: R.ultimo, meta: F.settings.meta, reserva: F.settings.reserva || 0, semCartao: R.semCartao,
    verba: F.settings.verbaCompras ?? 30,
    cards: F.cards.map((c) => ({ id: c.id, name: c.name, rate: c.rate || 0, color: c.color, due: c.due, close: c.close || 0 }))
  };
}
export function setVerba(pct) { F.settings.verbaCompras = Math.max(0, Math.min(100, Math.round(pct))); save(); }

// mês da 1ª parcela de uma compra feita hoje nesse cartão
export function mesPrimeiraParcela(cid) {
  const c = card(cid);
  const d = Number(hoje().slice(8, 10));
  let m = c.close && d < c.close ? mesAtual() : addM(mesAtual(), 1);
  if (c.close && c.due < c.close) m = addM(m, 1);
  return m;
}

// comprou no cartão: as parcelas entram em Finanças e a sequência sem cartão recomeça
export function compraNoCartao({ cid, total, n, label }) {
  n = Math.max(1, n | 0);
  const first = mesPrimeiraParcela(cid);
  const parc = r2(total / n);
  for (let i = 1; i <= n; i++) {
    const amount = i === n ? r2(total - parc * (n - 1)) : parc;
    F.bills.push({ id: nid(), card: cid, month: addM(first, i - 1), label: n > 1 ? `${label} ${i}/${n}` : label, amount, note: 'compra', parc: n > 1, paid: null, paidAmount: 0, saved: 0 });
  }
  const R = resumo();
  F.settings.recorde = Math.max(F.settings.recorde || 0, R.semCartao);
  F.settings.semCartao = hoje();
  save();
  return { first, last: addM(first, n - 1), parc };
}

/* ---------- telas ---------- */
const TABS =[['painel', 'Painel'], ['gastos', 'Gastos Pix'], ['dividas', 'Dívidas'], ['entradas', 'Entradas'], ['calendario', 'Calendário'], ['plano', 'Plano']];

export function view() {
  if (!F) return '<main class="shell"><div class="empty">carregando…</div></main>';
  const { esc } = C;
  const R = resumo();
  const body = { painel, gastos, dividas, entradas, calendario, plano }[ui.tab](R);
  return `<main class="shell">
    <div class="head">
      <div><p class="sub">rumo ao só Pix</p><h1 class="title">Finanças</h1></div>
      <div class="streak">${C.ic('pix', 14, '#1F9D55', 2.2)}${R.semCartao} ${R.semCartao === 1 ? 'dia' : 'dias'} sem cartão</div>
    </div>
    ${modo === 'local' ? '<div class="card small" style="background:#FFF7E6;border-color:#F3E2BF;margin-bottom:12px;line-height:1.45">Salvando só neste aparelho: falta criar a tabela <b>finance</b> no Supabase (está no schema.sql).</div>' : ''}
    <div class="chips" style="margin-bottom:16px">${TABS.map(([k, l]) => `<button class="chip ${ui.tab === k ? 'on' : ''}" data-act="fin-tab" data-v="${k}">${esc(l)}</button>`).join('')}</div>
    ${body}
  </main>`;
}

function painel(R) {
  const { esc, ic } = C;
  const s = F.settings;
  const faltam = dias(hoje(), s.meta);
  const prox = grupos(R.ab)[0];
  const mk = marcos(R);
  return `<div class="stack">
    <div class="card dark stack" style="gap:10px">
      <span class="small" style="color:#BDBDB6">Ainda devo, somando todos os cartões</span>
      <span class="big-num" style="font-size:34px;letter-spacing:-.5px">${brl(R.devo)}</span>
      <div class="row-between"><span style="font-size:13px;font-weight:600">Quitação</span><span class="small" style="color:#BDBDB6">${Math.round(R.pct * 100)}%</span></div>
      <div class="track"><div class="fill" style="width:${R.pct * 100}%"></div></div>
      <span class="small" style="color:#BDBDB6">${brl(R.pago)} pagos de ${brl(R.total)}${R.economia > 0 ? ` · ${brl(R.economia)} de juros economizados` : ''}</span>
    </div>
    ${s.msg ? `<div class="card fmsg">${ic('trophy', 18, '#16723D', 2.2)}<span>${esc(s.msg)}</span></div>` : ''}
    <div class="tiles">
      <div class="card tile">
        <span class="big-num" style="font-size:26px">${R.devo === 0 ? '0' : Math.max(0, faltam)}</span>
        <span class="tlab">${R.devo === 0 ? 'livre!' : faltam >= 0 ? 'dias pra ficar livre' : 'dias além da meta'}</span>
        <span class="small muted">meta: ${C.dLong(s.meta)}${R.ultimo ? `<br>no ritmo atual: ${mLab(R.ultimo)}` : ''}</span>
      </div>
      <div class="card tile">
        <span class="big-num" style="font-size:26px">${R.semCartao}</span>
        <span class="tlab">dias sem usar cartão</span>
        <span class="small muted">recorde: ${Math.max(s.recorde || 0, R.semCartao)} dias</span>
      </div>
    </div>
    ${prox ? `<div class="card stack" style="gap:12px">
      <div class="label" style="margin:0">Próximo vencimento</div>
      <div class="row-between" style="align-items:center">
        <div style="display:flex;gap:10px;align-items:center">${dot(card(prox.card).color, 12)}<div><div style="font-weight:600;font-size:16px">${esc(card(prox.card).name)}</div>
        <div class="small muted">${C.dLong(prox.date)} · ${proxTxt(prox.date)}</div></div></div>
        <span class="big-num" style="font-size:20px">${brl(sum(prox.bills, (b) => b.amount))}</span>
      </div>
      ${prox.bills.some((b) => b.note) ? `<div class="small muted" style="line-height:1.45">${prox.bills.filter((b) => b.note).map((b) => esc(b.note)).join(' · ')}</div>` : ''}
      <button class="btn" data-act="sheet" data-type="fin-pay" data-id="${prox.card}">Registrar pagamento</button>
    </div>` : '<div class="card empty">Nenhum vencimento em aberto. Você está livre!</div>'}
    <div class="card row-between" style="align-items:center">
      <div><div style="font-weight:600">Reserva pro mês seguinte</div><div class="small muted">${brl(s.reserva || 0)} de R$ 150,00</div></div>
      <button class="pill-btn" data-act="sheet" data-type="fin-reserva">Ajustar</button>
    </div>
    <div class="card row-between" style="align-items:center">
      <div><div style="font-weight:600">Sobra no Pix</div><div class="small muted">${brl(sobra().saldo)} disponível${sobra().gMes > 0 ? ` · gastou ${brl(sobra().gMes)} este mês` : ''}</div></div>
      <button class="pill-btn" data-act="sheet" data-type="fin-gasto">${ic('plus', 14)}Anotar gasto</button>
    </div>
    <div class="section" style="margin-top:8px">
      <h2 class="label">Marcos</h2>
      <div class="mk-row">${mk.map((m) => `<div class="mk ${m.ok ? 'on' : ''}">${ic(m.ok ? 'trophy' : 'lock', 16, m.ok ? '#16723D' : '#A5A59F', 2.2)}<span>${esc(m.t)}</span></div>`).join('')}</div>
    </div>
    <div class="section" style="margin-top:8px">
      <h2 class="label">Contas x entradas, mês a mês</h2>
      ${grafico()}
    </div>
    <div class="actions" style="justify-content:center;margin-top:12px">
      <button class="pill-btn" data-act="fin-usei">${ic('card', 14)}Usei o cartão</button>
      <button class="pill-btn" data-act="sheet" data-type="fin-settings">Ajustes</button>
    </div>
  </div>`;
}

/* ---------- gastos com a sobra do Pix ---------- */
function sobra() {
  const L = F.sobra || [];
  const ent = sum(L.filter((x) => x.tipo === 'entrada'), (x) => x.valor);
  const gas = sum(L.filter((x) => x.tipo === 'gasto'), (x) => x.valor);
  const gMes = sum(L.filter((x) => x.tipo === 'gasto' && x.date.slice(0, 7) === mesAtual()), (x) => x.valor);
  return { L, ent, gas, gMes, saldo: r2(ent - gas) };
}

function gastos() {
  const { esc, ic } = C;
  const s = sobra();
  const meses = [...new Set(s.L.map((x) => x.date.slice(0, 7)))].sort().reverse();
  const item = (x) => `<button class="li" style="width:100%;border-left:none;border-right:none;border-top:none;background:none;text-align:left" data-act="sheet" data-type="fin-sobra" data-id="${x.id}">
      <div class="grow"><div class="t">${esc(x.desc || (x.tipo === 'entrada' ? 'Entrou na sobra' : 'Gasto'))}</div><div class="m">${dm(x.date)}${x.tipo === 'entrada' ? ' · entrada' : ''}</div></div>
      <span style="font-weight:600;white-space:nowrap" class="${x.tipo === 'entrada' ? 'pos' : 'neg'}">${x.tipo === 'entrada' ? '+' : '−'} ${brl(x.valor)}</span>
    </button>`;
  return `<div class="stack">
    <div class="card dark stack" style="gap:10px">
      <span class="small" style="color:#E2C6CC">Sobra no Pix, disponível agora</span>
      <span class="big-num" style="font-size:34px;letter-spacing:-.5px">${brl(s.saldo)}</span>
      <span class="small" style="color:#E2C6CC">entrou ${brl(s.ent)} · gastou ${brl(s.gas)}${s.gMes > 0 ? ` · ${brl(s.gMes)} neste mês` : ''}</span>
    </div>
    ${s.saldo < 0 ? '<div class="card small" style="background:#FCECEA;border-color:#F3D3CF;color:#8E2B20;line-height:1.45">Os gastos passaram do que tinha sobrado. Confere se falta registrar alguma entrada.</div>' : ''}
    <div class="two">
      <button class="btn" data-act="sheet" data-type="fin-gasto">${ic('plus', 16, '#fff', 2.4)} Anotar gasto</button>
      <button class="btn ghost" data-act="sheet" data-type="fin-entra">Entrou na sobra</button>
    </div>
    ${meses.length ? meses.map((m) => {
      const xs = s.L.filter((x) => x.date.slice(0, 7) === m).sort((a, b) => b.date.localeCompare(a.date));
      const g = sum(xs.filter((x) => x.tipo === 'gasto'), (x) => x.valor);
      return `<div class="section" style="margin-top:8px"><h2 class="label">${mLong(m)} · gastou ${brl(g)}</h2><div class="list">${xs.map(item).join('')}</div></div>`;
    }).join('') : '<div class="card empty">Nada anotado ainda.<br>Primeiro registre quanto sobrou em "Entrou na sobra". Depois, cada gasto no Pix você anota aqui e o saldo vai descontando.</div>'}
  </div>`;
}

function proxTxt(d) {
  const n = dias(hoje(), d);
  if (n < 0) return `<span style="color:var(--red)">venceu há ${-n} ${n === -1 ? 'dia' : 'dias'}</span>`;
  return n === 0 ? '<b>vence hoje</b>' : n === 1 ? 'amanhã' : `em ${n} dias`;
}

function grafico() {
  const months = [];
  for (let m = '2026-12'; m <= '2027-10'; m = addM(m, 1)) months.push(m);
  const D = months.map((m) => ({ m, c: contasDoMes(m), e: entradaPrevista(m) }));
  const W = 640, H = 240, top = 26, bot = 36, base = H - bot;
  const max = Math.max(1, ...D.map((d) => Math.max(d.c, d.e))) * 1.08;
  const gw = (W - 8) / D.length;
  const bw = Math.min(18, (gw - 8) / 2);
  const y = (v) => base - (v / max) * (base - top);
  const bar = (x, v, fill) => {
    const h = base - y(v);
    if (h < 0.5) return '';
    const r = Math.min(4, h, bw / 2), t = base - h;
    return `<path d="M${x},${base}V${t + r}Q${x},${t} ${x + r},${t}H${x + bw - r}Q${x + bw},${t} ${x + bw},${t + r}V${base}Z" fill="${fill}"/>`;
  };
  const sel = ui.bar || (D.find((d) => d.c > d.e) || D.find((d) => d.m === mesAtual()) || D[0]).m;
  const g = D.map((d, i) => {
    const cx = 4 + i * gw + gw / 2;
    const over = d.c > d.e;
    return `<g>
      ${d.m === sel ? `<rect x="${cx - gw / 2 + 2}" y="${top - 18}" width="${gw - 4}" height="${base - top + 18}" rx="8" fill="#F1F1EC"/>` : ''}
      ${bar(cx - bw - 1, d.c, over ? '#C0392B' : '#5B7FD1')}
      ${bar(cx + 1, d.e, '#2E9E62')}
      ${over ? `<text x="${cx}" y="${Math.min(y(d.c), y(d.e)) - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#C0392B">!</text>` : ''}
      <text x="${cx}" y="${base + 16}" text-anchor="middle" font-size="11" fill="${over ? '#C0392B' : '#6B6B66'}" font-weight="${over || d.m === sel ? 700 : 500}">${MES[Number(d.m.slice(5)) - 1]}</text>
      ${d.m.endsWith('-01') || i === 0 ? `<text x="${cx}" y="${base + 30}" text-anchor="middle" font-size="10" fill="#8A8A84">${d.m.slice(0, 4)}</text>` : ''}
      <rect x="${cx - gw / 2}" y="0" width="${gw}" height="${H}" fill="transparent" data-act="fin-bar" data-m="${d.m}" style="cursor:pointer"><title>${mLab(d.m)}: contas ${brl(d.c)} · entradas ${brl(d.e)}</title></rect>
    </g>`;
  }).join('');
  const s = D.find((d) => d.m === sel);
  const saldo = r2(s.e - s.c);
  return `<div class="card" style="padding:14px 12px 12px">
    <div class="legend"><span>${dot('#5B7FD1', 10)}Contas</span><span>${dot('#2E9E62', 10)}Entradas previstas</span><span>${dot('#C0392B', 10)}Contas passam das entradas</span></div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Contas e entradas de dezembro de 2026 a outubro de 2027">
      <line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#E6E6E0"/>${g}
    </svg>
    <div class="row-between" style="font-size:13px;margin-top:6px;padding:10px 4px 0;border-top:1px solid var(--line2)">
      <b>${mLong(s.m)}/${s.m.slice(2, 4)}</b>
      <span>contas ${brl(s.c)} · entradas ${brl(s.e)} · <b style="color:${saldo < 0 ? 'var(--red)' : 'var(--green-ink)'}">${saldo < 0 ? 'falta' : 'sobra'} ${brl(Math.abs(saldo))}</b></span>
    </div>
  </div>`;
}

function dividas() {
  const { esc, ic } = C;
  return `<div class="stack">${F.cards.map((c) => {
    const bs = F.bills.filter((b) => b.card === c.id).sort(ordem);
    const ab = bs.filter((b) => !b.paid && b.amount > 0);
    const q = quitado(c.id);
    const proxMes = ab[0]?.month;
    const doMes = proxMes ? sum(ab.filter((b) => b.month === proxMes), (b) => b.amount) : 0;
    const resto = sum(ab, (b) => b.amount);
    const pago = sum(bs.filter((b) => b.paid), (b) => b.amount);
    const nParc = ab.filter((b) => b.parc).length;
    const nMeses = new Set(ab.map((b) => b.month)).size;
    const open = ui.open === c.id;
    const plans = F.plans.filter((p) => p.card === c.id);
    return `<div class="card stack" style="gap:12px">
      <div class="row-between" style="align-items:center">
        <div style="display:flex;gap:10px;align-items:center">${dot(c.color, 12)}<div><div style="font-weight:700;font-size:16px">${esc(c.name)}</div>
        <div class="small muted">vence dia ${c.due}${c.close ? ` · fecha dia ${c.close}` : ''}${c.rate ? ` · juros ${String(c.rate).replace('.', ',')}% a.m.` : ''}</div></div></div>
        ${q ? `<span class="stamp">Quitad${c.gen || 'o'}</span>` : `<button class="icon-btn" data-act="sheet" data-type="fin-card" data-id="${c.id}" aria-label="Editar ${esc(c.name)}">${ic('edit', 18)}</button>`}
      </div>
      ${q ? '' : `<div class="fgrid">
        <div><span>${proxMes ? `Valor de ${mLab(proxMes)}` : 'Valor do mês'}</span><b>${brl(doMes)}</b></div>
        <div><span>Vencimento</span><b>${proxMes ? dm(`${proxMes}-${pad(c.due)}`) : '–'}</b></div>
        <div><span>${nParc ? 'Parcelas restantes' : 'Meses restantes'}</span><b>${nParc || nMeses}</b></div>
        <div><span>Total restante</span><b>${brl(resto)}</b></div>
      </div>
      <div class="track thin"><div class="fill" style="width:${pago + resto ? (pago / (pago + resto)) * 100 : 0}%"></div></div>
      <div class="actions">
        <button class="btn" style="flex:1" data-act="sheet" data-type="fin-pay" data-id="${c.id}">Registrar pagamento</button>
        ${antecipaveis(c.id).length ? `<button class="btn ghost" style="flex:1" data-act="sheet" data-type="fin-ante" data-id="${c.id}">Antecipar parcela</button>` : ''}
      </div>`}
      ${plans.map((p) => `<button class="fplan" data-act="sheet" data-type="fin-plan" data-id="${p.id}">
        <div><b>${esc(p.label)}</b><div class="small muted">${p.entrada ? `entrada ${brl(p.entrada)} + ` : ''}${p.n}x de ${brl(p.parcela > 0 ? p.parcela : estimativa(p))}${p.parcela > 0 ? '' : ' (estimado)'} a partir de ${mLab(p.start)}</div></div>${ic('edit', 16)}</button>`).join('')}
      <button class="linkish" data-act="fin-open" data-id="${c.id}" aria-expanded="${open}">${open ? 'Esconder' : 'Ver'} lançamentos (${bs.length})</button>
      ${open ? `<div>${porMes(bs, c)}
        <button class="add-dashed" style="margin-top:10px;min-height:44px" data-act="sheet" data-type="fin-bill-new" data-id="${c.id}">${ic('plus', 16)}Lançamento</button></div>` : ''}
    </div>`;
  }).join('')}
  <button class="add-dashed" data-act="sheet" data-type="fin-card-new">${C.ic('plus', 18)}Cartão</button></div>`;
}

// lançamentos agrupados por mês, com o total de cada mês; os pagos ficam no fim
function porMes(bs, c) {
  const ab = bs.filter((b) => !b.paid);
  const pagos = bs.filter((b) => b.paid);
  const meses = [...new Set(ab.map((b) => b.month))];
  const grupos = meses.map((m) => {
    const it = ab.filter((b) => b.month === m);
    return `<div class="fmes"><div class="fmes-h"><span>${mLab(m)} <span class="muted">· vence ${dm(`${m}-${pad(c.due)}`)}</span></span><b>${brl(sum(it, (b) => b.amount))}</b></div>
      ${it.map((b) => billRow(b, true)).join('')}</div>`;
  }).join('');
  const feitos = pagos.length ? `<details class="fmes fpagos"><summary>Já pago (${pagos.length}) · ${brl(sum(pagos, (b) => b.paidAmount || b.amount))}</summary>${pagos.map((b) => billRow(b, false)).join('')}</details>` : '';
  return grupos + feitos;
}
const nomeConta = (b) => {
  const p = b.plan && F.plans.find((x) => x.id === b.plan);
  if (!p) return b.label;
  return b.idx ? `Parcela ${b.idx}/${p.n} do parcelamento` : 'Entrada do parcelamento';
};

function billRow(b, agrupado = false) {
  const { esc, ic } = C;
  return `<div class="li ${b.paid ? 'done' : ''}" style="padding:10px 0">
    <button class="check sq ${b.paid ? 'on' : ''}" data-act="fin-toggle" data-id="${b.id}" aria-pressed="${!!b.paid}" aria-label="Pago">${ic('check', 12, '#fff', 3.4)}</button>
    <button class="grow" data-act="sheet" data-type="fin-bill" data-id="${b.id}" style="border:none;background:none;padding:0;text-align:left">
      <div class="t" style="font-size:14px">${agrupado ? '' : `${mLab(b.month)} · `}${esc(agrupado ? nomeConta(b) : b.label)}</div>
      <div class="m" style="font-size:11px">${b.paid ? `pago em ${dm(b.paid)}${b.paidAmount && b.paidAmount !== b.amount ? ` (${brl(b.paidAmount)})` : ''}${b.saved ? ` · economizou ${brl(b.saved)}` : ''}` : [b.est ? 'valor estimado' : '', b.tbd && !b.amount ? 'valor a definir' : '', esc(b.note || '')].filter(Boolean).join(' · ')}</div>
    </button>
    <span style="font-size:14px;font-weight:600;flex:none">${b.amount || b.tbd ? brl(b.amount) : ''}</span>
  </div>`;
}

function entradas() {
  const { esc, ic } = C;
  const m = mesAtual();
  const prev = entradaPrevista(m);
  const rec = recebido(m);
  const lista = (k) => F.incomes.filter((i) => i.kind === k).map((i) => `<button class="li" style="width:100%;border-left:none;border-right:none;border-top:none;background:none;text-align:left" data-act="sheet" data-type="fin-income" data-id="${i.id}">
      <div class="grow"><div class="t">${esc(i.name)}${i.certa ? ' <span class="tag-ok">certa</span>' : ''}</div>
      <div class="m">${i.weekly ? `${brl(i.weekly)} por semana · ` : ''}${i.start && i.start > m ? `a partir de ${mLab(i.start)}` : 'todo mês'}${i.obs ? ` · ${esc(i.obs)}` : ''}</div></div>
      <span style="font-weight:600">${brl(i.monthly)}<span class="small muted">/mês</span></span></button>`).join('') || '<div class="empty">Nada aqui.</div>';
  const ult = [...F.log].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  return `<div class="stack">
    <div class="card stack" style="gap:10px">
      <div class="row-between"><span style="font-weight:600">${mLong(m)[0].toUpperCase() + mLong(m).slice(1)}</span><span class="small muted">${brl(rec)} recebidos de ${brl(prev)}</span></div>
      <div class="track"><div class="fill" style="width:${prev ? Math.min(100, (rec / prev) * 100) : 0}%"></div></div>
      ${F.overrides[m] != null ? `<span class="small muted">previsão ajustada: só ${brl(F.overrides[m])} são certos este mês</span>` : ''}
      <div class="actions"><button class="btn" style="flex:1" data-act="sheet" data-type="fin-receive">${ic('plus', 16)} Registrar entrada</button>
      <button class="btn ghost" data-act="sheet" data-type="fin-forecast">Ajustar previsão</button></div>
    </div>
    <div><h2 class="label">Fixas</h2><div class="list">${lista('fixa')}</div></div>
    <div><h2 class="label">Variáveis</h2><div class="list">${lista('variavel')}</div></div>
    <button class="add-dashed" data-act="sheet" data-type="fin-income-new">${ic('plus', 18)}Fonte de renda</button>
    ${ult.length ? `<div><h2 class="label">Últimas entradas</h2><div class="list">${ult.map((l) => `<div class="li">
      <div class="grow"><div class="t" style="font-size:14px">${esc(l.name)}</div><div class="m">${dm(l.date)}${l.note ? ` · ${esc(l.note)}` : ''}</div></div>
      <span style="font-weight:600;color:var(--green-ink)">+${brl(l.amount)}</span>
      <button class="icon-btn" data-act="fin-log-del" data-id="${l.id}" aria-label="Apagar entrada">${ic('x', 14)}</button></div>`).join('')}</div></div>` : ''}
  </div>`;
}

function calendario() {
  const { esc, ic } = C;
  const m = addM(mesAtual(), ui.cal);
  const [y, mo] = m.split('-').map(Number);
  const gs = grupos(F.bills.filter((b) => b.month === m && (b.amount > 0 || b.tbd)));
  const porDia = {};
  gs.forEach((g) => { (porDia[Number(g.date.slice(8))] ||= []).push(g); });
  const first = new Date(y, mo - 1, 1).getDay();
  const nd = new Date(y, mo, 0).getDate();
  const t0 = hoje();
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= nd; d++) {
    const ds = `${m}-${pad(d)}`;
    const g = porDia[d];
    const pago = g && g.every((x) => x.bills.every((b) => b.paid));
    cells += `<span class="cd ${ds === t0 ? 'hoje' : ''} ${g ? (pago ? 'ok' : 'due') : ''}">${d}${g ? `<i>${g.map((x) => dot(card(x.card).color, 5)).join('')}</i>` : ''}</span>`;
  }
  const tot = sum(gs.flatMap((g) => g.bills), (b) => b.amount);
  const pg = sum(gs.flatMap((g) => g.bills.filter((b) => b.paid)), (b) => b.amount);
  return `<div class="stack">
    <div class="week" style="margin:0">
      <button class="icon-btn" data-act="fin-cal" data-v="-1" aria-label="Mês anterior">${ic('left', 20)}</button>
      <span style="font-weight:600">${mLong(m)} de ${y}</span>
      <button class="icon-btn" data-act="fin-cal" data-v="1" aria-label="Próximo mês">${ic('right', 20)}</button>
    </div>
    <div class="card">
      <div class="cal">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<b>${x}</b>`).join('')}${cells}</div>
    </div>
    <div class="card stack" style="gap:8px">
      <div class="row-between"><span style="font-weight:600">Total do mês</span><span class="small muted">${brl(pg)} pagos de ${brl(tot)}</span></div>
      <div class="track thin"><div class="fill" style="width:${tot ? (pg / tot) * 100 : 0}%"></div></div>
    </div>
    <div class="list">${gs.map((g) => {
      const c = card(g.card);
      const pago = g.bills.every((b) => b.paid);
      const notas = g.bills.filter((b) => b.note && !b.paid).map((b) => b.note);
      return `<div class="li ${pago ? 'done' : ''}" style="align-items:flex-start">
        <button class="check sq ${pago ? 'on' : ''}" style="margin-top:2px" data-act="fin-cal-pay" data-card="${g.card}" data-m="${m}" aria-pressed="${pago}" aria-label="Pago">${ic('check', 12, '#fff', 3.4)}</button>
        <div class="grow"><div class="t">${dm(g.date)} · ${esc(c.name)}</div>
        <div class="m">${g.bills.map((b) => esc(b.label)).join(' + ')}</div>
        ${notas.length ? `<div class="m" style="color:var(--ink)">${esc(notas.join(' · '))}</div>` : ''}</div>
        <span style="font-weight:600;flex:none">${brl(sum(g.bills, (b) => b.amount))}</span></div>`;
    }).join('') || '<div class="empty">Nenhum vencimento neste mês.</div>'}</div>
  </div>`;
}

// o texto de cada fase vem dos dados (fica no banco, não no código público)
const FASES_PADRAO = [
  { n: 1, t: 'Sobreviver', when: 'primeiro mês', a: '0000', b: '0000', items: [['f1a', 'Pagar as faturas do mês inteiras'], ['f1c', 'ZERO compras novas no cartão']] },
  { n: 2, t: 'Virar o jogo', when: 'meses seguintes', a: '0001', b: '0001', items: [['f2a', 'Pagar as faturas do mês em dia'], ['f2b', 'Dinheiro extra: reserva → antecipar parcelas com mais juros']] },
  { n: 3, t: 'Livre', when: 'meta', a: '0002', b: '9999', items: [['f3b', 'Guardar os cartões e usar SÓ PIX'], ['f3c', 'O que ia pras dívidas vai pra reserva de emergência']] }
];
const fases = () => F.inicial?.fases || FASES_PADRAO;

function auto(k) {
  // itens que marcam sozinhos (configurados nos dados): { item: { pagas: [[cartão, mês], …] } ou { quitado: cartão } ou { plano: [id, parcela] } }
  const r = F.inicial?.auto?.[k];
  if (!r) return false;
  if (r.quitado) return quitado(r.quitado);
  if (r.plano) return !!F.bills.find((b) => b.plan === r.plano[0] && b.idx === r.plano[1])?.paid;
  if (r.pagas) return r.pagas.every(([cid, m]) => { const bs = F.bills.filter((b) => b.card === cid && b.month === m && b.amount > 0); return bs.length && bs.every((b) => b.paid); });
  return false;
}

function plano() {
  const { esc, ic } = C;
  const m = mesAtual();
  const s = F.settings;
  const metaEm = (s.gastosMes || 0) * 3;
  return `<div class="tl-wrap">${fases().map((f) => {
    const agora = m >= f.a && m <= f.b;
    const feitos = f.items.filter(([k]) => F.phases[k] || auto(k)).length;
    const ok = feitos === f.items.length;
    return `<div class="tl ${agora ? 'now' : ''} ${ok ? 'ok' : ''}">
      <span class="tl-n">${ok ? ic('check', 14, '#fff', 3) : f.n}</span>
      <div class="card stack" style="gap:10px">
        <div class="row-between"><div><div class="small muted">Fase ${f.n} · ${esc(f.when)}</div><div style="font-weight:700;font-size:17px;margin-top:2px">${esc(f.t)}</div></div>
        ${agora ? '<span class="stamp">agora</span>' : `<span class="small muted">${feitos}/${f.items.length}</span>`}</div>
        <div>${f.items.map(([k, t]) => { const on = F.phases[k] || auto(k); return `<div class="li" style="padding:9px 0">
          <button class="check sq ${on ? 'on' : ''}" data-act="fin-phase" data-id="${k}" aria-pressed="${!!on}" aria-label="Feito">${ic('check', 12, '#fff', 3.4)}</button>
          <div class="grow" style="font-size:14px;line-height:1.4;${on ? 'color:var(--mute)' : ''}">${esc(t)}</div></div>`; }).join('')}</div>
        ${f.n === 3 ? `<div class="stack" style="gap:6px;border-top:1px solid var(--line2);padding-top:10px">
          <div class="row-between"><span class="small" style="font-weight:600">Reserva de emergência</span><span class="small muted">${brl(s.emergencia || 0)}${metaEm ? ` de ${brl(metaEm)}` : ''}</span></div>
          <div class="track thin"><div class="fill" style="width:${metaEm ? Math.min(100, ((s.emergencia || 0) / metaEm) * 100) : 0}%"></div></div>
          <span class="small muted">${metaEm ? 'meta: 3 meses de gastos' : 'informe seus gastos do mês em Ajustes pra calcular a meta'}</span></div>` : ''}
      </div></div>`;
  }).join('')}</div>
  <div class="card stack section" style="gap:10px">
    <div style="font-weight:700">Regra do dinheiro extra</div>
    <p class="small muted" style="margin:0;line-height:1.5">Toda entrada variável que você registrar ganha uma sugestão: primeiro as faturas do mês, depois a reserva de R$ 150, depois antecipar Nubank, PicPay e Shopee, mostrando quanto de juros você economiza.</p>
    <button class="btn" data-act="sheet" data-type="fin-receive">Registrar entrada variável</button>
  </div>`;
}

/* ---------- folhas ---------- */
const field = (label, name, value = '', extra = '') => `<label class="field">${label}<input name="${name}" value="${C.esc(value)}" ${extra}></label>`;
const money = (label, name, value) => field(label, name, inV(value), 'inputmode="decimal" placeholder="0,00"');

export function sheet(sh) {
  const { esc, ic } = C;
  const t = sh.type;
  if (!F) return '';
  if (t === 'fin-pay') {
    const c = card(sh.id);
    const ab = abertas().filter((b) => b.card === sh.id);
    if (!ab.length) return `<h2>${esc(c.name)}</h2><div class="empty">Nada em aberto aqui.</div>`;
    const sel = ab.find((b) => b.id === sh.sel) || ab[0];
    return `<h2>Pagamento · ${esc(c.name)}</h2>
      <div class="opts">${ab.slice(0, 8).map((b) => `<button type="button" class="opt ${b.id === sel.id ? 'on' : ''}" data-act="fin-sel" data-id="${b.id}">
        <span>${mLab(b.month)} · ${esc(b.label)}</span><b>${brl(b.amount)}</b></button>`).join('')}</div>
      <form class="stack" data-form="fin-pay" data-id="${sel.id}">
        ${money('Valor pago', 'valor', sel.amount)}
        <span class="small muted" style="margin-top:-6px">Se pagar menos, o que faltar continua em aberto.</span>
        <button class="btn full">Paguei</button></form>`;
  }
  if (t === 'fin-ante') {
    const ls = antecipaveis(sh.id);
    if (!ls.length) return '<h2>Antecipar</h2><div class="empty">Nenhuma parcela futura pra antecipar.</div>';
    const sel = ls.find((b) => b.id === sh.sel) || ls[0];
    const d = desconto(sel);
    return `<h2>Antecipar · ${esc(card(sh.id).name)}</h2>
      <p class="small muted" style="margin:0">Antecipar as últimas parcelas dá o maior desconto.</p>
      <div class="opts">${ls.slice(0, 8).map((b) => { const x = desconto(b); return `<button type="button" class="opt ${b.id === sel.id ? 'on' : ''}" data-act="fin-sel" data-id="${b.id}">
        <span>${mLab(b.month)} · ${esc(b.label)}</span><b>${brl(x.vp)}</b></button>`; }).join('')}</div>
      <div class="card fmsg" style="font-size:13px">${d.semJuros ? 'Esse cartão está sem juros informados: edite o cartão pra estimar o desconto.' : `Parcela de ${brl(sel.amount)}, ${d.k} ${d.k === 1 ? 'mês' : 'meses'} antes: deve sair por ~${brl(d.vp)}. Economia de ~<b>${brl(d.eco)}</b> em juros.`}</div>
      <form class="stack" data-form="fin-ante" data-id="${sel.id}">
        ${money('Valor que o app cobrou', 'valor', d.vp)}
        <button class="btn full">Antecipei</button></form>`;
  }
  if (t === 'fin-bill' || t === 'fin-bill-new') {
    const b = t === 'fin-bill' ? F.bills.find((x) => x.id === sh.id) : { card: sh.id, month: mesAtual(), label: '', amount: 0, note: '', parc: false };
    if (!b) return '';
    return `<h2>${t === 'fin-bill' ? 'Lançamento' : 'Novo lançamento'} · ${esc(card(b.card).name)}</h2>
      ${b.plan ? '<p class="small muted" style="margin:0">Faz parte de um parcelamento: pra mudar todas as parcelas, edite o parcelamento.</p>' : ''}
      <form class="stack" data-form="fin-bill" data-id="${b.id || ''}" data-card="${b.card}">
        ${field('Descrição', 'label', b.label, 'required placeholder="ex.: Fatura mar/27, Parcela Shein"')}
        <div class="two"><label class="field">Mês do vencimento<input type="month" name="month" required value="${b.month}"></label>
        ${money('Valor', 'amount', b.amount)}</div>
        ${field('Observação', 'note', b.note, 'placeholder="ex.: conferir valor final"')}
        <label class="ck"><input type="checkbox" name="parc" ${b.parc ? 'checked' : ''}> É parcela (dá pra antecipar)</label>
        <button class="btn full">Salvar</button></form>
      ${t === 'fin-bill' ? `<div class="actions">${b.paid ? `<button class="btn ghost" data-act="fin-toggle" data-id="${b.id}">Desmarcar pago</button>` : ''}<button class="btn danger" data-act="fin-bill-del" data-id="${b.id}">Apagar</button></div>` : ''}`;
  }
  if (t === 'fin-card' || t === 'fin-card-new') {
    const c = t === 'fin-card' ? card(sh.id) : { name: '', due: 10, close: '', rate: '', gen: 'o' };
    return `<h2>${t === 'fin-card' ? 'Cartão' : 'Novo cartão'}</h2>
      <form class="stack" data-form="fin-card" data-id="${t === 'fin-card' ? c.id : ''}">
        ${field('Nome', 'name', c.name, 'required')}
        <div class="two">${field('Vence dia', 'due', c.due, 'inputmode="numeric" required')}${field('Fecha dia', 'close', c.close || '', 'inputmode="numeric"')}</div>
        ${field('Juros do parcelamento (% ao mês)', 'rate', c.rate ? String(c.rate).replace('.', ',') : '', 'inputmode="decimal" placeholder="ex.: 11,75"')}
        <label class="field">Nos marcos<select name="gen"><option value="o" ${c.gen !== 'a' ? 'selected' : ''}>“${esc(c.name || 'Nubank')} quitado”</option><option value="a" ${c.gen === 'a' ? 'selected' : ''}>“${esc(c.name || 'Riachuelo')} quitada”</option></select></label>
        <button class="btn full">Salvar</button></form>
      ${t === 'fin-card' ? `<button class="btn ghost" data-act="sheet" data-type="fin-plan-new" data-id="${c.id}">${ic('plus', 16)} Parcelamento</button>
        <button class="btn danger" data-act="fin-card-del" data-id="${c.id}">Apagar cartão e lançamentos</button>` : ''}`;
  }
  if (t === 'fin-plan' || t === 'fin-plan-new') {
    const p = t === 'fin-plan' ? F.plans.find((x) => x.id === sh.id) : { card: sh.id, label: 'Parcelamento', fatura: 0, entrada: 0, entradaMes: mesAtual(), n: 3, parcela: 0, start: addM(mesAtual(), 1), nota: '' };
    if (!p) return '';
    const est = estimativa(p);
    return `<h2>${esc(p.label)}</h2>
      ${p.nota ? `<p class="small muted" style="margin:0;line-height:1.45">${esc(p.nota)}</p>` : ''}
      <form class="stack" data-form="fin-plan" data-id="${p.id || ''}" data-card="${p.card}">
        ${field('Nome', 'label', p.label, 'required')}
        <div class="two">${money('Valor da fatura parcelada', 'fatura', p.fatura)}${money('Entrada', 'entrada', p.entrada)}</div>
        <div class="two"><label class="field">Mês da entrada<input type="month" name="entradaMes" value="${p.entradaMes || ''}"></label>
        <label class="field">1ª parcela em<input type="month" name="start" required value="${p.start}"></label></div>
        <div class="two">${field('Nº de parcelas', 'n', p.n, 'inputmode="numeric" required')}${money('Valor da parcela', 'parcela', p.parcela || '')}</div>
        <span class="small muted" style="margin-top:-6px">${est ? `Deixe a parcela vazia pra estimar pelos juros do cartão (hoje: ${brl(est)}).` : 'Preencha o valor da parcela.'} Parcelas já pagas não mudam.</span>
        <button class="btn full">Salvar</button></form>
      ${t === 'fin-plan' ? `<button class="btn danger" data-act="fin-plan-del" data-id="${p.id}">Apagar parcelamento</button>` : ''}`;
  }
  if (t === 'fin-income' || t === 'fin-income-new') {
    const i = t === 'fin-income' ? F.incomes.find((x) => x.id === sh.id) : { name: '', kind: 'variavel', monthly: 0, weekly: 0, start: mesAtual(), certa: false, obs: '' };
    if (!i) return '';
    return `<h2>${t === 'fin-income' ? esc(i.name) : 'Nova fonte de renda'}</h2>
      <form class="stack" data-form="fin-income" data-id="${i.id || ''}">
        ${field('Nome', 'name', i.name, 'required')}
        <label class="field">Tipo<select name="kind"><option value="fixa" ${i.kind === 'fixa' ? 'selected' : ''}>Fixa</option><option value="variavel" ${i.kind === 'variavel' ? 'selected' : ''}>Variável</option></select></label>
        <div class="two">${money('Por mês', 'monthly', i.monthly)}${money('Por semana (opcional)', 'weekly', i.weekly || '')}</div>
        <div class="two"><label class="field">A partir de<input type="month" name="start" value="${i.start || ''}"></label>
        <label class="field">Até (opcional)<input type="month" name="end" value="${i.end || ''}"></label></div>
        ${field('Observação', 'obs', i.obs, 'placeholder="ex.: data de início a confirmar"')}
        <label class="ck"><input type="checkbox" name="certa" ${i.certa ? 'checked' : ''}> É certa</label>
        <button class="btn full">Salvar</button></form>
      ${t === 'fin-income' ? `<button class="btn danger" data-act="fin-income-del" data-id="${i.id}">Apagar</button>` : ''}`;
  }
  if (t === 'fin-receive') {
    const vs = F.incomes;
    return `<h2>Registrar entrada</h2>
      <form class="stack" data-form="fin-receive">
        <label class="field">De onde veio<select name="src">${vs.map((i) => `<option value="${i.id}">${esc(i.name)}${i.weekly ? ` (${brl(i.weekly)}/semana)` : ''}</option>`).join('')}<option value="outra">Outra / extra</option></select></label>
        <div class="two">${money('Valor', 'amount', '')}<label class="field">Dia<input type="date" name="date" value="${hoje()}"></label></div>
        ${field('Observação (opcional)', 'note', '')}
        <button class="btn full">Registrar</button></form>`;
  }
  if (t === 'fin-suggest') {
    const sg = sugestao(sh.amount);
    return `<h2>Pra onde vai ${brl(sh.amount)}?</h2>
      <p class="small muted" style="margin:0">Seguindo a ordem da Fase 2.</p>
      <div class="list" style="padding:2px 14px">${sg.passos.map((p, n) => `<div class="li" style="align-items:flex-start">
        <span class="badge" style="width:28px;height:28px;font-size:13px;border-radius:9px">${n + 1}</span>
        <div class="grow"><div class="t" style="font-size:14px">${esc(p.t)}</div><div class="m">${esc(p.d)}</div></div>
        <b style="flex:none">${brl(p.v)}</b></div>`).join('')}
        ${sg.resto > 0 ? `<div class="li"><span class="badge" style="width:28px;height:28px;font-size:13px;border-radius:9px">${sg.passos.length + 1}</span><div class="grow"><div class="t" style="font-size:14px">Guardar o resto</div><div class="m">junta com a próxima entrada pra antecipar mais uma parcela</div></div><b>${brl(sg.resto)}</b></div>` : ''}
      </div>
      ${sg.economia > 0 ? `<div class="card fmsg">${ic('trophy', 18, '#16723D', 2.2)}<span>Antecipando, você economiza <b>${brl(sg.economia)}</b> em juros.</span></div>` : ''}
      <div class="actions"><button class="btn" style="flex:1" data-act="fin-apply" data-v="${sh.amount}">Fiz isso</button><button class="btn ghost" data-act="close-sheet">Agora não</button></div>
      <span class="small muted">“Fiz isso” soma a reserva e marca as antecipações como pagas.</span>`;
  }
  if (t === 'fin-forecast') {
    const m = sh.m || mesAtual();
    return `<h2>Previsão de entradas</h2>
      <p class="small muted" style="margin:0;line-height:1.45">Use quando só uma parte for certa num mês (ex.: dezembro, só R$ 800). Vazio = soma das fontes de renda (${brl(sum(F.incomes.filter((i) => (!i.start || i.start <= m) && (!i.end || m <= i.end)), (i) => i.monthly))}).</p>
      <form class="stack" data-form="fin-forecast">
        <div class="two"><label class="field">Mês<input type="month" name="m" value="${m}" required></label>${money('Valor certo', 'v', F.overrides[m] ?? '')}</div>
        <button class="btn full">Salvar</button></form>`;
  }
  if (t === 'fin-gasto' || t === 'fin-entra' || t === 'fin-sobra') {
    const x = t === 'fin-sobra' ? (F.sobra || []).find((y) => y.id === sh.id) : { tipo: t === 'fin-entra' ? 'entrada' : 'gasto', desc: '', valor: '', date: hoje() };
    if (!x) return '';
    const ent = x.tipo === 'entrada';
    return `<h2>${t === 'fin-sobra' ? (ent ? 'Editar entrada' : 'Editar gasto') : ent ? 'Entrou na sobra' : 'Anotar gasto no Pix'}</h2>
      ${t === 'fin-gasto' ? `<p class="small muted" style="margin:0">Disponível agora: <b>${brl(sobra().saldo)}</b></p>` : ''}
      <form class="stack" data-form="fin-sobra" data-id="${x.id || ''}" data-tipo="${x.tipo}">
        ${field(ent ? 'De onde veio' : 'Com o que gastou', 'desc', x.desc, ent ? 'placeholder="ex.: sobrou depois das contas"' : 'placeholder="ex.: ração da hamster" required')}
        <div class="two">${money('Valor', 'valor', x.valor)}<label class="field">Data<input type="date" name="date" value="${x.date}" required></label></div>
        <button class="btn full">Salvar</button></form>
      ${t === 'fin-sobra' ? `<button class="btn danger" data-act="fin-sobra-del" data-id="${x.id}">Apagar</button>` : ''}`;
  }
  if (t === 'fin-reserva') {
    return `<h2>Reserva pro mês seguinte</h2><form class="stack" data-form="fin-reserva">
      ${money('Quanto tem guardado agora', 'v', F.settings.reserva || 0)}<button class="btn full">Salvar</button></form>`;
  }
  if (t === 'fin-settings') {
    const s = F.settings;
    return `<h2>Ajustes</h2><form class="stack" data-form="fin-settings">
      <div class="two"><label class="field">Meta pra ficar livre<input type="date" name="meta" value="${s.meta}"></label>
      <label class="field">Sem cartão desde<input type="date" name="semCartao" value="${s.semCartao}"></label></div>
      <div class="two">${money('Gastos do mês (p/ meta da reserva)', 'gastosMes', s.gastosMes || '')}${money('Reserva de emergência guardada', 'emergencia', s.emergencia || 0)}</div>
      <button class="btn full">Salvar</button></form>
      <button class="btn danger" data-act="fin-reset">Recomeçar do zero (apaga tudo de Finanças)</button>`;
  }
  return '';
}

/* ---------- ações ---------- */
export function act(el, a, id) {
  const S = C.S;
  if (a === 'fin-tab') { ui.tab = el.dataset.v; return C.render(); }
  if (a === 'fin-cal') { ui.cal += Number(el.dataset.v); return C.render(); }
  if (a === 'fin-bar') { ui.bar = el.dataset.m; return C.render(); }
  if (a === 'fin-open') { ui.open = ui.open === id ? null : id; return C.render(); }
  if (a === 'fin-sel') { S.ui.sheet.sel = id; return C.render(); }
  if (a === 'close-sheet') { S.ui.sheet = null; return C.render(); }
  if (a === 'fin-phase') { F.phases[id] = !(F.phases[id] || auto(id)); save(); return C.render(); }
  if (a === 'fin-toggle') {
    const b = F.bills.find((x) => x.id === id);
    if (b.paid) { b.paid = null; b.paidAmount = 0; b.saved = 0; save(); if (S.ui.sheet) S.ui.sheet = null; return C.render(); }
    pagar(b, b.amount, 'pagamento'); return comemorar();
  }
  if (a === 'fin-cal-pay') {
    const bs = F.bills.filter((b) => b.card === el.dataset.card && b.month === el.dataset.m && b.amount > 0);
    if (bs.every((b) => b.paid)) { bs.forEach((b) => { b.paid = null; b.paidAmount = 0; b.saved = 0; }); save(); return C.render(); }
    bs.filter((b) => !b.paid).forEach((b) => pagar(b, b.amount, 'pagamento'));
    return comemorar(`${card(el.dataset.card).name} pago!`);
  }
  if (a === 'fin-usei') {
    if (!C.confirmTwice(el)) return;
    const R = resumo();
    F.settings.recorde = Math.max(F.settings.recorde || 0, R.semCartao);
    F.settings.semCartao = hoje();
    save(); C.render();
    return C.toast('Tudo bem, recomeça hoje', 'amanhã já é 1 dia de novo', 'pix');
  }
  if (a === 'fin-log-del') { F.log = F.log.filter((l) => l.id !== id); save(); return C.render(); }
  if (a === 'fin-apply') {
    const sg = sugestao(Number(el.dataset.v));
    sg.passos.forEach((p) => {
      if (p.reserva) F.settings.reserva = r2((F.settings.reserva || 0) + p.reserva);
      if (p.ante) pagar(p.ante.b, p.ante.vp, 'antecipacao', p.ante.eco);
    });
    S.ui.sheet = null;
    return comemorar(sg.economia > 0 ? `${brl(sg.economia)} de juros economizados` : 'Dinheiro no lugar certo');
  }
  const del = { 'fin-bill-del': 'bills', 'fin-income-del': 'incomes', 'fin-sobra-del': 'sobra' }[a];
  if (del) { if (!C.confirmTwice(el)) return; F[del] = F[del].filter((x) => x.id !== id); S.ui.sheet = null; save(); return C.render(); }
  if (a === 'fin-plan-del') {
    if (!C.confirmTwice(el)) return;
    F.plans = F.plans.filter((p) => p.id !== id); F.bills = F.bills.filter((b) => b.plan !== id || b.paid);
    S.ui.sheet = null; save(); return C.render();
  }
  if (a === 'fin-card-del') {
    if (!C.confirmTwice(el)) return;
    F.cards = F.cards.filter((c) => c.id !== id); F.bills = F.bills.filter((b) => b.card !== id); F.plans = F.plans.filter((p) => p.card !== id);
    S.ui.sheet = null; save(); return C.render();
  }
  if (a === 'fin-reset') {
    if (!C.confirmTwice(el)) return;
    seed(F.inicial); S.ui.sheet = null; save(); return C.render();
  }
}

export function submit(f, v) {
  const S = C.S;
  const kind = f.dataset.form;
  const id = f.dataset.id;
  const fechar = () => { S.ui.sheet = null; save(); C.render(); };
  if (kind === 'fin-pay' || kind === 'fin-ante') {
    const b = F.bills.find((x) => x.id === id);
    const valor = num(v.valor);
    if (!(valor > 0)) return C.toast('Coloque o valor pago', '', 'x');
    S.ui.sheet = null;
    if (kind === 'fin-ante') pagar(b, valor, 'antecipacao', b.amount - valor);
    else pagar(b, valor, 'pagamento');
    return comemorar(kind === 'fin-ante' && b.saved > 0 ? `Antecipou e economizou ${brl(b.saved)}!` : '');
  }
  if (kind === 'fin-bill') {
    const data = { label: v.label.trim(), month: v.month, amount: num(v.amount), note: v.note.trim(), parc: !!v.parc };
    if (id) Object.assign(F.bills.find((x) => x.id === id), data, { tbd: data.amount ? false : undefined });
    else F.bills.push({ id: nid(), card: f.dataset.card, paid: null, paidAmount: 0, saved: 0, ...data });
    return fechar();
  }
  if (kind === 'fin-card') {
    const data = { name: v.name.trim(), due: Math.min(28, Math.max(1, parseInt(v.due, 10) || 10)), close: parseInt(v.close, 10) || 0, rate: num(v.rate), gen: v.gen };
    if (id) Object.assign(card(id), data);
    else F.cards.push({ id: nid(), color: ['#7C9FD6', '#C9A0DC', '#8FBF9F', '#E3B26B'][F.cards.length % 4], ...data });
    F.plans.filter((p) => p.card === id && !(p.parcela > 0)).forEach(regen); // juros mudou: reestima
    return fechar();
  }
  if (kind === 'fin-plan') {
    const data = { label: v.label.trim(), fatura: num(v.fatura), entrada: num(v.entrada), entradaMes: v.entradaMes, start: v.start, n: Math.max(0, parseInt(v.n, 10) || 0), parcela: num(v.parcela) };
    let p = F.plans.find((x) => x.id === id);
    if (p) Object.assign(p, data);
    else { p = { id: nid(), card: f.dataset.card, nota: '', ...data }; F.plans.push(p); }
    regen(p);
    return fechar();
  }
  if (kind === 'fin-income') {
    const data = { name: v.name.trim(), kind: v.kind, monthly: num(v.monthly), weekly: num(v.weekly), start: v.start, end: v.end || '', obs: v.obs.trim(), certa: !!v.certa };
    if (id) Object.assign(F.incomes.find((x) => x.id === id), data);
    else F.incomes.push({ id: nid(), ...data });
    return fechar();
  }
  if (kind === 'fin-receive') {
    const amount = num(v.amount);
    if (!(amount > 0)) return C.toast('Coloque o valor', '', 'x');
    const inc = F.incomes.find((i) => i.id === v.src);
    F.log.push({ id: nid(), date: v.date || hoje(), income: v.src, name: inc ? inc.name : 'Extra', amount, note: v.note.trim() });
    save();
    if (!inc || inc.kind === 'variavel') { S.ui.sheet = { type: 'fin-suggest', amount }; C.render(); }
    else fechar();
    return C.toast('Entrada registrada', `+${brl(amount)}`, 'check');
  }
  if (kind === 'fin-forecast') {
    if (String(v.v).trim() === '') delete F.overrides[v.m]; else F.overrides[v.m] = num(v.v);
    return fechar();
  }
  if (kind === 'fin-sobra') {
    const valor = num(v.valor);
    if (!(valor > 0)) return C.toast('Coloque o valor', '', 'x');
    F.sobra = F.sobra || [];
    const data = { desc: v.desc.trim(), valor, date: v.date || hoje() };
    if (id) Object.assign(F.sobra.find((x) => x.id === id), data);
    else F.sobra.push({ id: nid(), tipo: f.dataset.tipo, ...data });
    fechar();
    const sd = sobra().saldo;
    return id ? null : f.dataset.tipo === 'gasto' ? C.toast('Gasto anotado', `sobram ${brl(sd)}`, 'check') : C.toast('Entrada na sobra', `agora tem ${brl(sd)}`, 'check');
  }
  if (kind === 'fin-reserva') { F.settings.reserva = num(v.v); return fechar(); }
  if (kind === 'fin-settings') {
    Object.assign(F.settings, { meta: v.meta || F.settings.meta, semCartao: v.semCartao || F.settings.semCartao, gastosMes: num(v.gastosMes), emergencia: num(v.emergencia) });
    return fechar();
  }
}
