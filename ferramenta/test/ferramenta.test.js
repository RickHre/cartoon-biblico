import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validar, lerPersonagens, slug, sha } from '../lib/base.js';
import { alinhar, casarFalas, instante, palavrasDe } from '../lib/tempo.js';
import { posicoes } from '../lib/voz.js';
import { aprovar, aprovado, exigir, gastosDe } from '../lib/controle.js';
import { montarPrompt, planejar } from '../lib/imagens.js';
import { linhaDoTempo, paginaHtml, momentos } from '../lib/montagem.js';
import { listaDeSons } from '../lib/sons.js';
import { dividir } from '../lib/video.js';
import { MOVIMENTOS, ENTRADAS } from '../lib/movimentos.js';

const biblia = lerPersonagens('### Jonas\n```\na man\n```\nx\n### História bíblica (aquarela)\n```\nwatercolor\n```\n');
const episodio = () => ({
  falas: [{ id: 'f1', quem: 'menino', texto: 'Eu não vou!' }, { id: 'f2', quem: 'mae', texto: 'Jonas fugiu pra longe. Mas veio uma tempestade! E um peixe apareceu.' }],
  cenas: [{ id: 'quarto', prompt: 'room' }, { id: 'mar', prompt: 'sea', personagens: ['Jonas'], comeca: { fala: 'f2' }, movimento: 'barco' },
    { id: 'chuva', prompt: 'storm', comeca: { fala: 'f2', trecho: 'mas veio' }, movimento: 'tempestade', entrada: 'clarao', efeitos: ['chuva'], camadas: [{ imagem: 'peixe', entra: 'surgir-da-agua', em: { fala: 'f2', trecho: 'um peixe' } }] }],
  camadas: [{ id: 'peixe', prompt: 'fish' }],
});
const noDisco = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cartoon-')); fs.mkdirSync(path.join(dir, 'imagens')); return { nome: 'x', dir, ...validar(episodio()), em: (...p) => path.join(dir, ...p) }; };
const ouvidas = t => t.map(([texto, inicio]) => ({ texto, inicio, fim: inicio + 0.3 }));
const tempos = () => casarFalas(episodio().falas, posicoes(episodio().falas, [2, 8]), ouvidas([['Eu', 0.1], ['não', 0.5], ['vou.', 1], ['Jonas', 2.6], ['fugiu', 3], ['para', 3.5], ['longe.', 4], ['Mas', 5], ['veio', 5.3], ['uma', 5.6], ['tempestade', 5.9], ['E', 7.4], ['um', 7.6], ['peixe', 7.9], ['apareceu.', 8.5]]));

test('episódio inválido é recusado com todos os motivos', () => {
  const e = episodio(); e.cenas[1].comeca = { fala: 'nada' }; e.falas[0].texto = ' '; e.cenas[2].id = 'mar';
  assert.throws(() => validar(e), x => /não existe/.test(x.message) && /sem "quem" ou "texto"/.test(x.message) && /repetido/.test(x.message));
});
test('PERSONAGENS.md: nomes viram ids sem acento', () => assert.deepEqual(Object.keys(biblia), ['jonas', 'historia-biblica-aquarela']));
test('alinhamento aceita "pra" ouvido como "para"', () => { const f = tempos()[1]; assert.equal(f.palavras[2].texto, 'pra'); assert.equal(f.palavras[2].inicio, 3.5); assert.ok(!f.palavras[2].estimado); });
test('palavra que o Whisper pulou ganha tempo entre as vizinhas', () => {
  const r = alinhar(['um', 'peixe', 'gigante'], ouvidas([['um', 1], ['gigante', 2]]), 0, 3);
  assert.ok(r[1].estimado && r[1].inicio >= 1.3 && r[1].fim <= 2);
});
test('nenhuma palavra ouvida ainda dá tempos em ordem', () => { const r = alinhar(['a', 'b'], [], 1, 3); assert.deepEqual(r.map(p => p.inicio), [1, 2]); });
test('trecho é achado sem ligar para acento e pontuação; trecho errado avisa', () => {
  assert.equal(instante(tempos(), { fala: 'f2', trecho: 'MAS, veio' }), 5);
  assert.throws(() => instante(tempos(), { fala: 'f2', trecho: 'baleia' }, 'cena x'), /cena x.*baleia/);
});
test('marcas de voz <suspiro> não contam como palavra', () => assert.deepEqual(palavrasDe('Oi <short pause> filho - sim'), ['Oi', 'filho', 'sim']));
test('aprovação cai quando o conteúdo muda', () => {
  const ep = noDisco(); ep.prova = true; aprovar(ep, 'texto'); assert.ok(aprovado(ep, 'texto'));
  ep.falas[0].texto = 'Outro'; assert.ok(!aprovado(ep, 'texto')); assert.throws(() => exigir(ep, 'texto'), /aprovação do usuário/);
});
test('texto só é aprovado com o "Status: OK" do Revisor', () => {
  const ep = noDisco(); assert.throws(() => aprovar(ep, 'texto'), /Revisor/);
  fs.writeFileSync(ep.em('revisao.md'), 'Status: OK\n\nnova rodada\n**Status: AJUSTAR**'); assert.throws(() => aprovar(ep, 'texto'), /Revisor/);
  fs.writeFileSync(ep.em('revisao.md'), 'Status: AJUSTAR\n\n**Status:** OK\n'); aprovar(ep, 'texto'); assert.ok(aprovado(ep, 'texto'));
});
test('teto: sem teto não gasta; passar do teto não gasta; o gasto fica anotado', () => {
  const ep = noDisco(), g = gastosDe(ep);
  assert.throws(() => g.reservar([{ usd: 0.01 }]), /teto/); g.definirTeto(0.05); g.reservar([{ usd: 0.03 }]);
  assert.throws(() => g.reservar([{ usd: 0.03 }]), /Passaria/); assert.equal(gastosDe(ep).total(), 0.03);
});
test('imagens: só pede o que falta, cobra a referência e avisa se o pedido mudou', () => {
  const ep = noDisco(), p = planejar(ep, { biblia }); assert.equal(p.fazer.length, 4); assert.equal(p.usd.toFixed(3), '0.045');
  fs.writeFileSync(ep.em('imagens', 'quarto.png'), 'x'); fs.writeFileSync(ep.em('imagens', 'registro.json'), JSON.stringify({ quarto: sha('antigo') }));
  const q = planejar(ep, { biblia }); assert.deepEqual([q.fazer.length, q.mudou], [3, ['quarto']]);
  assert.equal(planejar(ep, { biblia, refazer: ['quarto'] }).fazer.length, 4); assert.throws(() => planejar(ep, { biblia, refazer: ['nada'] }), /nada/);
});
test('prompt leva a descrição exata do personagem e o estilo', () => {
  const p = montarPrompt({ prompt: 'on a boat', personagens: ['Jonas'] }, biblia); assert.match(p, /reference image 1: a man\..*on a boat\..*watercolor$/);
  assert.throws(() => montarPrompt({ prompt: 'x', personagens: ['Pedro'] }, biblia), /pedro/);
});
test('linha do tempo cobre o vídeo todo, sem buraco entre cenas', () => {
  const l = linhaDoTempo(episodio(), tempos(), 10.45); assert.equal(l.cenas[0].ini, 0); assert.equal(l.cenas.at(-1).fim, l.total);
  for (let i = 1; i < l.cenas.length; i++) assert.ok(l.cenas[i].ini < l.cenas[i - 1].fim); assert.ok(momentos(l).every(t => t >= 0 && t < l.total));
});
test('nenhum movimento passa do fim da cena, em todas as combinações', () => {
  for (const mov of MOVIMENTOS) for (const ent of ENTRADAS) for (const agua of [undefined, 0.7]) {
    const e = episodio(); Object.assign(e.cenas[1], { movimento: mov, entrada: ent, agua, efeitos: ['poeira', 'luz-janela', 'brilhos', 'luz-livro', 'chuva'] });
    const l = linhaDoTempo(e, tempos(), 10.45), h = paginaHtml(l, { peixe: 0.65 }), js = h.match(/paused:true}\);\n([\s\S]*?)\nwindow\./)[1], fins = [];
    const ids = new Set([...h.matchAll(/ id="([^"]+)"/g)].map(m => m[1])), nota = (s, v, t) => { if (Array.isArray(s)) return s.forEach(x => nota(x, v, t)); assert.ok(ids.has(s.slice(1)), `sem elemento ${s}`); fins.push([s, t + v.duration * ((v.repeat ?? 0) + 1)]); };
    new Function('tl', js)({ fromTo: (s, a, b, t) => nota(s, b, t), to: (s, b, t) => nota(s, b, t) });
    assert.ok(fins.length > 20 && !/NaN|undefined/.test(h));
    for (const [s, f] of fins) assert.ok(Number.isFinite(f) && f <= l.total + 0.02, `${mov}/${ent}: ${s} termina em ${f}, vídeo em ${l.total}`);
  }
});
test('movimento ou efeito com nome errado avisa', () => { const e = episodio(); e.cenas[0].movimento = 'voar'; assert.throws(() => paginaHtml(linhaDoTempo(e, tempos(), 10.45), { peixe: 1 }), /voar/); });
test('figura que surge da água exige a linha da água; em mar calmo a faixa acompanha a câmera', () => {
  const e = episodio(); e.cenas[2].movimento = 'passear-direita'; const pag = () => paginaHtml(linhaDoTempo(e, tempos(), 10.45), { peixe: 0.65 });
  assert.throws(pag, /"agua": 0\.75/); e.cenas[2].agua = 0.72; const h = pag();
  assert.ok(h.includes('id="c2w"') && h.includes("['#c2z','#c2w']") && h.indexOf('id="c2g0"') < h.indexOf('id="c2w"'));
  e.cenas[2].agua = 3; assert.throws(pag, /linha d'água/);
});
test('splash toca quando a figura entra; som errado é recusado', () => {
  const e = episodio(); e.cenas[2].camadas[0].som = 'splash'; const l = linhaDoTempo(e, tempos(), 10.45), s = listaDeSons(l).filter(x => x.dura);
  assert.equal(s.length, 1); assert.ok(Math.abs(s[0].em - (l.cenas[2].camadas[0].em - 0.12)) < 0.002);
  e.cenas[2].camadas[0].som = 'mar'; assert.throws(() => listaDeSons(linhaDoTempo(e, tempos(), 10.45)), /splash/);
  delete e.cenas[2].camadas[0].som; e.cenas[0].som = 'splash'; assert.throws(() => listaDeSons(linhaDoTempo(e, tempos(), 10.45)), /mar, chuva/);
});
test('pedaços do vídeo: em sequência, sem buraco, em quadros inteiros e no máximo 16', () => {
  for (const total of [1.2, 4, 19.3, 60, 75.7, 180]) {
    const p = dividir(total); assert.ok(p.length <= 16); assert.equal(p[0].de, '0.0'); assert.equal(Number(p.at(-1).ate), total);
    p.forEach((x, i) => { assert.ok(Number(x.ate) > Number(x.de)); if (i) assert.equal(x.de, p[i - 1].ate); });
  }
});
test('slug', () => assert.equal(slug('Filho Pródigo!'), 'filho-prodigo'));
