import fs from 'node:fs';
import { RAIZ, chave, semChave, ffmpeg, rodar, lerJson, gravarJson, sha, slug, personagensDoCanal } from './base.js';
import { gastosDe, refDe, personagemAprovado } from './controle.js';
import { guardarAntigo } from './voz.js';
import path from 'node:path';

// Preços conferidos em 24/12/2026. flash: US$ 0,005 por megapixel (2 de saída + 1 por personagem de referência).
export const MODELOS = {
  flash: { texto: 'fal-ai/flux-2/flash', ref: 'fal-ai/flux-2/flash/edit', w: 1056, h: 1888, maxRefs: 4, preco: n => 0.005 * (2 + n) },
  seedream: { texto: 'fal-ai/bytedance/seedream/v5/lite/text-to-image', ref: 'fal-ai/bytedance/seedream/v5/lite/edit', w: 1600, h: 2848, maxRefs: 10, preco: () => 0.035 },
};
const FUNDO = 'full body, isolated and centered on a plain flat solid bright magenta background';

export function montarPrompt(item, biblia, { camada = false } = {}) {
  const est = biblia[slug(item.estilo ?? 'historia-biblica-aquarela')];
  if (!est) throw new Error(`Estilo "${item.estilo}" não existe em PERSONAGENS.md.`);
  const nomes = (item.personagens ?? []).map(slug);
  const pers = nomes.map((n, i) => {
    if (!biblia[n]) throw new Error(`Personagem "${n}" não existe em PERSONAGENS.md.`);
    return `The same character from reference image ${i + 1}: ${biblia[n]}. Keep the face, hair, clothes and colors identical to the reference.`;
  });
  return [...pers, item.prompt.trim().replace(/\.?$/, '.'), camada ? `${FUNDO}.` : 'Vertical composition.', est].join(' ');
}

export function planejar(ep, { refazer = [], modelo = 'flash', biblia = personagensDoCanal() } = {}) {
  const m = MODELOS[modelo]; if (!m) throw new Error(`Modelo "${modelo}" não existe (use ${Object.keys(MODELOS).join(' ou ')}).`);
  const reg = lerJson(ep.em('imagens', 'registro.json'), {}), fazer = [], mudou = [];
  const camadas = new Set((ep.camadas ?? []).map(c => c.id));
  for (const id of refazer) if (![...ep.cenas, ...(ep.camadas ?? [])].some(x => x.id === id)) throw new Error(`Não existe imagem "${id}" para refazer.`);
  for (const x of [...ep.cenas, ...(ep.camadas ?? [])]) {
    const prompt = montarPrompt(x, biblia, { camada: camadas.has(x.id) }), refs = (x.personagens ?? []).map(slug);
    if (refs.length > m.maxRefs) throw new Error(`${x.id}: no máximo ${m.maxRefs} personagens por imagem.`);
    if (fs.existsSync(ep.em('imagens', `${x.id}.png`)) && !refazer.includes(x.id)) { if (reg[x.id] && reg[x.id] !== sha(prompt)) mudou.push(x.id); continue; }
    fazer.push({ id: x.id, prompt, refs, modelo, usd: m.preco(refs.length) });
  }
  return { fazer, mudou, usd: fazer.reduce((s, f) => s + f.usd, 0) };
}

export async function gerarImagens(ep, plano, { log = console.log } = {}) {
  for (const r of new Set(plano.fazer.flatMap(f => f.refs))) if (!personagemAprovado(r)) throw new Error(`O personagem "${r}" ainda não tem imagem de referência aprovada pelo usuário.`);
  const g = gastosDe(ep), k = chave('FAL_KEY'), itens = g.reservar(plano.fazer.map(f => ({ id: f.id, modelo: f.modelo, usd: f.usd })));
  const arqReg = ep.em('imagens', 'registro.json'), reg = lerJson(arqReg, {});
  const fila = plano.fazer.map((f, i) => ({ f, item: itens[i] })); let falhas = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let x; (x = fila.shift());) {
      const { f, item } = x, saida = ep.em('imagens', `${f.id}.png`);
      try {
        const dados = await pedir(f, item, k);
        fs.mkdirSync(path.dirname(saida), { recursive: true });
        if (fs.existsSync(saida)) guardarAntigo(saida);
        fs.writeFileSync(saida, dados); reg[f.id] = sha(f.prompt); gravarJson(arqReg, reg); log(`  ${f.id}: ok`);
      } catch (e) { falhas++; log(`  ${f.id}: ${e.message}`); }
      g.salvar();
    }
  }));
  if (falhas) throw new Error(`${falhas} imagem(ns) não saíram; as outras estão guardadas.`);
}

async function pedir(f, item, k) {
  const m = MODELOS[f.modelo];
  const image_urls = f.refs.map(r => `data:image/jpeg;base64,${ffmpeg(['-i', refDe(r), '-vf', 'scale=700:-1', '-q:v', '3', '-f', 'mjpeg', '-'], { binario: true }).toString('base64')}`);
  let r, t;
  try {
    r = await fetch(`https://fal.run/${f.refs.length ? m.ref : m.texto}`, { method: 'POST', headers: { Authorization: `Key ${k}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(180000),
      body: JSON.stringify({ prompt: f.prompt, image_size: { width: m.w, height: m.h }, num_images: 1, output_format: 'png', ...(image_urls.length ? { image_urls } : {}) }) });
    t = await r.text();
  } catch (e) { item.situacao = `incerto (${e.message}); o gasto continua contado`; throw new Error(item.situacao); }
  if (!r.ok) { item.usd = 0; item.situacao = `recusado HTTP ${r.status}`; throw new Error(`fal.ai HTTP ${r.status}: ${semChave(t, k)}`); }
  const j = JSON.parse(t); item.url = j.images[0].url; item.seed = j.seed; item.situacao = 'gerada';
  const b = await fetch(item.url); if (!b.ok) throw new Error(`imagem gerada, mas o download falhou (link em gastos.json)`);
  return Buffer.from(await b.arrayBuffer());
}

export async function gerarPersonagem(ep, nome, { modelo = 'flash' } = {}) {
  const n = slug(nome), biblia = personagensDoCanal(); if (!biblia[n]) throw new Error(`"${nome}" não está em PERSONAGENS.md.`);
  const f = { id: `personagem-${n}`, refs: [], modelo, usd: MODELOS[modelo].preco(0),
    prompt: `Character reference portrait: ${biblia[n]}. Single full-body figure standing, facing the viewer in a slight three-quarter pose, whole body visible, friendly expression. Plain cream paper background. ${biblia['historia-biblica-aquarela']}` };
  const g = gastosDe(ep), k = chave('FAL_KEY'), [item] = g.reservar([{ id: f.id, modelo, usd: f.usd }]);
  try { const d = await pedir(f, item, k); if (fs.existsSync(refDe(n))) guardarAntigo(refDe(n)); fs.mkdirSync(path.dirname(refDe(n)), { recursive: true }); fs.writeFileSync(refDe(n), d); } finally { g.salvar(); }
  return path.relative(RAIZ, refDe(n));
}

// Tira o fundo liso (cor lida no canto da imagem) e corta no tamanho da figura.
export function recortar(origem, destino) {
  const [r, g, b] = ffmpeg(['-i', origem, '-vf', 'crop=20:20:30:30,scale=1:1', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { binario: true });
  const chroma = `colorkey=0x${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}:0.22:0.06,format=rgba`;
  const [w, h] = rodar('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', origem]).split(',').map(Number);
  const a = ffmpeg(['-i', origem, '-vf', `${chroma},alphaextract`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { binario: true });
  const lin = new Uint32Array(h), col = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > 128) { lin[y]++; col[x]++; }
  const lim = (v, min) => { let i = 0, j = v.length - 1; while (i < j && v[i] < min) i++; while (j > i && v[j] < min) j--; return [i, j]; };
  const [x0, x1] = lim(col, 4), [y0, y1] = lim(lin, 4);
  if (x1 - x0 < 50 || y1 - y0 < 50) throw new Error(`Não consegui recortar ${path.basename(origem)}: o fundo não saiu liso.`);
  const X = Math.max(0, x0 - 4), Y = Math.max(0, y0 - 4), W = Math.min(w, x1 + 5) - X, H = Math.min(h, y1 + 5) - Y;
  ffmpeg(['-i', origem, '-vf', `${chroma},crop=${W}:${H}:${X}:${Y}`, '-frames:v', '1', destino]);
  return { w: W, h: H };
}
