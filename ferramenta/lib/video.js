import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { RAIZ, rodar, duracao } from './base.js';
import { guardarAntigo } from './voz.js';

export const VERSAO = '0.10.46';                                    // a mesma do .github/workflows/render.yml
export function hyperframes(args, cwd) {
  const aspas = a => /[\s"&]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a;
  const r = spawnSync(['npx', '--yes', `hyperframes@${VERSAO}`, ...args].map(aspas).join(' '), { cwd, shell: true, encoding: 'utf8', maxBuffer: 1 << 27 });
  if (r.status !== 0) throw new Error(`hyperframes ${args[0]} falhou: ${(r.stdout + r.stderr).slice(-600)}`);
  return r.stdout;
}
const gh = (args, o) => rodar('gh', args, { cwd: RAIZ, ...o });
const esperar = ms => new Promise(ok => setTimeout(ok, ms));
async function insistir(f, vezes = 6, ms = 4000) { for (let i = 1; ; i++) { try { const v = f(); if (v) return v; throw new Error('ainda não apareceu'); } catch (e) { if (i >= vezes) throw e; await esperar(ms * i); } } }

// Sem placa de vídeo, o GitHub leva ~1 min por segundo de vídeo: divide em pedaços feitos ao mesmo tempo (até 16, de 3 s ou mais).
export function dividir(total) {
  const n = Math.min(16, Math.max(1, Math.round(total / 3))), corte = i => i === n ? total : Math.round(total * 10 * i / n) / 10;
  return Array.from({ length: n }, (_, i) => ({ n: String(i + 1).padStart(2, '0'), de: corte(i).toFixed(1), ate: corte(i + 1).toFixed(1) }));
}
const destinoDe = ep => { fs.mkdirSync(ep.em('video'), { recursive: true }); return ep.em('video', `${ep.nome}.mp4`); };
function receber(ep, tmp, total) {
  const d = duracao(tmp); if (Math.abs(d - total) > 0.3) throw new Error(`O vídeo saiu com ${d} s, mas devia ter ${total} s.`);
  const dest = destinoDe(ep); if (fs.existsSync(dest)) guardarAntigo(dest); fs.renameSync(tmp, dest); return dest;
}
export function videoNoPc(ep, total) { const tmp = destinoDe(ep) + '.novo.mp4'; hyperframes(['render', '--output', tmp, '--fps', '30', '--quality', 'looks'], ep.em('montagem')); return receber(ep, tmp, total); }

// Vídeo no GitHub: pacote num release RASCUNHO (só quem escreve no repositório vê) -> o workflow devolve o MP4 no MESMO rascunho
// -> baixa -> apaga rascunho e execução. O nome público da execução é um código, sem o nome da história.
export async function videoNoGithub(ep, total, { log = console.log } = {}) {
  gh(['auth', 'status']);
  const repo = gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']);
  const tag = `render-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
  const dir = ep.em('montagem'), pacote = path.join(dir, 'pacote.tar'), tmp = destinoDe(ep) + '.novo.mp4';
  rodar('tar', ['-cf', 'pacote.tar', 'index.html', 'assets'], { cwd: dir });
  let id = null, run = null, criado = false;
  try {
    log(`  enviando ${(fs.statSync(pacote).size / 1e6).toFixed(1)} MB...`);
    criado = true; gh(['release', 'create', tag, pacote, '--draft', '--title', tag, '--notes', 'Pacote temporario.']);
    id = await insistir(() => gh(['release', 'view', tag, '--json', 'databaseId', '-q', '.databaseId']));
    gh(['workflow', 'run', 'render.yml', '-f', `release_id=${id}`, '-f', `tag=${tag}`, '-f', `partes=${JSON.stringify(dividir(total))}`]);
    run = await insistir(() => JSON.parse(gh(['run', 'list', '--workflow', 'render.yml', '--limit', '20', '--json', 'databaseId,displayTitle'])).find(r => r.displayTitle.includes(tag))?.databaseId, 8);
    log(`  gerando no GitHub (execução ${run})...`);
    const t0 = Date.now(); let falhas = 0;
    for (;;) {
      await esperar(10000);
      let s; try { s = JSON.parse(gh(['run', 'view', String(run), '--json', 'status,conclusion'])); falhas = 0; } catch (e) { if (++falhas > 8) throw e; continue; }
      if (s.status === 'completed') { if (s.conclusion === 'success') break; throw new Error(`O GitHub não conseguiu gerar o vídeo (${s.conclusion}). Detalhes: gh run view ${run} --log-failed`); }
      if (Date.now() - t0 > 60 * 60000) throw new Error('Passou de 1 hora no GitHub.');
    }
    const asset = JSON.parse(gh(['api', `repos/${repo}/releases/${id}`])).assets.find(a => a.name === 'video.mp4');
    if (!asset) throw new Error('O vídeo não voltou no rascunho.');
    fs.writeFileSync(tmp, gh(['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${asset.id}`], { binario: true }));
    const dest = receber(ep, tmp, total);
    log(`  baixado; ${((Date.now() - t0) / 60000).toFixed(1)} min no GitHub`);
    try { gh(['run', 'delete', String(run)]); } catch (e) { log(`  ATENÇÃO: apague a execução ${run} na aba Actions (${e.message})`); }
    return dest;
  } finally {
    fs.rmSync(pacote, { force: true });
    if (criado) try { gh(['release', 'delete', tag, '--yes']); log('  pacote e vídeo apagados do GitHub'); } catch (e) { log(`  ATENÇÃO: confira se o rascunho ${tag} ficou no GitHub e apague (${e.message})`); }
  }
}
