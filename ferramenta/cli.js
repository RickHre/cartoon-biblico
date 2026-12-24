#!/usr/bin/env node
// Ferramenta do cartoon. Uso, na pasta do projeto: node ferramenta/cli.js <comando> <episodio>   (veja ferramenta/LEIA-ME.md)
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, abrirEpisodio, slug } from './lib/base.js';
import { aprovar, aprovado, exigir, gastosDe, aprovarPersonagem, personagemAprovado } from './lib/controle.js';
import { gerarVozes } from './lib/voz.js';
import { marcarTempo } from './lib/tempo.js';
import { planejar, gerarImagens, gerarPersonagem, MODELOS } from './lib/imagens.js';
import { montar, momentos } from './lib/montagem.js';
import { hyperframes, videoNoPc, videoNoGithub } from './lib/video.js';

const [cmd, nome, ...resto] = process.argv.slice(2);
const tem = o => resto.includes(o), valor = o => { const i = resto.indexOf(o); return i < 0 ? undefined : resto[i + 1]; };
const lista = o => (valor(o) ?? '').split(',').filter(Boolean), usd = v => `US$ ${v.toFixed(3)}`;
const AJUDA = `Comandos (node ferramenta/cli.js <comando> <episodio>):
  status                               onde o episódio está e o que falta
  aprovar <ep> texto|voz|imagens|video|personagem:<nome> [--nota "..."]   só depois do "aprovo" do usuário
  teto <ep> <US$>                      teto de gasto que o usuário aprovou
  voz <ep> [--refazer id,id]           gera as falas (Gemini)
  tempo <ep>                           marca o tempo das palavras (Whisper na Groq)
  personagem <ep> <nome> [--modelo flash|seedream] --pagar    imagem de referência
  imagens <ep> [--refazer id,id] [--modelo flash|seedream] [--pagar]    sem --pagar, só mostra o custo
  montar <ep>                          monta o vídeo no PC e tira fotos para conferir
  video <ep> [--pc]                    gera o MP4 no GitHub (ou neste PC)`;

async function main() {
  if (!cmd || cmd === 'ajuda') return console.log(AJUDA);
  const ep = abrirEpisodio(nome), g = gastosDe(ep);
  if (cmd === 'status') {
    for (const e of ['texto', 'voz', 'imagens', 'video']) console.log(`  ${aprovado(ep, e) ? 'aprovado ' : 'falta    '} ${e}`);
    return console.log(`  gasto: ${usd(g.total())} de ${g.teto == null ? 'teto ainda não aprovado' : usd(g.teto)}`);
  }
  if (cmd === 'aprovar') {
    const [etapa] = resto, nota = valor('--nota');
    if (etapa?.startsWith('personagem:')) aprovarPersonagem(slug(etapa.slice(11)), nota); else aprovar(ep, etapa, nota);
    return console.log(`Aprovação registrada: ${etapa}`);
  }
  if (cmd === 'teto') { g.definirTeto(Number(resto[0])); return console.log(`Teto: ${usd(g.teto)}`); }
  if (cmd === 'voz') { exigir(ep, 'texto'); await gerarVozes(ep, { refazer: lista('--refazer') }); return console.log(`Para ouvir: ${path.relative(RAIZ, ep.em('narracao.mp3'))}`); }
  if (cmd === 'tempo') { exigir(ep, 'voz'); const r = await marcarTempo(ep); return console.log(`${r.total} palavras com tempo (${r.estimadas} estimadas)`); }
  if (cmd === 'personagem') {
    const m = MODELOS[valor('--modelo') ?? 'flash']; if (!m) throw new Error('Modelo inválido.');
    if (!tem('--pagar')) return console.log(`Custaria ${usd(m.preco(0))}. Para gerar, repita com --pagar.`);
    return console.log('Para ver:', await gerarPersonagem(ep, resto[0], { modelo: valor('--modelo') ?? 'flash' }));
  }
  if (cmd === 'imagens') {
    exigir(ep, 'voz');
    const p = planejar(ep, { refazer: lista('--refazer'), modelo: valor('--modelo') ?? 'flash' });
    if (p.mudou.length) console.log(`O pedido mudou depois de gerar: ${p.mudou.join(', ')} (use --refazer se quiser outra imagem).`);
    if (!p.fazer.length) return console.log('Todas as imagens já existem; nada a gastar.');
    console.log(`A gerar: ${p.fazer.map(f => f.id).join(', ')} · ${usd(p.usd)} (já gastos ${usd(g.total())} de ${g.teto ?? 'teto não aprovado'})`);
    const sem = [...new Set(p.fazer.flatMap(f => f.refs))].filter(r => !personagemAprovado(r)); if (sem.length) console.log(`Faltam personagens aprovados: ${sem.join(', ')}`);
    if (!tem('--pagar')) return console.log('Nada foi gerado. Para gerar, repita com --pagar.');
    await gerarImagens(ep, p); return console.log(`Total: ${usd(gastosDe(ep).total())}`);
  }
  if (cmd === 'montar') {
    const l = montar(ep), pasta = ep.em('fotos', new Date().toISOString().replace(/\D/g, '').slice(0, 14)); fs.mkdirSync(pasta, { recursive: true });
    hyperframes(['snapshot', '--no-end', '--at', momentos(l).join(','), '-o', pasta], ep.em('montagem'));
    return console.log(`Fotos para conferir: ${path.relative(RAIZ, pasta)}`);
  }
  if (cmd === 'video') { const l = montar(ep); return console.log('Para assistir:', path.relative(RAIZ, tem('--pc') ? videoNoPc(ep, l.total) : await videoNoGithub(ep, l.total))); }
  throw new Error(`Comando "${cmd}" não existe.\n${AJUDA}`);
}
main().catch(e => { console.error(`ERRO: ${e.message}`); process.exitCode = 1; });
