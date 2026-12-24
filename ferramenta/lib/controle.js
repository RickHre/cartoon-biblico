import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, lerJson, gravarJson, sha } from './base.js';

// ---- Aprovações: valem só para o conteúdo exato que o usuário viu/ouviu. Mudou o conteúdo, a aprovação cai.
const arquivoHash = p => { if (!fs.existsSync(p)) throw new Error(`Ainda não existe: ${path.relative(RAIZ, p)}`); return sha(fs.readFileSync(p)); };
export const textoHash = ep => sha(...ep.falas.flatMap(f => [f.quem, f.texto]));
export const imagensDoEpisodio = ep => [...ep.cenas, ...(ep.camadas ?? [])].map(x => ep.em('imagens', `${x.id}.png`));
export function hashDe(ep, etapa) {
  if (etapa === 'texto') return textoHash(ep);
  if (etapa === 'voz') return sha(textoHash(ep), arquivoHash(ep.em('narracao.mp3')));
  if (etapa === 'imagens') return sha(...imagensDoEpisodio(ep).map(arquivoHash));
  if (etapa === 'video') return arquivoHash(ep.em('video', `${ep.nome}.mp4`));
  throw new Error('Etapa inválida. Use texto, voz, imagens ou video.');
}
export function aprovado(ep, etapa) {
  const a = lerJson(ep.em('aprovacoes.json'), {})[etapa];
  if (!a) return false;
  try { return a.hash === hashDe(ep, etapa); } catch { return false; }
}
export function aprovar(ep, etapa, nota) {
  if (etapa === 'texto') conferirRevisao(ep);
  const arq = ep.em('aprovacoes.json'), a = lerJson(arq, {});
  a[etapa] = { hash: hashDe(ep, etapa), quando: new Date().toISOString(), ...(nota ? { nota } : {}) };
  gravarJson(arq, a);
}
export function exigir(ep, etapa) {
  if (!aprovado(ep, etapa)) throw new Error(`Falta a aprovação do usuário: ${etapa} (ou o conteúdo mudou depois da aprovação).`);
}
function conferirRevisao(ep) {
  if (ep.prova) return;
  const p = ep.em('revisao.md');
  const status = fs.existsSync(p) ? [...fs.readFileSync(p, 'utf8').matchAll(/^\W*Status:\W*(OK|AJUSTAR)/gmi)].at(-1)?.[1].toUpperCase() : null;
  if (status !== 'OK') throw new Error('O Revisor ainda não deu "Status: OK" em revisao.md.');
}

// Personagens de referência valem para a série toda: personagens/<nome>.png + personagens/aprovados.json
export const refDe = nome => path.join(RAIZ, 'personagens', `${nome}.png`);
const arqRefs = path.join(RAIZ, 'personagens', 'aprovados.json');
export const personagemAprovado = nome => fs.existsSync(refDe(nome)) && lerJson(arqRefs, {})[nome]?.hash === arquivoHash(refDe(nome));
export function aprovarPersonagem(nome, nota) {
  const a = lerJson(arqRefs, {}); a[nome] = { hash: arquivoHash(refDe(nome)), quando: new Date().toISOString(), ...(nota ? { nota } : {}) }; gravarJson(arqRefs, a);
}

// ---- Gastos: o teto é aprovado pelo usuário antes; cada pedido pago é anotado ANTES de sair.
export function gastosDe(ep) {
  const arq = ep.em('gastos.json'), g = lerJson(arq, { teto: null, itens: [] });
  const salvar = () => gravarJson(arq, g);
  const total = () => g.itens.reduce((s, i) => s + i.usd, 0);
  return {
    get teto() { return g.teto; }, total, salvar,
    definirTeto(v) { if (!(v > 0 && v <= 20)) throw new Error('Teto inválido (em US$, até 20).'); g.teto = v; salvar(); },
    reservar(itens) {
      const novo = itens.reduce((s, i) => s + i.usd, 0);
      if (g.teto == null) throw new Error('Este episódio ainda não tem teto de gasto aprovado pelo usuário (comando "teto").');
      if (total() + novo > g.teto + 1e-9) throw new Error(`Passaria do teto: US$ ${total().toFixed(3)} já gastos + ${novo.toFixed(3)} > ${g.teto}. Nada foi pedido.`);
      const r = itens.map(i => ({ ...i, quando: new Date().toISOString(), situacao: 'pedido' }));
      g.itens.push(...r); salvar(); return r;
    },
  };
}
