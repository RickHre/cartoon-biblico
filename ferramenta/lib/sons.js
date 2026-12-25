import { ffmpeg, n3 } from './base.js';

// Todos os sons são sintetizados aqui: sem download, sem licença de terceiros, sem custo.
// Sons de fundo: tocam do começo ao fim da cena ("som" na cena).
export const SONS = {
  mar: { fonte: 'anoisesrc=color=brown:r=48000:seed=7', filtro: 'lowpass=f=700,tremolo=f=0.25:d=0.6,volume=0.2' },
  chuva: { fonte: 'anoisesrc=color=pink:r=48000:seed=9', filtro: 'highpass=f=1200,lowpass=f=7000,volume=0.062' },
};
// Sons curtos: tocam uma vez, quando a figura entra ("som" na camada).
// Splash = estouro de água + respingos caindo + bolhinhas que sobem de tom.
const bolha = (t0, f, forca) => `${forca}*gte(t,${t0})*exp(-28*(t-${t0}))*sin(2*PI*(${f}*(t-${t0})+${f * 3}*(t-${t0})*(t-${t0})))`;
const splash = (cai, respingo, bolhas) => `aevalsrc='(random(0)*2-1)*(min(t/0.012,1)*exp(-${cai}*t)+${respingo}*exp(-pow((t-0.34)/0.12,2)))+${bolhas.map(b => bolha(...b)).join('+')}':s=48000`;
export const PONTUAIS = {
  splash: { dura: 1.2, fonte: splash(7, 0.28, [[0.16, 420, 0.3], [0.3, 620, 0.24], [0.43, 520, 0.2], [0.58, 760, 0.14]]), filtro: 'highpass=f=120,lowpass=f=3800,volume=0.5' },
  'splash-pequeno': { dura: 0.8, fonte: splash(13, 0.12, [[0.08, 700, 0.4], [0.19, 950, 0.3], [0.31, 820, 0.2]]), filtro: 'highpass=f=350,lowpass=f=5000,volume=0.32' },
};

// Lista tudo o que toca além da voz, com o instante de cada som.
export function listaDeSons(linha) {
  const achar = (tabela, s, onde) => { if (!Object.hasOwn(tabela, s)) throw new Error(`${onde}: som "${s}" não existe aqui (${Object.keys(tabela).join(', ')}).`); return tabela[s]; };
  return linha.cenas.flatMap(c => [
    ...[c.cena.som ?? []].flat().map(s => ({ ...achar(SONS, s, `cena ${c.cena.id}`), ini: c.ini, fim: c.fim })),
    ...c.camadas.flatMap(f => [f.som ?? []].flat().map(s => ({ ...achar(PONTUAIS, s, `cena ${c.cena.id}, figura ${f.id}`), em: n3(Math.max(c.ini, f.em - 0.12)) }))),
  ]);
}
export function gerarAmbiente(lista, total, saida) {
  const fio = (x, i) => `[${i}]${x.filtro},` + (x.dura ? `afade=t=out:st=${n3(x.dura - 0.15)}:d=0.15,adelay=${Math.round(x.em * 1000)}:all=1` : `afade=t=in:st=${x.ini}:d=0.8,afade=t=out:st=${n3(x.fim - 0.7)}:d=0.7`) + `[s${i}]`;
  ffmpeg([...lista.flatMap(x => ['-f', 'lavfi', '-t', String(x.dura ?? total), '-i', x.fonte]), '-filter_complex',
    `${lista.map(fio).join(';')};${lista.map((_, i) => `[s${i}]`).join('')}amix=${lista.length}:normalize=0,apad,atrim=0:${total}`, '-b:a', '160k', saida]);
}
