// API da Central (Ultra Max): consultas sobre o livro de registros e ações administrativas.
// Leitura é pública (como o resto do site). Toda AÇÃO exige o token de administração e vira evento de auditoria.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CFG, ANDARES, ROBOS, ESTILOS, MOEDAS, NOME_MOEDA, QUAL, QUALIDADE_PADRAO, LIMITES_QUALIDADE, custoIdaVoltaPct } from './config.mjs';
import { S } from './estado.mjs';
import { P, fonte, tickMoeda } from './mercado.mjs';
import { FAMILIAS, descreve } from './estrategias.mjs';
import { pesosNomeados } from './cerebro.mjs';
import { consultarOperacoes, obterOperacao, operacoesLeves, operacoesCompletas, iterarOperacoes, consultarEventos, motorLivro, contarOperacoes, registrarEvento } from './livro.mjs';
import { rotasDiagnostico, acoesDiagnostico, diagnosticoTexto } from './central-diagnostico.mjs';
import { resumir, agrupar, curva, porPeriodo, histograma, calibracao, notaConsistencia, AMOSTRA_MIN } from './metricas.mjs';
import { padroesDeErro, regimesRuins, CATEGORIAS } from './analise.mjs';
import { estadoDe, contaDe, alterarControle, alterarRisco, alterarQualidade, reiniciarCiclo, emergencia, RISCO_PADRAO, ESTADOS } from './risco.mjs';
import { encerrarTodas } from './operar.mjs';
import { log, r2 } from './util.mjs';
import { estadoPausa, liberarPausa } from './pausa.mjs';

const inicio = Date.now();
const nomeFam = f => FAMILIAS[f]?.nome.split(' (')[0] || f || '—';
const nomeSala = n => ANDARES.find(a => a.n === +n)?.nome || `Sala ${n}`;
const patrimonio = r => r.caixa + (r.qtd > 0 && P[r.moedaPos] ? r.qtd * P[r.moedaPos] : 0);
const aberto = r => r.qtd > 0 && P[r.moedaPos] ? r.qtd * P[r.moedaPos] * (1 - CFG.slippage) * (1 - CFG.taxa) - (r.entrada?.valor ?? r.qtd * r.custo / (1 - CFG.taxa)) : 0;
const limpaNum = x => x === Infinity ? 'inf' : x;
const json = m => JSON.parse(JSON.stringify(m, (k, v) => limpaNum(v)));

/* ---------- token de administração ---------- */
let TOKEN = CFG.adminToken;
export function prepararToken() {
  if (TOKEN) return;
  const arq = path.join(CFG.dados, 'admin-token.txt');
  try { TOKEN = fs.readFileSync(arq, 'utf8').trim(); } catch {}
  if (!TOKEN) { TOKEN = crypto.randomBytes(18).toString('base64url'); fs.mkdirSync(CFG.dados, { recursive: true }); fs.writeFileSync(arq, TOKEN + '\n', { mode: 0o600 }); }
  log(`Token de administração da Central em ${arq} (ou defina ADMIN_TOKEN no config.env).`);
}
const falhas = new Map(); // limite de tentativas erradas por IP
function autorizado(req) {
  // atrás do Caddy (HTTPS) a conexão vem de 127.0.0.1: aí vale o IP repassado no X-Forwarded-For
  const local = /^(::ffff:)?127\.0\.0\.1$|^::1$/.test(req.socket.remoteAddress || ''), ip = (local && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?', f = falhas.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - f.t > 60000) { f.n = 0; f.t = Date.now(); }
  if (f.n >= 10) return { ok: false, codigo: 429, erro: 'muitas tentativas: espere 1 minuto' };
  const h = String(req.headers['x-admin-token'] || req.headers.authorization?.replace(/^Bearer\s+/i, '') || '');
  const a = Buffer.from(h), b = Buffer.from(TOKEN || '');
  if (!TOKEN || a.length !== b.length || !crypto.timingSafeEqual(a, b)) { f.n++; falhas.set(ip, f); return { ok: false, codigo: 401, erro: 'token de administração inválido' }; }
  return { ok: true };
}

/* ---------- cache leve das operações (para métricas) ---------- */
const cache = new Map();
function leves(f = {}) {
  const k = JSON.stringify(f), c = cache.get(k);
  if (c && Date.now() - c.t < 15000) return c.v;
  const v = operacoesLeves(f); cache.set(k, { t: Date.now(), v }); if (cache.size > 60) cache.delete(cache.keys().next().value);
  return v;
}
const PERIODOS = { dia: 864e5, semana: 7 * 864e5, mes: 30 * 864e5, trimestre: 90 * 864e5 };
const desde = per => PERIODOS[per] ? Date.now() - PERIODOS[per] : null;

function vivoRobo(r) {
  const b = ROBOS.find(x => x.id === r.id), c = S.controle[r.id], conta = contaDe(r.id), pat = patrimonio(r);
  return { id: r.id, nome: r.nome, cor: r.cor, sala: r.andar, salaNome: nomeSala(r.andar), estilo: r.estilo, perfil: r.perfil,
    estado: estadoDe(r.id), controle: c, moedasPermitidas: b.lim.moedas, familiasPermitidas: ESTILOS[b.estilo].familias,
    estrategia: r.genoma.estrategia, estrategiaNome: nomeFam(r.genoma.estrategia), regra: r.regras, versao: r.versao, moeda: r.genoma.moeda,
    modeloAtualizado: r.cerebro?.treinadoEm || null, cerebroN: r.cerebro?.n || 0,
    saldoInicial: CFG.inicial, caixa: r2(r.caixa), patrimonio: r2(pat), rentabilidade: pat / CFG.inicial - 1,
    posicao: r.qtd > 0 ? { moeda: r.moedaPos, qtd: r.qtd, precoMedio: r.custo, valor: r2(r.qtd * (P[r.moedaPos] || 0)), aberto: r2(aberto(r)), desde: r.entrada?.t, stop: r.entrada?.stopPreco, alvo: r.entrada?.alvoPreco, op: r.entrada?.id } : null,
    riscoAtual: r.qtd > 0 ? r2(r.qtd * r.custo * r.genoma.stop / 100) : 0, ddAtual: conta.pico > 0 ? Math.max(0, 1 - pat / conta.pico) : 0,
    plDia: conta.plDia || 0, plSemana: conta.plSemana || 0, opsDia: conta.opsDia || 0, atividade: r.atividadeDet || r.status };
}

/* ---------- respostas ---------- */
function resumoCentral(q) {
  const ops = leves({ de: desde(q.periodo) }), capital = CFG.inicial * S.robos.length, m = resumir(ops, capital), c = curva(ops, capital);
  const rs = S.robos, pats = rs.reduce((s, r) => s + patrimonio(r), 0), alocado = rs.filter(r => r.qtd > 0).reduce((s, r) => s + r.qtd * (P[r.moedaPos] || 0), 0);
  const passo = Math.max(1, Math.ceil(c.pontos.length / 400)); // no máximo ~400 pontos no gráfico
  return json({
    modo: CFG.modo, periodo: q.periodo || 'tudo', metricas: m, capitalInicial: capital, patrimonio: r2(pats), alocado: r2(alocado), disponivel: r2(rs.reduce((s, r) => s + r.caixa, 0)),
    abertas: rs.filter(r => r.qtd > 0).length, emAberto: r2(rs.reduce((s, r) => s + aberto(r), 0)),
    curva: c.pontos.filter((_, i) => i % passo === 0 || i === c.pontos.length - 1).map(p => ({ t: p.t, acc: r2(p.acc), dd: Math.round(p.dd * 1e4) / 1e4 })),
    porRobo: agrupar(ops, 'robo', () => CFG.inicial).map(g => ({ ...g, nome: S.robos.find(r => r.id === g.chave)?.nome || g.chave })).sort((a, b) => b.liquido - a.liquido),
    porSala: agrupar(ops, 'sala').map(g => ({ ...g, nome: nomeSala(g.chave) })).sort((a, b) => b.liquido - a.liquido),
    porAtivo: agrupar(ops, 'ativo').sort((a, b) => b.liquido - a.liquido),
    porEstrategia: agrupar(ops, 'estrategia').map(g => ({ ...g, nome: nomeFam(g.chave) })).sort((a, b) => b.liquido - a.liquido),
    dias: porPeriodo(ops, 'dia').slice(-60), semanas: porPeriodo(ops, 'semana').slice(-26), meses: porPeriodo(ops, 'mes').slice(-24),
    distribuicao: histograma(ops), emergencia: S.emergencia,
  });
}

function ranking(q) {
  const ops = leves({ de: desde(q.periodo) }), por = agrupar(ops, 'robo', () => CFG.inicial);
  const linhas = S.robos.map(r => { const g = por.find(x => x.chave === r.id) || resumir([], CFG.inicial); return { id: r.id, nome: r.nome, cor: r.cor, sala: r.andar, salaNome: nomeSala(r.andar), estrategia: nomeFam(r.genoma.estrategia), ...g, nota: notaConsistencia(g) }; });
  const comAmostra = linhas.filter(l => l.nota != null).sort((a, b) => b.nota - a.nota);
  const melhorPor = chave => { const out = {}; for (const o of ops) { (out[o[chave]] ||= []).push(o); } return Object.entries(out).map(([k, l]) => { const g = agrupar(l, 'robo', () => CFG.inicial).map(x => ({ ...x, nota: notaConsistencia(x) })).filter(x => x.nota != null).sort((a, b) => b.nota - a.nota)[0]; return g ? { chave: k, nome: chave === 'estrategia' ? nomeFam(k) : k, robo: g.chave, roboNome: S.robos.find(r => r.id === g.chave)?.nome, n: g.n, nota: g.nota, liquido: g.liquido } : { chave: k, nome: chave === 'estrategia' ? nomeFam(k) : k, robo: null, n: l.length }; }); };
  const semana = agrupar(leves({ de: desde('semana') }), 'robo', () => CFG.inicial).map(x => ({ ...x, nota: notaConsistencia(x) })).filter(x => x.nota != null).sort((a, b) => b.nota - a.nota)[0];
  const mes = agrupar(leves({ de: desde('mes') }), 'robo', () => CFG.inicial).map(x => ({ ...x, nota: notaConsistencia(x) })).filter(x => x.nota != null).sort((a, b) => b.nota - a.nota)[0];
  const nm = id => S.robos.find(r => r.id === id)?.nome;
  const revisao = linhas.filter(l => l.amostraOk && (l.tstat < -1.5 || l.ddMax > 0.1 || (l.profitFactor != null && l.profitFactor < 0.8)))
    .map(l => ({ id: l.id, nome: l.nome, n: l.n, motivo: [l.tstat < -1.5 && `perde de forma consistente (t = ${l.tstat.toFixed(2)})`, l.ddMax > 0.1 && `drawdown de ${(l.ddMax * 100).toFixed(1)}%`, l.profitFactor < 0.8 && `profit factor ${l.profitFactor.toFixed(2)}`].filter(Boolean).join('; ') }));
  return json({
    periodo: q.periodo || 'tudo', amostraMinima: AMOSTRA_MIN, linhas: [...comAmostra, ...linhas.filter(l => l.nota == null).sort((a, b) => b.n - a.n)],
    destaques: {
      semana: semana ? { id: semana.chave, nome: nm(semana.chave), n: semana.n, nota: semana.nota } : null,
      mes: mes ? { id: mes.chave, nome: nm(mes.chave), n: mes.n, nota: mes.nota } : null,
      consistente: comAmostra[0] ? { id: comAmostra[0].id, nome: comAmostra[0].nome, n: comAmostra[0].n, nota: comAmostra[0].nota } : null,
      maiorDrawdown: [...linhas].filter(l => l.n).sort((a, b) => b.ddMax - a.ddMax)[0] || null,
      porAtivo: melhorPor('ativo'), porEstrategia: melhorPor('estrategia'), revisao,
    },
    criterio: `Nota de consistência = estatística t da expectativa por operação (média ÷ erro padrão) menos 5 × drawdown máximo. Precisa de pelo menos ${AMOSTRA_MIN} operações no período; lucro isolado não sobe ninguém.`,
  });
}

function listaRobos(q) {
  const ops = leves({ de: desde(q.periodo) }), por = agrupar(ops, 'robo', () => CFG.inicial);
  return json(S.robos.map(r => ({ ...vivoRobo(r), metricas: por.find(x => x.chave === r.id) || resumir([], CFG.inicial) })));
}

function detalheRobo(id, q) {
  const r = S.robos.find(x => x.id === id); if (!r) return null;
  const ops = leves({ robo: id, de: desde(q.periodo) }), m = resumir(ops, CFG.inicial), ult = ops.at(-1) || null;
  const perdas = operacoesCompletas({ robo: id, resultado: 'neg' }, 200).filter(o => !o.importada);
  const comChance = operacoesCompletas({ robo: id }, 1000).filter(o => !o.importada).map(o => ({ chance: o.dados?.entrada?.cerebro?.pontuacao ?? null, y: o.resultado > 0 ? 1 : 0 }));
  return json({
    ...vivoRobo(r), metricas: m, ultima: ult, genoma: r.genoma,
    curva: curva(ops, CFG.inicial).pontos.map(p => ({ t: p.t, acc: r2(p.acc), dd: Math.round(p.dd * 1e4) / 1e4 })),
    porAtivo: agrupar(ops, 'ativo'), porEstrategia: agrupar(ops, 'estrategia').map(g => ({ ...g, nome: nomeFam(g.chave) })),
    porRegime: agrupar(ops.filter(o => o.regime), 'regime'),
    erros: padroesDeErro(perdas), regimesEvitados: regimesRuins(leves({ robo: id, de: Date.now() - 30 * 864e5 })),
    calibracao: calibracao(comChance),
    cerebro: { n: r.cerebro.n, acertoForaTreino: r.cerebro.acerto, base: r.cerebro.base, reais: r.cerebro.reais, treinadoEm: r.cerebro.treinadoEm, pesos: pesosNomeados(r.cerebro) },
    versoes: consultarEventos({ robo: id, tipo: 'versao-estrategia', por: 30 }).itens,
    auditoria: consultarEventos({ robo: id, por: 30 }).itens.filter(e => e.tipo !== 'versao-estrategia'),
    licoes: r.licoes.slice(-15).reverse(), ultimoEstudo: r.ultimoEstudo, memoria: S.memoria.robos[id]?.length || 0,
  });
}

function salas(q) {
  const ops = leves({ de: desde(q.periodo) });
  return json(ANDARES.filter(a => S.robos.some(r => r.andar === a.n)).map(a => {
    const rs = S.robos.filter(r => r.andar === a.n), os = ops.filter(o => o.sala === a.n), m = resumir(os, CFG.inicial * rs.length);
    return { ...a, robos: rs.length, metricas: m, patrimonio: r2(rs.reduce((s, r) => s + patrimonio(r), 0)), abertas: rs.filter(r => r.qtd > 0).length, emAberto: r2(rs.reduce((s, r) => s + aberto(r), 0)) };
  }));
}
function detalheSala(n, q) {
  const a = ANDARES.find(x => x.n === +n); if (!a) return null;
  const rs = S.robos.filter(r => r.andar === a.n), ops = leves({ sala: a.n, de: desde(q.periodo) });
  const por = agrupar(ops, 'robo', () => CFG.inicial);
  const robos = rs.map(r => { const g = por.find(x => x.chave === r.id) || resumir([], CFG.inicial); return { ...vivoRobo(r), metricas: g, nota: notaConsistencia(g), erros: ops.filter(o => o.robo === r.id && o.resultado <= 0).length }; });
  const comAmostra = robos.filter(x => x.nota != null).sort((x, y) => y.nota - x.nota);
  const porEst = agrupar(ops, 'estrategia').map(g => ({ ...g, nome: nomeFam(g.chave), nota: notaConsistencia(g) }));
  return json({
    ...a, metricas: resumir(ops, CFG.inicial * rs.length), robos, curva: curva(ops, CFG.inicial * rs.length).pontos.map(p => ({ t: p.t, acc: r2(p.acc), dd: Math.round(p.dd * 1e4) / 1e4 })),
    comparacao: {
      melhor: comAmostra[0] ? { id: comAmostra[0].id, nome: comAmostra[0].nome, nota: comAmostra[0].nota, n: comAmostra[0].metricas.n } : null,
      pior: comAmostra.length > 1 ? { id: comAmostra.at(-1).id, nome: comAmostra.at(-1).nome, nota: comAmostra.at(-1).nota, n: comAmostra.at(-1).metricas.n } : null,
      menorDrawdown: robos.filter(x => x.metricas.n).sort((x, y) => x.metricas.ddMax - y.metricas.ddMax)[0]?.nome || null,
      maisErros: robos.filter(x => x.metricas.n).sort((x, y) => y.erros - x.erros)[0]?.nome || null,
      estrategiaConsistente: porEst.filter(x => x.nota != null).sort((x, y) => y.nota - x.nota)[0]?.nome || null,
      semAmostra: robos.filter(x => x.nota == null).map(x => `${x.nome} (${x.metricas.n})`),
    },
    porEstrategia: porEst, abertas: robos.filter(x => x.posicao).map(x => ({ id: x.id, nome: x.nome, ...x.posicao })),
    recentes: consultarOperacoes({ sala: a.n, por: 25 }).itens,
    versoes: rs.flatMap(r => consultarEventos({ robo: r.id, tipo: 'versao-estrategia', por: 10 }).itens).sort((x, y) => y.t - x.t).slice(0, 30),
  });
}

function laboratorios(q) {
  const exp = consultarEventos({ tipo: 'experimento', por: Math.min(100, +q.por || 40), pagina: q.pagina });
  const lab = detalheSala(4, q);
  const todos = consultarEventos({ tipo: 'experimento', por: 200 }).itens;
  const porEst = {}; for (const e of todos) { const k = e.dados?.estrategia; if (!k) continue; const s = porEst[k] ||= { estrategia: k, nome: nomeFam(k), testes: 0, aprovadas: 0, retB: 0, retC: 0, bhB: 0, bhC: 0, acerto: 0, queda: 0 }; s.testes++; if (e.dados.aprovada) s.aprovadas++; const f = e.dados.final || {}; s.retB += f.retB || 0; s.retC += f.retC || 0; s.bhB += f.bhB || 0; s.bhC += f.bhC || 0; s.acerto += f.acerto || 0; s.queda += f.quedaMax || 0; }
  const comparacao = Object.values(porEst).map(s => ({ ...s, retB: s.retB / s.testes, retC: s.retC / s.testes, bhB: s.bhB / s.testes, bhC: s.bhC / s.testes, acerto: s.acerto / s.testes, queda: s.queda / s.testes })).sort((a, b) => b.aprovadas / b.testes - a.aprovadas / a.testes);
  return json({
    laboratorio: lab, pesquisa: { testes: S.pesquisa?.testes || 0, aprovadas: S.pesquisa?.aprovadas || 0, reprovadas: S.pesquisa?.reprovadas || 0,
      ativas: Object.values(S.pesquisa?.pessoas || {}).flatMap(p => p.ativas.map(h => ({ pesquisador: p.nome, titulo: h.titulo, origem: h.origem, rodada: h.rodada, max: h.max, moeda: h.g.moeda, estrategia: nomeFam(h.g.estrategia), inicio: h.ref, atual: h.av, notas: h.notas.slice(-5) }))),
      ideias: (S.pesquisa?.ideias || []).map(({ g, ...x }) => x) },
    experimentos: exp, comparacao, custos: { taxaPct: CFG.taxa * 100, slippagePct: CFG.slippage * 100 },
    metodo: 'Cada hipótese é testada no histórico de velas de 1 min com taxa e slippage. Walk-forward: o trecho A (50%) treina, B e C (25% cada) são fora da amostra. Uma regra só substitui outra se melhorar a nota sem piorar em B e C. O benchmark é comprar e segurar no mesmo trecho.',
  });
}

function estrategias(q) {
  const ops = leves({ de: desde(q.periodo) });
  const fam = agrupar(ops, 'estrategia').map(g => ({ ...g, nome: nomeFam(g.chave), nota: notaConsistencia(g) }));
  return json({
    familias: Object.entries(FAMILIAS).map(([k, f]) => ({ id: k, nome: f.nome, base: f.base, usadaPor: S.robos.filter(r => r.genoma.estrategia === k).map(r => r.nome), metricas: fam.find(x => x.chave === k) || null })),
    porEstrategiaAtivo: agrupar(ops, o => o.estrategia + '|' + o.ativo).map(g => ({ ...g, estrategia: nomeFam(g.chave.split('|')[0]), ativo: g.chave.split('|')[1] })),
    hallDaFama: Object.fromEntries(MOEDAS.map(m => [m, (S.elite[m] || []).slice(0, 8).map(e => ({ robo: e.robo, estrategia: nomeFam(e.g.estrategia), nota: e.nota, acerto: e.acerto, regra: descreve(e.g) }))])),
    versoes: consultarEventos({ tipo: 'versao-estrategia', por: 40, pagina: q.pagina }),
  });
}

let intelCache = { t: 0, v: null };
function inteligencia() {
  if (intelCache.v && Date.now() - intelCache.t < 30000) return intelCache.v;
  const completas = operacoesCompletas({}, 3000).filter(o => !o.importada);
  const perdas = completas.filter(o => o.resultado <= 0);
  const cal = calibracao(completas.map(o => ({ chance: o.dados?.entrada?.cerebro?.pontuacao ?? null, y: o.resultado > 0 ? 1 : 0 })));
  const ops = leves({ de: Date.now() - 30 * 864e5 }).filter(o => o.regime);
  const regimes = [...new Set(ops.map(o => o.regime))];
  const matriz = agrupar(ops, o => o.estrategia + '|' + o.regime).map(g => ({ estrategia: nomeFam(g.chave.split('|')[0]), regime: g.chave.split('|')[1], n: g.n, acerto: g.acerto, expectativa: g.expectativa, tstat: g.tstat }));
  const porRobo = S.robos.map(r => ({ id: r.id, nome: r.nome, ...padroesDeErro(perdas.filter(o => o.robo === r.id)), evitados: regimesRuins(ops.filter(o => o.robo === r.id)) }));
  const v = { calibracao: cal, errosGerais: padroesDeErro(perdas), categorias: Object.entries(CATEGORIAS).map(([k, c]) => ({ categoria: k, sugestao: c.sugestao })),
    regimes, matriz, porRobo, analisadas: completas.length,
    decisoesNaoOperar: consultarEventos({ tipo: 'decisao-nao-operar', por: 20 }).itens,
    observados: consultarEventos({ tipo: 'sinal-observado', por: 20 }).itens,
    avisos: [
      'A pontuação do cérebro não é probabilidade: a tabela de calibração mostra o quanto ela acerta de verdade.',
      'Padrões de erro só são declarados com 8+ perdas analisadas, categoria em 40%+ delas e limite inferior de Wilson ≥ 25%.',
      'O filtro de regime só age com 12+ operações no regime e expectativa negativa com t ≤ −1,5, e deixa 1 em 5 sinais passar para continuar medindo.',
      'Correlação não é causa: as categorias descrevem o que foi medido na operação, não provam por que ela perdeu.',
    ] };
  intelCache = { t: Date.now(), v: json(v) };
  return intelCache.v;
}

function risco() {
  const rs = S.robos, pats = rs.reduce((s, r) => s + patrimonio(r), 0);
  const exp = Object.fromEntries(MOEDAS.map(m => [m, r2(rs.filter(r => r.qtd > 0 && r.moedaPos === m).reduce((s, r) => s + r.qtd * (P[m] || 0), 0))]));
  const total = Object.values(exp).reduce((s, x) => s + x, 0);
  return json({
    limites: S.risco, padrao: RISCO_PADRAO, emergencia: S.emergencia, patrimonio: r2(pats), exposicao: exp, exposicaoTotal: r2(total),
    exposicaoPct: pats ? total / pats : 0, posicoes: rs.filter(r => r.qtd > 0).length, totais: S.totais || {}, capitalTotal: CFG.inicial * rs.length,
    robos: rs.map(r => { const v = vivoRobo(r); return { id: v.id, nome: v.nome, estado: v.estado, motivoPausa: v.controle.motivoPausa, plDia: v.plDia, plSemana: v.plSemana, ddAtual: v.ddAtual, risco: v.riscoAtual, posicao: v.posicao }; }),
    bloqueios: consultarEventos({ tipo: 'ordem-bloqueada', por: 30 }).itens, pausas: consultarEventos({ tipo: 'risco-pausa', por: 20 }).itens,
    alavancagem: 'Nenhuma: só mercado à vista, compra com o caixa disponível (sem venda a descoberto).',
  });
}

// últimas linhas do instalador do HTTPS (infra/https.sh), para acompanhar de longe
function statusHttps() { try { return fs.readFileSync(path.join(CFG.dados, 'https-status.txt'), 'utf8').trim().split('\n').slice(-5); } catch { return null; } }
function sistema() {
  return json({ modo: CFG.modo, modos: { simulacao: 'Preços simulados e capital virtual', paper: 'Preços reais, ordens simuladas com taxa e slippage', real: 'Indisponível: não existe integração com corretora' },
    livro: motorLivro(), operacoesNoLivro: contarOperacoes(), fonte: fonte.nome, ultimoTick: fonte.ultimoTick, ticks: tickMoeda, desde: inicio, node: process.version,
    taxaPct: CFG.taxa * 100, slippagePct: CFG.slippage * 100, robos: S.robos.length, estados: ESTADOS, arquivoEstado: path.basename(CFG.arquivo), banco: path.basename(CFG.banco), https: statusHttps() });
}

/* ---------- CSV ---------- */
const CSV_COLS = [['id', 'id'], ['saida_t', 'data_saida'], ['entrada_t', 'data_entrada'], ['robo_nome', 'robo'], ['sala', 'sala'], ['ativo', 'ativo'], ['par', 'par'], ['direcao', 'direcao'], ['estrategia', 'estrategia'], ['versao', 'versao'], ['entrada_preco', 'preco_entrada'], ['saida_preco', 'preco_saida'], ['qtd', 'quantidade'], ['capital', 'capital'], ['resultado', 'resultado_usd'], ['resultado_pct', 'resultado_pct'], ['taxas', 'custos_usd'], ['duracao_s', 'duracao_s'], ['motivo', 'motivo_saida'], ['categoria', 'categoria_erro'], ['regime', 'regime'], ['importada', 'importada']];
const esc = v => { if (v == null) return ''; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function csv(res, q) {
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="operacoes-${CFG.modo}-${new Date().toISOString().slice(0, 10)}.csv"` });
  res.write('﻿' + CSV_COLS.map(c => c[1]).join(',') + '\n');
  for (const o of iterarOperacoes(q)) res.write(CSV_COLS.map(([k]) => esc(k.endsWith('_t') && o[k] ? new Date(o[k]).toISOString() : k === 'sala' ? nomeSala(o[k]) : o[k])).join(',') + '\n');
  res.end();
}
// Relatório em texto (Markdown) do período, com os números do livro.
function relatorio(res, q) {
  const r = resumoCentral(q), k = ranking(q), m = r.metricas, f = x => x == null ? '—' : (x * 100).toFixed(2) + '%', u = x => 'US$ ' + (x || 0).toFixed(2);
  const linhas = [`# Relatório da Central — modo ${CFG.modo.toUpperCase()} (dinheiro fictício)`, '', `Período: ${q.periodo || 'tudo'} · gerado em ${new Date().toISOString()}`, '',
    '## Resultado', '', `- Operações: ${m.n} (${m.vencedoras} positivas, ${m.perdedoras} negativas)`, `- Resultado líquido: ${u(m.liquido)} (lucro ${u(m.lucro)}, prejuízo ${u(m.prejuizo)}, custos ${u(m.taxas)})`,
    `- Taxa de acerto: ${f(m.acerto)} (IC 95%: ${m.acertoIC ? f(m.acertoIC[0]) + ' a ' + f(m.acertoIC[1]) : '—'})`, `- Profit factor: ${m.profitFactor == null ? '—' : m.profitFactor === 'inf' ? '∞' : m.profitFactor.toFixed(2)}`, `- Drawdown máximo: ${f(m.ddMax)} (${u(m.ddMaxUsd)})`, '',
    '## Ranking por consistência', '', k.criterio, '', '| # | Robô | Sala | Operações | Líquido | Acerto | Nota |', '|---|---|---|---|---|---|---|',
    ...k.linhas.map((l, i) => `| ${l.nota == null ? '—' : i + 1} | ${l.nome} | ${l.salaNome} | ${l.n} | ${u(l.liquido)} | ${f(l.acerto)} | ${l.nota == null ? 'amostra insuficiente' : l.nota.toFixed(2)} |`), '',
    '## Por sala', '', ...r.porSala.map(s => `- ${s.nome}: ${s.n} operações, ${u(s.liquido)}, acerto ${f(s.acerto)}`), '',
    '> Resultados de simulação/paper trading. Não são operações executadas em corretora e não garantem resultado real.'];
  res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': `attachment; filename="relatorio-${CFG.modo}-${new Date().toISOString().slice(0, 10)}.md"` });
  res.end(linhas.join('\n'));
}

/* ---------- gerenciador: tudo o que a administração pode configurar, num lugar só ---------- */
function gerenciador() {
  return {
    qualidade: { ...QUAL }, qualidadePadrao: QUALIDADE_PADRAO, limitesQualidade: LIMITES_QUALIDADE,
    risco: { ...S.risco }, riscoPadrao: RISCO_PADRAO, custoIdaVoltaPct: custoIdaVoltaPct(), taxa: CFG.taxa, slippage: CFG.slippage,
    robos: S.robos.map(r => { const c = S.controle[r.id] || {}, conta = contaDe(r.id); return { id: r.id, nome: r.nome, cor: r.cor, sala: nomeSala(r.andar), estado: estadoDe(r.id), auto: !!c.auto, motivo: c.motivoPausa || '', capitalMax: c.capitalMax ?? null, maxOpsDia: c.maxOpsDia ?? null, perdaDiariaMax: c.perdaDiariaMax ?? null, metaLucroDia: c.metaLucroDia ?? null, opsHoje: conta.opsDia || 0, plHoje: r2(conta.plDia || 0), estrategia: nomeFam(r.genoma.estrategia), regras: r.regras }; }),
  };
}

/* ---------- roteamento ---------- */
async function corpo(req) {
  let s = ''; for await (const c of req) { s += c; if (s.length > 20000) throw new Error('corpo grande demais'); }
  return s ? JSON.parse(s) : {};
}
export async function rotear(req, res, url) {
  const q = Object.fromEntries(url.searchParams), p = url.pathname;
  const enviar = (d, codigo = 200) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(d)); return true; };
  if (req.method === 'POST' && p.startsWith('/api/admin/')) {
    const a = autorizado(req); if (!a.ok) return enviar({ erro: a.erro }, a.codigo);
    let b; try { b = await corpo(req); } catch (e) { return enviar({ erro: 'JSON inválido' }, 400); }
    const ator = 'administração' + (b.operador ? ` (${String(b.operador).slice(0, 30)})` : '');
    try {
      if (p === '/api/admin/verificar') return enviar({ ok: true });
      let m;
      if ((m = p.match(/^\/api\/admin\/robos\/([\w-]+)\/controle$/))) return enviar({ ok: true, controle: alterarControle(m[1], b.mudancas || {}, ator) });
      if ((m = p.match(/^\/api\/admin\/robos\/([\w-]+)\/reiniciar$/))) { reiniciarCiclo(m[1], ator); return enviar({ ok: true }); }
      if (p === '/api/admin/risco') return enviar({ ok: true, limites: alterarRisco(b.mudancas || {}, ator) });
      if (p === '/api/admin/qualidade') return enviar({ ok: true, qualidade: alterarQualidade(b.mudancas || {}, ator) });
      if (p === '/api/admin/pausa-noticia') return enviar({ ok: true, pausa: liberarPausa(!!b.liberar, ator, b.motivo) });
      if (p === '/api/admin/emergencia') { emergencia(!!b.ativa, ator, b.motivo); return enviar({ ok: true, emergencia: S.emergencia }); }
      if (p === '/api/admin/encerrar-posicoes') {
        if (b.confirmar !== 'ENCERRAR') return enviar({ erro: 'confirme digitando ENCERRAR' }, 400);
        return enviar({ ok: true, encerradas: encerrarTodas(ator) });
      }
      if (p.startsWith('/api/admin/diagnostico/')) { const r = acoesDiagnostico(p, b, ator); if (r) return enviar(r); }
      return enviar({ erro: 'ação desconhecida' }, 404);
    } catch (e) { registrarEvento('admin-erro', { ator, resumo: `Ação recusada em ${p}: ${e.message}` }); return enviar({ erro: e.message }, 400); }
  }
  if (req.method !== 'GET') return false;
  let m;
  if (p === '/api/central/resumo') return enviar(resumoCentral(q));
  if (p === '/api/central/ranking') return enviar(ranking(q));
  if (p === '/api/central/robos') return enviar(listaRobos(q));
  if ((m = p.match(/^\/api\/central\/robos\/([\w-]+)$/))) { const d = detalheRobo(m[1], q); return d ? enviar(d) : enviar({ erro: 'robô não encontrado' }, 404); }
  if (p === '/api/central/salas') return enviar(salas(q));
  if ((m = p.match(/^\/api\/central\/salas\/(\d+)$/))) { const d = detalheSala(m[1], q); return d ? enviar(d) : enviar({ erro: 'sala não encontrada' }, 404); }
  if (p === '/api/central/laboratorios') return enviar(laboratorios(q));
  if (p === '/api/central/estrategias') return enviar(estrategias(q));
  if (p === '/api/central/inteligencia') return enviar(inteligencia());
  if (p === '/api/central/risco') return enviar(risco());
  if (p === '/api/central/pausa-noticia') return enviar(estadoPausa());
  if (p === '/api/central/gerenciador') return enviar(gerenciador());
  if (p === '/api/central/sistema') return enviar(sistema());
  if (p === '/api/central/operacoes') return enviar(consultarOperacoes(q));
  if (p === '/api/central/operacoes.csv') { csv(res, q); return true; }
  if (p === '/api/central/relatorio.md') { relatorio(res, q); return true; }
  if ((m = p.match(/^\/api\/central\/operacoes\/([\w.:-]+)$/))) { const o = obterOperacao(m[1]); return o ? enviar(json({ ...o, salaNome: nomeSala(o.sala), estrategiaNome: nomeFam(o.estrategia) })) : enviar({ erro: 'operação não encontrada' }, 404); }
  if (p === '/api/central/eventos') return enviar(consultarEventos(q));
  if (p === '/api/central/diagnostico.txt') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(diagnosticoTexto()); return true; }
  if (p.startsWith('/api/central/diagnostico')) { const d = rotasDiagnostico(p, q); if (d) return d.status ? enviar({ erro: d.erro }, d.status) : enviar(d); }
  return false;
}
