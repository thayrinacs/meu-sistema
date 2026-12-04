// Sobe a faculdade (2º período) do PC pro Meu Sistema.
// Uso:  node importar.mjs            -> só mostra o plano (não envia nada)
//       node importar.mjs --enviar   -> pede e-mail e senha e envia
// Pode rodar de novo sem medo: o que já foi enviado é pulado.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const SUPABASE_URL = 'https://bpjbqhbijtxebmbntqey.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TlLl-aAjaruyvOaT6isrAg_6G1SZmV_';
const D = 'C:/Users/thayr/Desktop';
const SEM = '2º período';

const MATERIAS = [
  { name: 'Álgebra p/ Computação', short: 'ÁL' },
  { name: 'Arquitetura de Computadores', short: 'AC' },
  { name: 'Sistemas Operacionais', short: 'SO' },
  { name: 'Lab. de Programação', short: 'LP' },
  { name: 'Engenharia de Requisitos', short: 'ER' },
  { name: 'Marketing Digital (EAD)', short: 'MD' },
];

const B1 = '1º bimestre', B2 = '2º bimestre', REC = 'Recuperação', G = 'Geral';
// bimestre da Álgebra pelo mês no nome do PDF da professora ("8  12.08 ...")
const algBim = (f) => {
  if (/recupera/i.test(f)) return REC;
  const m = f.match(/^(\d+)\s/);
  if (m) return Number(m[1]) <= 9 ? B1 : B2;
  return /DOC-202609/.test(f) ? B1 : B2;
};

// [pasta ou arquivo, matéria, bimestre (texto ou função), recursivo?]
const FONTES = [
  // Arquitetura primeiro: assim as cópias da recuperação contam como 2º bimestre
  [`${D}/Arquit. 2 bim`, 'AC', B2, true],
  [`${D}/FACULDADE/Apostila de Estudo`, 'AC', B2, true],
  [`${D}/Transcrições - Estudo da 11ª Semana (ArqComp I)`, 'AC', B2, true],
  [`${D}/RECUPERAÇÃO ARQCOMP (08-12)`, 'AC', REC, true],
  [`${D}/FACULDADE/PLANO GERAL - Recuperacao das 3 materias (25-11 a 08-12).pdf`, 'AC', REC],
  [`${D}/FACULDADE/Cronograma de Recuperacao - 13 dias (Algebra e Arquitetura).pdf`, 'AC', REC],

  [`${D}/FACULDADE/AULAS ALGEBRA PARA COMPUTAÇÃO`, 'ÁL', algBim, false],
  [`${D}/FACULDADE/AULAS ALGEBRA PARA COMPUTAÇÃO/Apostila de Estudo`, 'ÁL', (f) => (/recupera/i.test(f) ? REC : B2), true],
  [`${D}/Algebra - para o grupo`, 'ÁL', algBim, true],
  [`${D}/Simulado 2 bim - Algebra para Computacao.pdf`, 'ÁL', B2],
  [`${D}/FACULDADE/Cronograma de Recuperacao - 13 dias (Algebra e Arquitetura).pdf`, 'ÁL', REC],
  [`${D}/FACULDADE/PLANO GERAL - Recuperacao das 3 materias (25-11 a 08-12).pdf`, 'ÁL', REC],

  [`${D}/FACULDADE/LAB. DE PROGRAMAÇÃO`, 'LP', B1, true],
  [`${D}/Laboratório de programação - 1BIM.pdf`, 'LP', B1],
  [`${D}/aula 2bim`, 'LP', (f) => (/REC|Revisao Final|Dia 1/i.test(f) ? REC : B2), true],
  [`${D}/FACULDADE/PLANO GERAL - Recuperacao das 3 materias (25-11 a 08-12).pdf`, 'LP', REC],

  [`${D}/FACULDADE/SISTEMAS OPERACIONAIS`, 'SO', (f) => (/projeto|bimestre/i.test(f) ? B2 : G), false],
  [`${D}/Materiais Projeto SO`, 'SO', B2, true],
  ['ZIP:' + `${D}/FACULDADE/SISTEMAS OPERACIONAIS/Projeto 2 Bim - Grupo`, 'SO', B2],
  ['ZIP:' + `${D}/FACULDADE/Sistemas Operacionais - Overleaf e Resumo Linux`, 'SO', B2],

  [`${D}/FACULDADE/ENGENHARIA DE REQUISITOS`, 'ER', G, true],

  ['C:/Users/thayr/Downloads/PDFs/atividade marketing thayrina_stange.pdf', 'MD', G],
  ['C:/Users/thayr/Downloads/PDFs/Atividade_Marketing_Digital.pdf', 'MD', G],
];

// o .zip antigo do projeto é trocado pelo zip novo da pasta; desktop.ini é lixo do Windows
const PULAR = [/desktop\.ini$/i, /Projeto 2 Bim - Grupo\.zip$/i];

function tipo(nome) {
  if (/revis|simulado|resum|apostila|cola |caderno|cronograma|plano|diagn|guia|nota de aula|mapeamento|m[oó]dulo|sprint|^D\d\d |comece aqui|postit|transcri/i.test(nome)) return 'resumo';
  if (/prova|teste \d|gabarito|AV\d|1BIM/i.test(nome)) return 'prova';
  if (/projeto|atividade|trabalho|enunciado|especifica|ERS/i.test(nome)) return 'trabalho';
  return 'aula';
}

const MIME = { pdf: 'application/pdf', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain', md: 'text/markdown', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

function achar(p) {
  if (fs.existsSync(p)) return p;
  const dir = path.dirname(p), alvo = path.basename(p).normalize('NFC');
  const hit = fs.existsSync(dir) && fs.readdirSync(dir).find((n) => n.normalize('NFC') === alvo);
  return hit ? path.join(dir, hit) : p;
}

function listar(p, rec) {
  p = achar(p);
  if (!fs.existsSync(p)) { console.log('  (não achei)', p); return []; }
  if (fs.statSync(p).isFile()) return [p];
  return fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(p, e.name);
    if (e.isDirectory()) return rec ? listar(full, rec) : [];
    return [full];
  });
}

function zipar(pasta) {
  const out = path.join(os.tmpdir(), `meu-sistema-${path.basename(pasta)}.zip`);
  if (!fs.existsSync(out)) {
    execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path "${pasta}\\*" -DestinationPath "${out}" -Force`]);
  }
  return { file: out, titulo: path.basename(pasta) + ' (pasta compactada)' };
}

// monta o plano
const plano = [];
const vistos = new Set();
for (const [src, mat, bim, rec] of FONTES) {
  let arquivos;
  if (src.startsWith('ZIP:')) {
    const z = zipar(src.slice(4));
    arquivos = [{ file: z.file, titulo: z.titulo }];
  } else {
    arquivos = listar(src, rec).map((f) => ({ file: f, titulo: path.basename(f).replace(/\.[^.]+$/, '') }));
  }
  for (const a of arquivos) {
    if (PULAR.some((r) => r.test(a.file))) continue;
    const buf = fs.readFileSync(a.file);
    const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
    if (vistos.has(mat + hash)) continue; // cópia repetida na mesma matéria
    vistos.add(mat + hash);
    const nome = path.basename(a.file);
    const b = typeof bim === 'function' ? bim(nome) : bim;
    plano.push({ ...a, mat, bim: b, kind: tipo(nome), size: buf.length, hash, nome });
  }
}

const porMat = {};
plano.forEach((p) => { (porMat[p.mat] ||= []).push(p); });
for (const m of MATERIAS) {
  const l = porMat[m.short] || [];
  console.log(`\n${m.name}: ${l.length} arquivos`);
  for (const b of [B1, B2, REC, G]) {
    const x = l.filter((p) => p.bim === b);
    if (x.length) console.log(`  ${b}: ${x.length}  (${x.slice(0, 3).map((p) => p.titulo).join(' / ')}${x.length > 3 ? ' …' : ''})`);
  }
}
const total = plano.reduce((a, p) => a + p.size, 0);
console.log(`\nTOTAL: ${plano.length} arquivos, ${(total / 1048576).toFixed(0)} MB`);
const grandes = plano.filter((p) => p.size > 50 * 1048576);
if (grandes.length) console.log('ATENÇÃO, maiores que 50 MB (não sobem):', grandes.map((g) => g.nome));
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'plano.json'),
  JSON.stringify(plano.map(({ titulo, mat, bim, kind, size, file }) => ({ titulo, mat, bim, kind, size, file })), null, 1));

if (!process.argv.includes('--enviar')) { console.log('\n(só o plano; nada foi enviado)'); process.exit(0); }

// ---------- envio ----------
function perguntar(q, oculto = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (oculto) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); else process.stdout.write(''); };
  return new Promise((r) => rl.question(q, (a) => { rl.close(); if (oculto) process.stdout.write('\n'); r(a.trim()); }));
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
console.log('\nEntre com a conta do Meu Sistema (a senha não aparece enquanto digita):');
const email = await perguntar('E-mail: ');
const senha = await perguntar('Senha: ', true);
const { data: login, error: errLogin } = await sb.auth.signInWithPassword({ email, password: senha });
if (errLogin) { console.log('Não entrou:', errLogin.message); process.exit(1); }
const uid = login.user.id;
console.log('Entrou! Enviando…\n');

// matérias: cria as que faltam
const { data: subs } = await sb.from('subjects').select('*');
const idMat = {};
for (const [i, m] of MATERIAS.entries()) {
  let s = subs.find((x) => x.name === m.name && x.semester === SEM);
  if (!s) ({ data: s } = await sb.from('subjects').insert({ name: m.name, short: m.short, semester: SEM, position: i }).select().single());
  idMat[m.short] = s.id;
}

// o que já está lá: precisa ter o item NA MATÉRIA e o arquivo no Storage
const { data: ja } = await sb.from('items').select('file_path, subject_id');
const existentes = new Set(ja.map((x) => x.subject_id + x.file_path));
const { data: noStorage } = await sb.storage.from('faculdade').list(uid, { limit: 10000 });
const arquivos = new Set((noStorage || []).map((o) => `${uid}/${o.name}`));
let ok = 0, pulou = 0, erro = 0;
for (const [n, p] of plano.entries()) {
  const safe = p.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');
  const dest = `${uid}/${p.hash}-${safe}`;
  const temItem = existentes.has(idMat[p.mat] + dest);
  if (temItem && arquivos.has(dest)) { pulou++; continue; }
  const ext = p.nome.split('.').pop().toLowerCase();
  process.stdout.write(`[${n + 1}/${plano.length}] ${p.titulo.slice(0, 60)}… `);
  if (!arquivos.has(dest)) {
    const up = await sb.storage.from('faculdade').upload(dest, fs.readFileSync(p.file), { contentType: MIME[ext] || 'application/octet-stream', upsert: true });
    if (up.error) { erro++; console.log('ERRO:', up.error.message); continue; }
    arquivos.add(dest);
  }
  if (temItem) { ok++; console.log('arquivo reposto'); continue; }
  if (process.argv.includes('--so-repor')) { console.log('(item apagado por você, não recriei)'); continue; }
  const ins = await sb.from('items').insert({ subject_id: idMat[p.mat], bimester: p.bim, kind: p.kind, title: p.titulo, file_path: dest, file_size: p.size });
  if (ins.error) { erro++; console.log('ERRO:', ins.error.message); continue; }
  existentes.add(idMat[p.mat] + dest); ok++; console.log('ok');
}
console.log(`\nPRONTO: ${ok} enviados, ${pulou} já estavam lá, ${erro} com erro.`);
if (erro) console.log('Pode rodar de novo: ele tenta só os que faltaram.');
