import fs from 'node:fs';
import { chave, semChave, gravarJson, n3 } from './base.js';
import { posicoesDoEpisodio } from './voz.js';

const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const palavrasDe = t => t.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(p => norm(p));

// Casa as palavras do texto aprovado com as que o Whisper ouviu; o que ele errou ou pulou ganha tempo pelos vizinhos.
export function alinhar(texto, ouvidas, inicio, fim) {
  const A = texto.map(norm), B = ouvidas.map(o => norm(o.texto)), D = Array.from({ length: A.length + 1 }, (_, i) => Array.from({ length: B.length + 1 }, (_, j) => i + j));
  const troca = (a, b) => a === b ? 0 : a[0] === b[0] ? 0.6 : 1.2;
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + troca(A[i - 1], B[j - 1]));
  const par = Array(A.length).fill(null);
  for (let i = A.length, j = B.length; i && j;) {
    if (D[i][j] === D[i - 1][j - 1] + troca(A[i - 1], B[j - 1])) { par[--i] = ouvidas[--j]; } else if (D[i][j] === D[i - 1][j] + 1) i--; else j--;
  }
  return texto.map((t, i) => {
    if (par[i]) return { texto: t, inicio: n3(par[i].inicio), fim: n3(par[i].fim) };
    let a = i; while (a >= 0 && !par[a]) a--; let b = i; while (b < par.length && !par[b]) b++;
    const t0 = a >= 0 ? par[a].fim : inicio, t1 = Math.max(t0, b < par.length ? par[b].inicio : fim), passo = (t1 - t0) / (b - a - 1);
    return { texto: t, inicio: n3(t0 + passo * (i - a - 1)), fim: n3(t0 + passo * (i - a)), estimado: true };
  });
}

export async function marcarTempo(ep) {
  const k = chave('GROQ_API_KEY'), fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(ep.em('narracao.mp3'))], { type: 'audio/mpeg' }), 'narracao.mp3');
  for (const [a, b] of [['model', 'whisper-large-v3'], ['response_format', 'verbose_json'], ['timestamp_granularities[]', 'word'], ['temperature', '0'], ['language', 'pt']]) fd.append(a, b);
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${k}` }, body: fd, signal: AbortSignal.timeout(90000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`Groq HTTP ${r.status}: ${semChave(t, k)}`);
  const ouvidas = (JSON.parse(t).words ?? []).map(w => ({ texto: w.word.trim(), inicio: w.start, fim: w.end }));
  const falas = casarFalas(ep.falas, posicoesDoEpisodio(ep), ouvidas);
  gravarJson(ep.em('tempos.json'), falas);
  const todas = falas.flatMap(f => f.palavras), est = todas.filter(p => p.estimado).length;
  if (est > todas.length * 0.25) throw new Error(`O Whisper só reconheceu ${todas.length - est} de ${todas.length} palavras. Ouça a narração antes de seguir.`);
  return { total: todas.length, estimadas: est };
}
export function casarFalas(falas, pos, ouvidas) {
  return falas.map((f, i) => {
    const ini = i ? (pos[i - 1].fim + pos[i].inicio) / 2 : -1, fim = i < pos.length - 1 ? (pos[i].fim + pos[i + 1].inicio) / 2 : Infinity;
    const minhas = ouvidas.filter(o => { const m = (o.inicio + o.fim) / 2; return m >= ini && m < fim; });
    return { id: f.id, inicio: n3(pos[i].inicio), fim: n3(pos[i].fim), palavras: alinhar(palavrasDe(f.texto), minhas, pos[i].inicio, pos[i].fim) };
  });
}

// { fala, trecho? } -> segundo em que o trecho começa (sem trecho: começo da fala)
export function instante(tempos, ref, onde = '') {
  const f = tempos.find(x => x.id === ref.fala);
  if (!f) throw new Error(`${onde}: fala "${ref.fala}" não existe.`);
  if (!ref.trecho) return f.palavras[0]?.inicio ?? f.inicio;
  const alvo = palavrasDe(ref.trecho).map(norm), ps = f.palavras.map(p => norm(p.texto));
  const i = ps.findIndex((_, k) => alvo.every((a, j) => ps[k + j] === a));
  if (i < 0 || !alvo.length) throw new Error(`${onde}: não achei "${ref.trecho}" na fala "${ref.fala}".`);
  return f.palavras[i].inicio;
}
