// Estado da sala (carteiras, velas, notícias, memória, cérebros) e eventos ao vivo para o site.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CFG, MOEDAS, ROBOS, REPORTERES, aplicarQualidade, QUALIDADE_PADRAO } from './config.mjs';
import { agoraISO, log, usd } from './util.mjs';
import { descreve, normalizar, migrarGenoma } from './estrategias.mjs';
import { novoCerebro } from './cerebro.mjs';
import { prepararPesquisa } from './pesquisa.mjs';
import { prepararRisco } from './risco.mjs';
import { registrarOperacao, registrarEvento, existeOperacao } from './livro.mjs';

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
    { const D = novoCerebro().w.length; if (r.cerebro.w.length < D) r.cerebro.w = [...r.cerebro.w, ...new Array(D - r.cerebro.w.length).fill(0)]; else if (r.cerebro.w.length > D) r.cerebro = novoCerebro(); } // fatores novos entram com peso 0 (não perde o que já aprendeu)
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
  prepararRisco();
  // migração (dez/2026): o estudo passou de 15 em 15 min para de hora em hora (menos teste múltiplo). Só troca se ainda estava no padrão antigo.
  if (!S.migEstudo60) {
    if (S.qualidade?.estudoMin === 15 && CFG.estudoMin !== 15) { delete S.qualidade.estudoMin; registrarEvento('migracao', { resumo: `Estudo passou de 15 em 15 min para ${CFG.estudoMin} min (padrão novo; ajustável no Gerenciador)`, dados: { antes: 15, depois: CFG.estudoMin } }); }
    S.migEstudo60 = true;
  }
  // migração (dez/2026): confluência mínima baixou de 2 para 1 (operar mais). Só troca se ainda estava no padrão antigo e ninguém mexeu à mão.
  if (!S.migConf1) {
    if (S.qualidade?.confluenciaMin === 2 && QUALIDADE_PADRAO.confluenciaMin !== 2) { delete S.qualidade.confluenciaMin; registrarEvento('migracao', { resumo: `Confluência mínima baixou de 2 para ${QUALIDADE_PADRAO.confluenciaMin} confirmação (operar mais; ajustável no Gerenciador)`, dados: { antes: 2, depois: QUALIDADE_PADRAO.confluenciaMin } }); }
    S.migConf1 = true;
  }
  S.qualidade = { ...aplicarQualidade(S.qualidade || {}) };
  importarHistoricoAntigo();
}

// Migração segura: as últimas operações que já estavam no estado (até 60 por robô) entram no livro uma única vez,
// marcadas como "importadas" (sem prontuário completo, porque esses detalhes não eram guardados antes).
function importarHistoricoAntigo() {
  if (S.livroImportado) return;
  let n = 0;
  for (const r of S.robos) for (const o of r.historico || []) {
    const id = `${CFG.modo}-${r.id}-imp-${o.abriu || o.fechou}`;
    if (existeOperacao(id)) continue;
    if (registrarOperacao({ id, modo: CFG.modo, robo: r.id, robo_nome: r.nome, sala: r.andar, ativo: o.m, par: o.m + '/USD', direcao: 'COMPRA', estrategia: o.est, versao: null,
      entrada_t: o.abriu, entrada_preco: o.entrada, saida_t: o.fechou, saida_preco: o.saida, qtd: null, capital: null, resultado: o.res, resultado_pct: o.pct, taxas: null,
      duracao_s: o.abriu && o.fechou ? Math.round((o.fechou - o.abriu) / 1000) : null, motivo: o.motivo, categoria: null, regime: null, importada: true,
      dados: { importada: 'Operação anterior ao livro de registros: só resultado, preços e motivo foram preservados.' } })) n++;
  }
  S.livroImportado = true;
  if (n) registrarEvento('migracao', { resumo: `${n} operações antigas importadas para o livro (sem prontuário completo)`, dados: { n } });
}

let salvando = false, logo = null;
// salva poucos segundos depois de cada operação (o estado não fica atrás do livro se o servidor cair)
export function salvarLogo() { if (!logo) logo = setTimeout(() => { logo = null; salvar(); }, 3000); }
export async function salvar() {
  if (salvando || !S) return; salvando = true;
  try {
    await fs.mkdir(path.dirname(CFG.arquivo), { recursive: true });
    await fs.writeFile(CFG.arquivo + '.tmp', JSON.stringify(S));
    await fs.rename(CFG.arquivo + '.tmp', CFG.arquivo);
  } catch (e) { log('Erro ao salvar:', e.message); } finally { salvando = false; }
}
