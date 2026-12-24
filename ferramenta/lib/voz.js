import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, chave, semChave, ffmpeg, duracao, lerJson, gravarJson, sha } from './base.js';

const PAUSA = 0.45;
export async function gerarVozes(ep, { refazer = [], log = console.log } = {}) {
  const vozes = { ...lerJson(path.join(RAIZ, 'serie.json'), {}).vozes, ...ep.vozes };
  for (const f of ep.falas) if (!vozes[f.quem]) throw new Error(`Sem voz definida para "${f.quem}" em serie.json.`);
  fs.mkdirSync(ep.em('voz'), { recursive: true });
  const arqReg = ep.em('voz', 'registro.json'), reg = lerJson(arqReg, {});
  for (const f of ep.falas) {
    const v = vozes[f.quem], estilo = f.estilo ?? v.estilo, marca = sha(f.texto, v.voz, estilo), saida = ep.em('voz', `${f.id}.wav`);
    if (fs.existsSync(saida) && reg[f.id] === marca && !refazer.includes(f.id)) { log(`  ${f.id}: já existe`); continue; }
    if (fs.existsSync(saida)) guardarAntigo(saida);
    const wav = await falar({ texto: f.texto, voz: v.voz, estilo });
    fs.writeFileSync(saida, wav); reg[f.id] = marca; gravarJson(arqReg, reg); log(`  ${f.id}: ok`);
  }
  montarNarracao(ep);
}

export function guardarAntigo(arq) {
  const { dir, name, ext } = path.parse(arq); const pasta = path.join(dir, 'antigas'); fs.mkdirSync(pasta, { recursive: true });
  let k = 1; while (fs.existsSync(path.join(pasta, `${name}-${k}${ext}`))) k++;
  fs.renameSync(arq, path.join(pasta, `${name}-${k}${ext}`));
}

async function falar({ texto, voz, estilo }) {
  const k = chave('GEMINI_API_KEY');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', headers: { 'x-goog-api-key': k, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90000),
    body: JSON.stringify({ model: 'gemini-3.8-flash-tts', response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: voz }] },
      input: [{ type: 'user_input', content: [{ type: 'text', text: texto, annotations: [{ type: 'speech_metadata', style: estilo }] }] }] }) });
  const t = await r.text();
  if (r.status === 429) throw new Error('O limite grátis de voz do Gemini acabou por agora. O que já foi gerado está guardado; rode de novo mais tarde.');
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}: ${semChave(t, k)}`);
  const a = (JSON.parse(t).steps ?? []).flatMap(s => s.content ?? []).find(c => c.type === 'audio' && c.data);
  if (!a) throw new Error('O Gemini respondeu sem áudio.');
  return Buffer.from(a.data, 'base64');
}

// Início e fim de cada fala na narração (falas em sequência, com pausa depois de cada uma, menos da última).
export function posicoes(falas, duracoes) {
  let t = 0;
  return falas.map((f, i) => { const p = { id: f.id, inicio: t, fim: t + duracoes[i] }; t = p.fim + (i < falas.length - 1 ? f.pausaDepois ?? PAUSA : 0); return p; });
}
export const posicoesDoEpisodio = ep => posicoes(ep.falas, ep.falas.map(f => duracao(ep.em('voz', `${f.id}.wav`))));

export function montarNarracao(ep) {
  const ent = ep.falas.flatMap(f => ['-i', ep.em('voz', `${f.id}.wav`)]), ult = ep.falas.length - 1;
  const fl = ep.falas.map((f, i) => `[${i}]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000${i < ult ? `,apad=pad_dur=${f.pausaDepois ?? PAUSA}` : ''}[f${i}]`);
  ffmpeg([...ent, '-filter_complex', `${fl.join(';')};${ep.falas.map((_, i) => `[f${i}]`).join('')}concat=n=${ep.falas.length}:v=0:a=1`, '-b:a', '192k', ep.em('narracao.mp3')]);
}
