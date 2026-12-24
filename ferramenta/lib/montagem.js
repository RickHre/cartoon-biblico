import fs from 'node:fs';
import { ffmpeg, duracao, lerJson, n3 } from './base.js';
import { exigir } from './controle.js';
import { instante } from './tempo.js';
import { recortar } from './imagens.js';
import { cenaHtml, CSS } from './movimentos.js';

export const SOBRA = 0.8;                                           // respiro depois da última palavra
const ANTES = { suave: 0.4, clarao: 0.18, corte: 0 }, DEPOIS = 0.35;
export const SONS = {
  mar: { fonte: 'anoisesrc=color=brown:r=48000:seed=7', filtro: 'lowpass=f=700,tremolo=f=0.25:d=0.6,volume=0.2' },
  chuva: { fonte: 'anoisesrc=color=pink:r=48000:seed=9', filtro: 'highpass=f=1200,lowpass=f=7000,volume=0.062' },
};

// Quando cada cena entra e sai, e quando cada figura aparece.
export function linhaDoTempo(ep, tempos, fimVoz) {
  const total = n3(Math.ceil((fimVoz + SOBRA) * 10 - 1e-6) / 10), t =   // múltiplo de 0,1 s = quadros inteiros
    ep.cenas.map((c, i) => i ? instante(tempos, c.comeca, `cena ${c.id}`) : 0);
  for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] < 1) throw new Error(`A cena "${ep.cenas[i].id}" começa menos de 1 segundo depois da anterior.`);
  const cenas = ep.cenas.map((c, i) => ({
    k: i, cena: c, t: t[i], ini: i ? n3(Math.max(0, t[i] - (ANTES[c.entrada ?? 'suave'] ?? 0))) : 0, fim: i < t.length - 1 ? n3(Math.min(total, t[i + 1] + DEPOIS)) : total,
    camadas: (c.camadas ?? []).map(x => ({ ...x, id: x.imagem, em: instante(tempos, x.em, `cena ${c.id}`) })),
  }));
  return { total, voz: n3(fimVoz), cenas };
}

export function paginaHtml(linha, proporcoes, { ambiente = false } = {}) {
  const partes = linha.cenas.map(c => cenaHtml({ ...c, camadas: c.camadas.map(f => ({ ...f, prop: proporcoes[f.id] })) }));
  const D = linha.total;
  const tw = [...partes.flatMap(p => p.tw), `tl.fromTo('#fim',{opacity:0},{opacity:1,duration:.45,ease:'none'},${n3(D - 0.45)});`];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=1080, height=1920">
<!-- Gerado pela ferramenta do cartoon. Não edite: mude o episodio.json e monte de novo. -->
<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script><style>${CSS}</style></head><body>
<div id="root" data-composition-id="cartoon" data-start="0" data-duration="${D}" data-width="1080" data-height="1920" data-fps="30">
${partes.map(p => p.html).join('\n')}
<div id="fim"></div>
<audio id="voz" src="assets/narracao.mp3" data-start="0" data-duration="${linha.voz}" data-track-index="100" data-volume="1"></audio>
${ambiente ? `<audio id="amb" src="assets/ambiente.mp3" data-start="0" data-duration="${D}" data-track-index="101" data-volume="1"></audio>` : ''}
</div><script>(()=>{const tl=gsap.timeline({paused:true});
${tw.join('\n')}
window.__timelines=window.__timelines||{};window.__timelines['cartoon']=tl;})();</script></body></html>
`;
}

export function montar(ep, { log = console.log } = {}) {
  exigir(ep, 'voz'); exigir(ep, 'imagens');
  const tempos = lerJson(ep.em('tempos.json')); if (!tempos) throw new Error('Rode "tempo" antes.');
  const linha = linhaDoTempo(ep, tempos, duracao(ep.em('narracao.mp3'))), A = p => ep.em('montagem', 'assets', p);
  fs.mkdirSync(ep.em('montagem', 'assets'), { recursive: true });
  for (const c of ep.cenas) ffmpeg(['-i', ep.em('imagens', `${c.id}.png`), '-vf', 'scale=1296:-2:flags=lanczos', '-q:v', '2', A(`${c.id}.jpg`)]);
  const prop = {}; for (const c of ep.camadas ?? []) { const m = recortar(ep.em('imagens', `${c.id}.png`), A(`${c.id}.png`)); prop[c.id] = m.h / m.w; }
  fs.copyFileSync(ep.em('narracao.mp3'), A('narracao.mp3'));
  const sons = linha.cenas.flatMap(c => [c.cena.som ?? []].flat().map(s => ({ s, ini: c.ini, fim: c.fim })));
  for (const { s } of sons) if (!SONS[s]) throw new Error(`Som "${s}" não existe (${Object.keys(SONS).join(', ')}).`);
  if (sons.length) ffmpeg([...sons.flatMap(x => ['-f', 'lavfi', '-t', String(linha.total), '-i', SONS[x.s].fonte]), '-filter_complex',
    `${sons.map((x, i) => `[${i}]${SONS[x.s].filtro},afade=t=in:st=${x.ini}:d=0.8,afade=t=out:st=${n3(x.fim - 0.7)}:d=0.7[s${i}]`).join(';')};${sons.map((_, i) => `[s${i}]`).join('')}amix=${sons.length}:normalize=0`, '-b:a', '160k', A('ambiente.mp3')]);
  fs.writeFileSync(ep.em('montagem', 'index.html'), paginaHtml(linha, prop, { ambiente: !!sons.length }));
  log(`  montagem pronta: ${linha.total} s, ${linha.cenas.length} cenas`);
  return linha;
}
// Momentos que valem uma foto: começo e meio de cada cena, cada figura já na tela, e o final.
export const momentos = l => [...new Set([...l.cenas.flatMap(c => [n3(c.ini + 0.12), n3((c.ini + c.fim) / 2), ...c.camadas.map(f => n3(f.em + 0.9))]), n3(l.total - 0.6)])].filter(t => t < l.total).sort((a, b) => a - b);
