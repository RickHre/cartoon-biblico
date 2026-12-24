import { n3 } from './base.js';

// Biblioteca de movimentos. Cada cena vira camadas aninhadas: #cN (cena) > #cNd (desloca) > #cNz (câmera) > #cNb (balanço) > imagem.
// Tudo é linha do tempo do GSAP com valores fixos, para o vídeo sair igual no PC e no GitHub.
export const MOVIMENTOS = ['aproximar', 'afastar', 'passear-direita', 'passear-esquerda', 'subir', 'descer', 'mergulhar', 'barco', 'tempestade'];
export const ENTRADAS = ['suave', 'clarao', 'corte'];
export const EFEITOS = ['poeira', 'luz-janela', 'brilhos', 'luz-livro', 'chuva'];
export const SURGIR = ['surgir-da-agua', 'surgir', 'fica'];
const AGUA = { barco: 0.86, tempestade: 0.765 };

export const sorteio = semente => { let s = semente % 2147483646 + 1; return (a, b) => { s = (s * 16807) % 2147483647; return Number((a + (s / 2147483647) * (b - a)).toFixed(2)); }; };
// vaivém que termina exatamente no fim da cena
const vaivem = (d, alvo) => { const n = Math.max(1, Math.round(d / alvo)); return { dur: n3(d / n), rep: n - 1 }; };

// c: { k, ini, fim, prox, cena, camadas:[{arquivo,entra,em,largura,x,y,prop}] } — tempos em segundos; prox = começo da cena seguinte
export function cenaHtml(c) {
  const { k, ini, fim, cena } = c, d = n3(fim - ini), mov = cena.movimento ?? 'aproximar', id = `c${k}`, tw = [], T = l => tw.push(l), r = sorteio(1000 + k * 77);
  if (!MOVIMENTOS.includes(mov)) throw new Error(`cena ${cena.id}: movimento "${mov}" não existe (${MOVIMENTOS.join(', ')}).`);
  const efeitos = cena.efeitos ?? [], ent = k === 0 ? 'corte' : cena.entrada ?? 'suave';
  for (const e of efeitos) if (!EFEITOS.includes(e)) throw new Error(`cena ${cena.id}: efeito "${e}" não existe (${EFEITOS.join(', ')}).`);
  if (!ENTRADAS.includes(ent)) throw new Error(`cena ${cena.id}: entrada "${ent}" não existe (${ENTRADAS.join(', ')}).`);
  const [fx, fy] = (cena.foco ?? [0.5, 0.6]).map(v => Math.round(v * 100));
  const naAgua = mov in AGUA, linhaAgua = cena.agua ?? AGUA[mov], calma = !naAgua && linhaAgua != null, alvo = calma ? `['#${id}z','#${id}w']` : `'#${id}z'`;
  if (linhaAgua != null && !(linhaAgua > 0.2 && linhaAgua < 0.95)) throw new Error(`cena ${cena.id}: "agua" é a altura da linha d'água na imagem, de 0.2 a 0.95.`);
  const img = (i, extra = '') => `<img id="${i}" class="im" src="assets/${cena.id}.jpg" alt=""${extra}>`;

  const cam = (de, ate) => T(`tl.fromTo(${alvo},${de},{${ate},duration:${d},ease:'sine.inOut'},${ini});`);
  if (mov === 'aproximar') cam('{scale:1.04,x:14}', 'scale:1.13,x:-14');
  if (mov === 'afastar') cam('{scale:1.16,x:-10}', 'scale:1.04,x:10');
  if (mov === 'passear-direita') cam('{scale:1.14,x:62}', 'x:-62');
  if (mov === 'passear-esquerda') cam('{scale:1.14,x:-62}', 'x:62');
  if (mov === 'subir') cam('{scale:1.14,y:-110}', 'y:110');
  if (mov === 'descer') cam('{scale:1.14,y:110}', 'y:-110');
  if (mov === 'mergulhar') {
    const dz = n3(Math.min(1.45, d * 0.4)), a = n3(d - dz);
    T(`tl.fromTo(${alvo},{scale:1.03,rotation:-1},{scale:1.2,rotation:.6,duration:${a},ease:'sine.inOut'},${ini});`);
    T(`tl.to(${alvo},{scale:3.1,rotation:3,duration:${dz},ease:'power2.in'},${n3(ini + a)});`);
  }
  if (naAgua) {
    const forte = mov === 'tempestade', b = vaivem(d, forte ? 1.02 : 1.45), m = vaivem(d, forte ? 1.22 : 2.9), g = forte ? 2.8 : 1.5;
    if (forte) cam('{scale:1.16,y:20}', 'scale:1.24,y:0');
    else { const q = n3(Math.min(1.9, d * 0.4)); T(`tl.fromTo('#${id}z',{scale:1.42,x:24},{scale:1.13,x:10,duration:${q},ease:'power2.out'},${ini});`); T(`tl.to('#${id}z',{scale:1.2,x:-34,duration:${n3(d - q)},ease:'sine.inOut'},${n3(ini + q)});`); }
    T(`tl.fromTo('#${id}b',{rotation:-${g},y:${forte ? 0 : 12}},{rotation:${g},y:${forte ? 0 : -12},duration:${b.dur},ease:'sine.inOut',yoyo:true,repeat:${b.rep}},${ini});`);
    T(`tl.fromTo('#${id}f',{scale:1.24,x:-${forte ? 50 : 34},y:${forte ? 10 : 16}},{x:${forte ? 50 : 38},y:${forte ? 44 : 30},duration:${m.dur},ease:'sine.inOut',yoyo:true,repeat:${m.rep}},${ini});`);
  }

  // figuras recortadas que entram na cena (ficam atrás da água da frente, quando há água)
  let figuras = '', gotas = '';
  c.camadas.forEach((f, i) => {
    const fid = `${id}g${i}`, w = Math.round(1080 * (f.largura ?? 0.85)), h = w * f.prop, t = n3(Math.max(ini, f.em - 0.12)), resto = n3(fim - t - 1.05), entra = f.entra ?? 'surgir';
    if (!SURGIR.includes(entra)) throw new Error(`cena ${cena.id}: camada com "entra": "${entra}" (use ${SURGIR.join(', ')}).`);
    if (entra !== 'fica' && resto < 0.4) throw new Error(`cena ${cena.id}: "${f.id}" aparece tarde demais; faltam ${n3(fim - t)} s para o fim da cena.`);
    figuras += `<img id="${fid}" class="fig" src="assets/${f.id}.png" alt="" style="left:${Math.round(1080 * (f.x ?? 0.5) - w / 2)}px;top:${Math.round(1920 * (f.y ?? 0.74) - h / 2)}px;width:${w}px">`;
    if (entra === 'surgir-da-agua') {
      if (linhaAgua == null) throw new Error(`cena ${cena.id}: "${f.id}" surge da água, mas a cena não diz onde a água começa (ex.: "agua": 0.75).`);
      T(`tl.fromTo('#${fid}',{y:900,rotation:14},{y:0,rotation:-9,duration:1.05,ease:'back.out(1.35)'},${t});`);
      if (naAgua) T(`tl.fromTo('#${id}d',{y:0},{y:-170,duration:1.1,ease:'sine.inOut'},${n3(Math.max(ini, t - 0.3))});`);
      for (let q = 0; q < 22; q++) { const g = `${fid}p${q}`, x = r(180, 900), dx = (x - 540) * r(0.3, 0.8), t0 = n3(t + r(0.05, 0.35)); gotas += `<i id="${g}" class="go"></i>`;
        T(`tl.fromTo('#${g}',{x:${x},y:1500,opacity:0,scale:${r(0.4, 1.5)}},{y:${n3(1500 - r(180, 640))},x:${n3(x + dx / 2)},opacity:.95,duration:.5,ease:'power2.out'},${t0});`); T(`tl.to('#${g}',{y:1650,x:${n3(x + dx)},opacity:0,duration:.65,ease:'power2.in'},${n3(t0 + 0.5)});`); }
    } else if (entra === 'surgir') T(`tl.fromTo('#${fid}',{scale:.2,opacity:0,rotation:0},{scale:1,opacity:1,rotation:-4,duration:.8,ease:'back.out(1.5)'},${t});`);
    if (entra !== 'fica') { const v = vaivem(resto, 0.95); T(`tl.to('#${fid}',{y:26,rotation:${entra === 'surgir' ? 3 : -4},duration:${v.dur},ease:'sine.inOut',yoyo:true,repeat:${v.rep}},${n3(t + 1.05)});`); }
    else { const v = vaivem(d, 1.4); T(`tl.fromTo('#${fid}',{y:-14,rotation:-2},{y:14,rotation:2,duration:${v.dur},ease:'sine.inOut',yoyo:true,repeat:${v.rep}},${ini});`); }
  });

  let dentro = '', fora = '';
  const pontos = (cls, n, f) => { for (let q = 0; q < n; q++) { const p = `${id}${cls}${q}`; fora += `<i id="${p}" class="${cls}"></i>`; f(`#${p}`); } };
  if (efeitos.includes('luz-janela')) { fora += `<div id="${id}lj" class="luzj"></div>`; T(`tl.fromTo('#${id}lj',{opacity:.25},{opacity:.7,duration:${d},ease:'sine.inOut'},${ini});`); }
  if (efeitos.includes('luz-livro')) { dentro += `<div id="${id}ll" class="luzl"></div>`; const v = vaivem(n3(d - 0.8), 1.8); T(`tl.fromTo('#${id}ll',{opacity:.05},{opacity:.8,duration:${v.dur},ease:'sine.inOut',yoyo:true,repeat:${v.rep}},${n3(ini + 0.8)});`); }
  if (efeitos.includes('poeira')) pontos('po', 16, p => { const x = r(80, 1000), y = r(300, 1500), v = n3(Math.min(1.5, d * 0.5)), t = n3(ini + r(0, 0.3) * Math.max(0, d - v - 0.8)); T(`tl.fromTo('${p}',{x:${x},y:${y},opacity:0},{x:${n3(x + r(-60, 60))},y:${n3(y - r(60, 160))},opacity:${r(0.35, 0.8)},duration:${v},ease:'sine.out'},${t});`); T(`tl.to('${p}',{opacity:0,duration:.5},${n3(Math.min(fim - 0.5, t + v + 0.2))});`); });
  if (efeitos.includes('brilhos')) pontos('br', 30, p => { const x = r(230, 880), t = n3(ini + r(0.05, 0.98) * Math.max(0.1, d - 1.8)); T(`tl.fromTo('${p}',{x:${x},y:${r(1000, 1150)},scale:.3},{y:${r(350, 750)},x:${n3(x + r(-90, 90))},scale:${r(0.8, 1.7)},duration:1.6,ease:'sine.out'},${t});`); T(`tl.fromTo('${p}',{opacity:0},{opacity:.95,duration:.4},${t});`); T(`tl.to('${p}',{opacity:0,duration:.6},${n3(t + 1)});`); });
  if (efeitos.includes('chuva')) [[16, 48, 0.45, 0.62], [11, 95, 0.6, 0.42]].forEach(([n, comp, op, vel], q) => {
    let l = ''; for (let i = 0; i < n; i++) { const x = r(0, 540), y = r(0, 640); for (const dy of [0, -640]) l += `<path d="M${x} ${n3(y + dy)}l${n3(-comp * 0.22)} ${comp}" stroke="#eaf6ff" stroke-opacity="${op}" stroke-width="${comp > 60 ? 3.5 : 2}" stroke-linecap="round"/>`; }
    const v = vaivem(d, vel); fora += `<div id="${id}h${q}" class="chuva" style="background-image:url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="540" height="640">${l}</svg>`)}')"></div>`;
    T(`tl.fromTo('#${id}h${q}',{y:-640,x:70},{y:0,x:-70,duration:${v.dur},ease:'none',repeat:${v.rep}},${ini});`);
  });
  if (ent === 'suave') T(`tl.fromTo('#${id}',{opacity:0},{opacity:1,duration:.5,ease:'sine.inOut'},${ini});`);
  if (ent === 'clarao') { fora += `<div id="${id}r" class="raio"></div>`; T(`tl.fromTo('#${id}',{opacity:0},{opacity:1,duration:.14,ease:'none'},${ini});`); T(`tl.fromTo('#${id}r',{opacity:.35},{opacity:.7,duration:.14,ease:'sine.out'},${ini});`); T(`tl.to('#${id}r',{opacity:0,duration:.7,ease:'sine.out'},${n3(ini + 0.14)});`); }

  const org = `transform-origin:${fx}% ${fy}%`, a = Math.round((linhaAgua ?? 0) * 100), mk = `linear-gradient(transparent ${a - 4}%,#000 ${a + 4}%)`;
  const faixa = () => img(`${id}f`, ` style="-webkit-mask-image:${mk};mask-image:${mk}"`);
  // na água calma a faixa da frente anda junto com a câmera, para não aparecer imagem dobrada
  const frente = naAgua ? faixa() : calma ? `<div id="${id}w" class="im" style="${org}">${faixa()}</div>` : '';
  const html = `<div id="${id}" class="clip cena" data-start="${ini}" data-duration="${d}" data-track-index="${k + 1}" style="z-index:${k + 1}"><div id="${id}d" class="im"><div id="${id}z" class="im" style="${org}"><div id="${id}b" class="im" style="${org}">${img(`${id}i`)}</div>${dentro}</div></div>${figuras}${frente}${gotas}${fora}</div>`;
  return { html, tw };
}

export const CSS = `html,body{margin:0;background:#f7efdf}#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:#f7efdf;isolation:isolate}
.cena{position:absolute;inset:0;overflow:hidden}.im{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.fig{position:absolute;height:auto;transform-origin:50% 60%}
.luzj{position:absolute;inset:0;background:linear-gradient(222deg,rgba(255,236,170,.75) 0%,rgba(255,236,170,.25) 38%,transparent 62%);mix-blend-mode:screen}
.luzl{position:absolute;left:-10%;top:18%;width:120%;height:62%;background:radial-gradient(ellipse at 50% 60%,rgba(255,226,140,.85),rgba(255,214,120,.3) 42%,transparent 68%);mix-blend-mode:screen}
.po,.br,.go{position:absolute;left:0;top:0;border-radius:50%;opacity:0}.po{width:9px;height:9px;background:#fff6d2}.br{width:9px;height:9px;background:#fff3c4;box-shadow:0 0 14px 5px rgba(255,214,110,.8)}.go{width:20px;height:20px;background:#f2fbfb}
.chuva{position:absolute;left:-10%;top:0;width:120%;height:2560px;background-repeat:repeat}.raio{position:absolute;inset:0;background:#fffbe8;opacity:0}#fim{position:absolute;inset:0;z-index:900;background:#f7efdf;opacity:0}`;
