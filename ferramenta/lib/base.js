import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const lerJson = (p, padrao) => fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : padrao;
export const gravarJson = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 1) + '\n'); };
export const sha = (...partes) => { const h = crypto.createHash('sha256'); for (const p of partes) h.update(p).update('\0'); return h.digest('hex'); };
export const n3 = x => Number(x.toFixed(3));
export const slug = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Chaves só do .env desta pasta (ou do ambiente). O valor nunca é impresso.
export function chave(nome) {
  if (!process.env[nome] && fs.existsSync(path.join(RAIZ, '.env'))) process.loadEnvFile(path.join(RAIZ, '.env'));
  const v = (process.env[nome] ?? '').trim();
  if (!v) throw new Error(`Falta ${nome} no arquivo .env desta pasta.`);
  return v;
}
export const semChave = (texto, k) => String(texto).replaceAll(k, '[oculta]').slice(0, 400);

export function rodar(cmd, args, { cwd, binario = false } = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: binario ? 'buffer' : 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw new Error(`${cmd} não encontrado (${r.error.message})`);
  if (r.status !== 0) throw new Error(`${cmd} falhou: ${String(r.stderr).trim().slice(-500)}`);
  return binario ? r.stdout : r.stdout.trim();
}
export const ffmpeg = (args, o) => rodar('ffmpeg', ['-v', 'error', '-y', ...args], o);
export const duracao = arq => Number(rodar('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', arq]));

export function abrirEpisodio(nome) {
  if (!nome || slug(nome) !== nome) throw new Error('Diga o nome da pasta do episódio (letras minúsculas, números e hífen).');
  const dir = path.join(RAIZ, 'episodios', nome), arq = path.join(dir, 'episodio.json');
  if (!fs.existsSync(arq)) throw new Error(`Não achei ${path.relative(RAIZ, arq)}.`);
  const ep = validar(JSON.parse(fs.readFileSync(arq, 'utf8')));
  return { nome, dir, ...ep, em: (...p) => path.join(dir, ...p) };
}

export function validar(ep) {
  const erros = [], ids = new Set();
  if (!ep.falas?.length) erros.push('sem "falas"');
  if (!ep.cenas?.length) erros.push('sem "cenas"');
  for (const x of [...(ep.falas ?? []), ...(ep.cenas ?? []), ...(ep.camadas ?? [])]) {
    if (!x.id || slug(x.id) !== x.id) erros.push(`id inválido: "${x.id}"`);
    if (ids.has(x.id)) erros.push(`id repetido: "${x.id}"`); ids.add(x.id);
  }
  for (const f of ep.falas ?? []) if (!f.quem || !f.texto?.trim()) erros.push(`fala ${f.id} sem "quem" ou "texto"`);
  for (const c of [...(ep.cenas ?? []), ...(ep.camadas ?? [])]) if (!c.prompt?.trim()) erros.push(`${c.id} sem "prompt"`);
  const falas = new Set((ep.falas ?? []).map(f => f.id)), camadas = new Set((ep.camadas ?? []).map(c => c.id));
  (ep.cenas ?? []).forEach((c, i) => {
    if (i && !falas.has(c.comeca?.fala)) erros.push(`cena ${c.id}: "comeca.fala" não existe`);
    for (const k of c.camadas ?? []) { if (!camadas.has(k.imagem)) erros.push(`cena ${c.id}: camada "${k.imagem}" não existe`); if (!falas.has(k.em?.fala)) erros.push(`cena ${c.id}: camada sem "em.fala"`); }
  });
  if (erros.length) throw new Error('episodio.json com problema:\n- ' + erros.join('\n- '));
  return ep;
}

// PERSONAGENS.md é a fonte única das aparências e dos estilos: título "### Nome" seguido de um bloco ```texto```.
export function lerPersonagens(md) {
  const r = {};
  for (const m of md.matchAll(/^###\s+(.+?)\s*\n```[^\n]*\n([\s\S]*?)\n```/gm)) r[slug(m[1])] = m[2].trim();
  return r;
}
export const personagensDoCanal = () => lerPersonagens(fs.readFileSync(path.join(RAIZ, 'PERSONAGENS.md'), 'utf8').replace(/\r/g, ''));
