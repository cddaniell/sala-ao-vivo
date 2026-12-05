// Estado da sala (carteiras, velas, notícias, memória, cérebros) e eventos ao vivo para o site.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CFG, MOEDAS, ROBOS, REPORTERES } from './config.mjs';
import { agoraISO, log, usd } from './util.mjs';
import { descreve, normalizar, migrarGenoma } from './estrategias.mjs';
import { novoCerebro } from './cerebro.mjs';
import { prepararPesquisa } from './pesquisa.mjs';

export let S = null;

/* ---------- eventos ao vivo (Server-Sent Events) ---------- */
export const clientes = new Set();
export function emitir(tipo, dados) {
  const msg = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`;
  for (const c of clientes) { try { c.write(msg); } catch { clientes.delete(c); } }
}
export function diario(robo, texto) {
  S.diario.push({ t: agoraISO(), robo, texto });
  if (S.diario.length > 300) S.diario.splice(0, S.diario.length - 300);
  emitir('evento', { robo, texto });
}
export const licao = (r, t) => { r.licoes.push({ t: agoraISO(), texto: t }); if (r.licoes.length > 40) r.licoes.shift(); };

/* ---------- operadores ---------- */
const novoRobo = b => ({ id: b.id, genoma: normalizar(b.gen, b.lim), versao: 1,
  caixa: CFG.inicial, qtd: 0, moedaPos: null, custo: 0, topo: 0, entrada: null,
  ganhos: 0, perdas: 0, acertos: 0, erros: 0, operacoes: 0, ultimaOp: 0,
  status: 'chegando na sala', fala: 'Cheguei agora. Vou ler o mercado e as notícias.',
  licoes: [], ultimoEstudo: '', historico: [], cerebro: novoCerebro(), ultimoResultado: null });

export async function carregar() {
  try { S = JSON.parse(await fs.readFile(CFG.arquivo, 'utf8')); log('Estado carregado.'); }
  catch {
    S = { criado: agoraISO(), estudos: 0, ultimoEstudo: 0, velas: {}, noticias: [], humor: {}, diario: [], robos: [] };
    diario('', `Sala aberta. Cada operador recebeu ${usd(CFG.inicial)} fictícios.`);
  }
  // atualiza estados de versões antigas sem perder nada
  S.dias ||= {}; S.calendario ||= []; S.elite ||= {}; S.estudosNovos ||= []; S.versaoEstado = 2;
  S.memoria ||= { robos: {}, mercados: {} };
  S.familias ||= {}; // acertos e erros por família de estratégia (para o sorteio de Thompson)
  for (const m of MOEDAS) {
    S.velas[m] ||= []; S.elite[m] ||= []; S.memoria.mercados[m] ||= [];
    for (const v of S.velas[m]) if (v.hu === undefined) { v.hu = v.h || 0; delete v.h; v.o ??= v.c; v.a ??= v.c; v.b ??= v.c; }
  }
  for (const t of [...MOEDAS, 'MACRO']) S.humor[t] ??= 0;
  S.diario = (S.diario || []).filter(d => d && d.texto);
  for (const b of ROBOS) {
    let r = S.robos.find(x => x.id === b.id);
    if (!r) { r = novoRobo(b); S.robos.push(r); }
    Object.assign(r, { nome: b.nome, genero: b.genero, cor: b.cor, andar: b.andar, estilo: b.estilo, perfil: b.perfil, temas: b.temas });
    r.genoma = normalizar(migrarGenoma(r.genoma), b.lim);
    r.licoes = (r.licoes || []).map(l => typeof l === 'string' ? { t: S.criado, texto: l } : l);
    r.historico ||= []; r.cerebro ||= novoCerebro(); r.topo ||= r.custo || 0;
    if (r.cerebro.w.length !== novoCerebro().w.length) r.cerebro = novoCerebro();
    S.memoria.robos[r.id] ||= [];
    r.regras = descreve(r.genoma);
  }
  S.robos = S.robos.filter(r => ROBOS.some(b => b.id === r.id));
  // redação: repórteres que leem as notícias e levam para as salas
  S.reporteres ||= [];
  for (const b of REPORTERES) {
    let r = S.reporteres.find(x => x.id === b.id);
    if (!r) { r = { id: b.id, enviadas: 0, lidas: 0, ultima: null, vistas: [] }; S.reporteres.push(r); }
    Object.assign(r, { nome: b.nome, cor: b.cor, temas: b.temas, perfil: b.perfil, genero: b.genero });
  }
  S.reporteres = S.reporteres.filter(r => REPORTERES.some(b => b.id === r.id));
  prepararPesquisa();
}

let salvando = false;
export async function salvar() {
  if (salvando || !S) return; salvando = true;
  try {
    await fs.mkdir(path.dirname(CFG.arquivo), { recursive: true });
    await fs.writeFile(CFG.arquivo + '.tmp', JSON.stringify(S));
    await fs.rename(CFG.arquivo + '.tmp', CFG.arquivo);
  } catch (e) { log('Erro ao salvar:', e.message); } finally { salvando = false; }
}
