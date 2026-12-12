// Central de Diagnóstico: junta os dados reais (livro, estado vivo, velas) e serve o diagnóstico,
// o laboratório de recuperação isolado, o comparador de versões, o supervisor, o relatório diário e a linha do tempo.
// Nada daqui altera estratégia em produção sem uma ação de administração com token, confirmação e registro na auditoria.
import { CFG, ROBOS, MOEDAS } from './config.mjs';
import { S, salvar } from './estado.mjs';
import { tickMoeda, fonte } from './mercado.mjs';
import { operacoesLeves, operacoesCompletas, eventosEntre, consultarEventos, registrarEvento } from './livro.mjs';
import { resumir } from './metricas.mjs';
import { diagnosticarRobo, coletivo, mercado, auditoriaTecnica, recomendar, supervisionar, grupos, media } from './diagnostico.mjs';
import { Indicadores } from './indicadores.mjs';
import { avaliar, simular } from './estudo.mjs';
import { descreve, diferencas, FAMILIAS } from './estrategias.mjs';
import { hojeBR, r2 } from './util.mjs';
import { aprovada, acertoFora, descricaoRigor, reprovacoes, pfFora, pBinomial } from './rigor.mjs';
import { resumoEscalacao } from './escalacao.mjs';

/* ---------- auditoria do processo de aprovação (versões e ideias) ---------- */
const mediana = xs => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
let cacheAprov = { t: 0, v: null };
export function auditoriaAprovacoes(dias = 7) {
  if (cacheAprov.v && Date.now() - cacheAprov.t < 300000) return cacheAprov.v;
  const de = Date.now() - dias * 864e5;
  const exps = eventosEntre({ de, tipos: ['experimento'] }, 60000).map(e => e.dados).filter(Boolean);
  const vers = eventosEntre({ de, tipos: ['versao-estrategia'] }, 20000).map(e => e.dados).filter(Boolean);
  const resumoDe = avs => ({
    n: avs.length,
    medianaOps: mediana(avs.map(a => a.trades || 0)), medianaFora: mediana(avs.map(a => a.tradesFora || 0)),
    comMenosDe10Fora: avs.filter(a => (a.tradesFora || 0) < 10).length,
    passariamNoRigor: avs.filter(a => aprovada(a)).length,
    acertoBacktestMedio: avs.length ? avs.reduce((s, a) => s + (a.acerto || 0), 0) / avs.length : null,
    acertoForaMedio: avs.length ? avs.reduce((s, a) => s + acertoFora(a), 0) / avs.length : null,
  });
  const aprov = exps.filter(d => d.aprovada).map(d => d.final);
  const v = {
    dias, criterioAtual: descricaoRigor(),
    ideias: { testadas: exps.length, aprovadas: aprov.length, taxaAprovacao: exps.length ? aprov.length / exps.length : null, aprovadasResumo: resumoDe(aprov.filter(Boolean)),
      testesPorIdeia: mediana(exps.map(d => d.rodadas || 0)) },
    versoes: { trocas: vers.length, resumo: resumoDe(vers.map(d => d.depois?.avaliacao).filter(Boolean)) },
    revisao: S.pesquisa?.ultimaRevisao || null,
  };
  cacheAprov = { t: Date.now(), v };
  return v;
}


const H = 3600e3, DIA = 24 * H;
const nomeFam = f => FAMILIAS[f]?.nome.split(' (')[0] || f || '—';
const limpa = m => JSON.parse(JSON.stringify(m, (k, v) => v === Infinity ? 'inf' : v === -Infinity ? '-inf' : (typeof v === 'number' && Number.isNaN(v)) ? null : v));
const TIPOS_EV = ['versao-estrategia', 'controle', 'risco-limites', 'risco-pausa', 'servidor-iniciado', 'servidor-parado', 'emergencia-ativada', 'emergencia-desativada', 'ordem-bloqueada', 'pos-saida', 'admin-erro', 'erro', 'experimento', 'experimento-lab', 'versao-restaurada', 'versao-promovida'];

/* ---------- coleta (com cache curto: o diagnóstico completo custa alguns milissegundos por mil operações) ---------- */
let cache = { t: 0, d: null };
export function limparCacheDiagnostico() { cache = { t: 0, d: null }; }
export function diagnosticoCompleto(agora = Date.now()) {
  if (cache.d && agora - cache.t < 60000) return cache.d;
  const t0 = Date.now();
  const ops = operacoesLeves({}), detalhes = new Map(operacoesCompletas({ de: agora - 7 * DIA }, 5000).map(o => [o.id, o]));
  const eventos = eventosEntre({ de: agora - 7 * DIA, tipos: TIPOS_EV });
  const cfg = { taxa: CFG.taxa, slippage: CFG.slippage, inicial: CFG.inicial };
  // resultado médio por regime de TODOS os robôs (para saber se o regime explica a perda de um robô específico)
  const glob = {}; for (const o of ops) if (o.regime) { const g = glob[o.regime] ||= { n: 0, s: 0 }; g.n++; g.s += o.resultado; }
  const robos = S.robos.map(r => ({ id: r.id, nome: r.nome, cor: r.cor, estrategia: r.genoma.estrategia, estilo: ROBOS.find(b => b.id === r.id)?.estilo, versao: r.versao }));
  const diags = robos.map(rb => {
    const meus = {}; for (const o of ops) if (o.robo === rb.id && o.regime) { const g = meus[o.regime] ||= { n: 0, s: 0 }; g.n++; g.s += o.resultado; }
    const outros = Object.fromEntries(Object.entries(glob).map(([k, g]) => { const m = meus[k] || { n: 0, s: 0 }, n = g.n - m.n; return [k, { n, media: n ? (g.s - m.s) / n : 0 }]; }));
    return diagnosticarRobo(rb, { agora, ops, detalhes, eventos, cfg, outros });
  });
  const aud = auditoriaTecnica({ agora, velas: S.velas, ultimoTick: tickMoeda, ops, detalhes, eventos, cfg });
  for (const d of diags) d.recomendacoes = recomendar(d, aud.achados);
  const col = coletivo(diags, ops, { agora, robos });
  const merc = mercado(S.velas, { agora });
  const sup = supervisionar({ diags, col, merc, aud });
  // visão geral
  const corte = agora - DIA, rec = ops.filter(o => o.saida_t >= corte), mt = resumir(ops, CFG.inicial * S.robos.length), mr = resumir(rec, CFG.inicial * S.robos.length);
  const porRoboTotal = diags.map(d => d.metricas.total);
  const est = Object.fromEntries(Object.keys(FAMILIAS).map(f => [f, ops.filter(o => o.estrategia === f)]));
  const degradandoEst = Object.entries(est).filter(([, l]) => l.length >= 10).map(([f, l]) => {
    const a = l.filter(o => o.saida_t < corte), b = l.filter(o => o.saida_t >= corte);
    return { f, nome: nomeFam(f), antes: a.length ? media(a.map(o => o.resultado)) : null, depois: b.length ? media(b.map(o => o.resultado)) : null, n: b.length };
  }).filter(x => x.antes != null && x.depois != null && x.n >= 3 && x.depois < x.antes && x.depois < 0);
  const pat = S.robos.reduce((s, r) => s + r.caixa + (r.qtd > 0 ? r.qtd * (r.custo || 0) : 0), 0), pico = Object.values(S.contas || {}).reduce((s, c) => s + (c.pico || 0), 0);
  const visao = {
    monitorados: S.robos.length, lucrativos: porRoboTotal.filter(m => m.n && m.liquido > 0).length, prejuizo: porRoboTotal.filter(m => m.n && m.liquido < 0).length,
    suspensos: Object.values(S.controle || {}).filter(c => c.estado !== 'ativo').length, degradando: diags.filter(d => d.situacao === 'degradando').length,
    operacoes: mt.n, operacoes24h: mr.n, acerto: mt.acerto, acerto24h: mr.acerto, liquido: mt.liquido, liquido24h: mr.liquido,
    drawdownAtual: pico > 0 ? Math.max(0, 1 - pat / pico) : null, maiorSequencia: Math.max(0, ...porRoboTotal.map(m => m.perdasSeguidas)), custos: mt.taxas, custos24h: mr.taxas,
    estrategiasDegradando: degradandoEst, problemasTecnicos: aud.achados.filter(a => a.nivel >= 2).length,
    porDia: (() => { const g = new Map(); for (const o of ops) { const k = hojeBR(o.saida_t); const v = g.get(k) || { dia: k, resultado: 0, custos: 0, n: 0 }; v.resultado += o.resultado; v.custos += o.taxas || 0; v.n++; g.set(k, v); } return [...g.values()].slice(-30); })(),
    custoAtual: { taxaPct: CFG.taxa * 100, slippagePct: CFG.slippage * 100, idaEVoltaPct: 2 * (CFG.taxa + CFG.slippage) * 100 },
  };
  // ponto de equilíbrio de cada robô com o custo atual (fato aritmético a partir do alvo e do stop configurados)
  const equilibrio = S.robos.map(r => {
    const a = r.genoma.alvo / 100, s = r.genoma.stop / 100, c = CFG.taxa + CFG.slippage, c0 = CFG.taxa;
    const be = cc => { const w = a - 2 * cc, l = s + 2 * cc; return w <= 0 ? null : l / (w + l); };
    return { id: r.id, nome: r.nome, alvo: r.genoma.alvo, stop: r.genoma.stop, semSlippage: be(c0), atual: be(c) };
  });
  const d = limpa({ geradoEm: agora, ms: Date.now() - t0, modo: CFG.modo, fonte: fonte.nome, visao, equilibrio, robos: diags.map(x => ({ id: x.id, nome: x.nome, cor: x.cor, estrategia: nomeFam(x.estrategia), situacao: x.situacao, inicioPiora: x.inicioPiora, recente: x.metricas.recente, total: x.metricas.total, recomendacao: x.recomendacoes[0] || null })),
    detalhes: Object.fromEntries(diags.map(x => [x.id, x])), coletivo: col, mercado: merc, auditoria: aud, supervisor: sup });
  cache = { t: agora, d };
  return d;
}

/* ---------- laboratório de recuperação (isolado: só backtest e acompanhamento em dados novos) ---------- */
const TIPOS_EXP = {
  custos: { nome: 'Cenários de custo', justificativa: 'Medir quanto do resultado depende do custo simulado (taxa + slippage). Não muda a regra: mostra se a perda vem do custo.' },
  alvo: { nome: 'Alvo maior', justificativa: 'Com custo de ida e volta fixo, alvo maior exige acerto menor para empatar. Testa alvo 1,5× mantendo o stop.' },
  seletivo: { nome: 'Menos operações (filtro mais exigente)', justificativa: 'Testa exigir mais confiança do cérebro antes de entrar, reduzindo operações fracas.' },
  'sem-sinal': { nome: 'Sem saída por sinal', justificativa: 'Hipótese H3: a saída pelo sinal da regra fecha posições cedo demais (79 operações, −US$ 87,69 em dez/2026). Testa deixar só alvo, stop e stop móvel fecharem a posição.' },
  tempo: { nome: 'Tempo gráfico maior (15 min e 1 h)', justificativa: 'Hipótese H2: em velas de 1 min o movimento típico é menor que o custo de ida e volta (~0,3%). Testa a mesma regra em velas de 15 min e de 1 h.' },
  anterior: { nome: 'Versão anterior', justificativa: 'Testa a regra da versão anterior no mesmo período, para saber se a última troca piorou o robô.' },
};
function indicadoresDe(m) { const v = S.velas[m] || []; return v.length >= CFG.minimoVelasEstudo ? new Indicadores(v.slice(-CFG.velasEstudo)) : null; }
function genomaAnterior(id) {
  const evs = eventosEntre({ de: 0, tipos: ['versao-estrategia'], robo: id }, 50);
  const e = evs.at(-1); return e?.dados?.antes?.genoma ? { genoma: e.dados.antes.genoma, versao: e.dados.versaoAntes } : null;
}
const resumoAv = a => ({ expFora: a.expFora, tf: a.tf, nota: a.nota, retTreino: a.retA, retForaB: a.retB, retForaC: a.retC, trades: a.trades, tradesFora: a.tradesFora, acerto: a.acerto, quedaMax: a.quedaMax, pfTreino: a.pfA, pfForaB: a.pfB, pfForaC: a.pfC, bhB: a.bhB, bhC: a.bhC });
export function rodarExperimento(id, tipo, ator) {
  const r = S.robos.find(x => x.id === id); if (!r) throw new Error('robô não encontrado');
  if (!TIPOS_EXP[tipo]) throw new Error('tipo de experimento inválido');
  const g0 = r.genoma, I = indicadoresDe(g0.moeda); if (!I) throw new Error(`velas insuficientes de ${g0.moeda} para backtest (mínimo ${CFG.minimoVelasEstudo})`);
  const txAtual = CFG.taxa + CFG.slippage;
  const S0 = (S.laboratorio ||= { seq: 0, experimentos: [] }); S0.seq++;
  const exp = { id: `EXP-${S0.seq}`, robo: id, roboNome: r.nome, tipo, nome: TIPOS_EXP[tipo].nome, justificativa: TIPOS_EXP[tipo].justificativa, criadoEm: Date.now(), por: ator,
    original: { versao: r.versao, regra: descreve(g0), genoma: g0 }, dados: { ativo: g0.moeda, velas: I.n, de: I.v[0].t, ate: I.v.at(-1).t, custoPorLado: txAtual, metodo: 'walk-forward: 50% treino, 25% + 25% fora da amostra' }, variantes: [] };
  const base = avaliar(g0, I, [], txAtual);
  exp.antes = resumoAv(base);
  const add = (versao, mudanca, g, tx = txAtual) => { const a = avaliar(g, I, [], tx); exp.variantes.push({ versao, mudanca, regra: descreve(g), genoma: g, custoPorLado: tx, depois: resumoAv(a) }); };
  if (tipo === 'custos') { add(`${id}-v${r.versao}-custo0`, 'só a taxa (slippage 0)', g0, CFG.taxa); add(`${id}-v${r.versao}-custo2`, 'taxa + slippage de 0,02%', g0, CFG.taxa + 0.0002); }
  else if (tipo === 'alvo') { add(`${id}-v${r.versao}.x${S0.seq}`, `alvo ${g0.alvo}% → ${r2(g0.alvo * 1.5)}%`, { ...g0, alvo: r2(g0.alvo * 1.5) }); add(`${id}-v${r.versao}.y${S0.seq}`, `alvo ${g0.alvo}% → ${r2(g0.alvo * 2)}%`, { ...g0, alvo: r2(g0.alvo * 2) }); }
  else if (tipo === 'seletivo') add(`${id}-v${r.versao}.x${S0.seq}`, `confiança mínima ${g0.confianca} → ${r2(Math.max(0.55, g0.confianca + 0.1))}`, { ...g0, confianca: r2(Math.max(0.55, g0.confianca + 0.1)) });
  else if (tipo === 'sem-sinal') add(`${id}-v${r.versao}.s${S0.seq}`, 'saída por sinal desligada (só alvo, stop e stop móvel)', { ...g0, saiSinal: 0 });
  else if (tipo === 'tempo') { for (const tf of [15, 60]) if ((g0.tf || 1) !== tf) add(`${id}-v${r.versao}.t${tf}.${S0.seq}`, `tempo gráfico ${g0.tf || 1} min → ${tf} min`, { ...g0, tf }); }
  else { const ant = genomaAnterior(id); if (!ant) throw new Error('não há versão anterior registrada para este robô'); add(`${id}-v${ant.versao}`, `regra da versão ${ant.versao}`, ant.genoma); }
  // conclusão: exige melhora nos dois trechos fora da amostra, número mínimo de operações e não piorar a queda máxima
  for (const v of exp.variantes) {
    const a = v.depois, b = exp.antes, motivos = [];
    if (a.tradesFora < 6) motivos.push(`só ${a.tradesFora} operações fora da amostra (mínimo 6)`);
    if (!(a.retForaB > b.retForaB && a.retForaC > b.retForaC)) motivos.push('não melhorou nos dois trechos fora da amostra');
    if (a.quedaMax > b.quedaMax * 1.25 + 0.002) motivos.push('queda máxima maior');
    if (a.retTreino > 0 && a.retForaB <= 0 && a.retForaC <= 0) motivos.push('ganha no treino e perde fora: sinal de sobreajuste');
    if (tipo === 'sem-sinal' || tipo === 'tempo') { const av = avaliar(v.genoma, I, [], v.custoPorLado); motivos.push(...reprovacoes(av).map(m => 'rigor: ' + m)); }
    v.aprovada = tipo !== 'custos' && !motivos.length;
    v.conclusao = tipo === 'custos' ? `Diagnóstico de custo: com ${(v.custoPorLado * 100).toFixed(2)}% por lado o retorno fora da amostra seria ${(a.retForaB * 100).toFixed(2)}% e ${(a.retForaC * 100).toFixed(2)}% (atual: ${(b.retForaB * 100).toFixed(2)}% e ${(b.retForaC * 100).toFixed(2)}%).`
      : v.aprovada ? 'Melhor que a original fora da amostra. Próximo passo: acompanhamento em dados novos (sombra) antes de qualquer promoção.' : 'Reprovada: ' + motivos.join('; ') + '.';
  }
  exp.cuidados = ['Backtest em poucos dias de dados (velas de 1 min guardadas): resultado pode não se repetir.', 'Mesmo período usado para escolher a variante: risco de sobreajuste; por isso a decisão exige os dois trechos fora da amostra.', 'Custos simulados; qualidade dos dados conforme a auditoria técnica.', `Estabilidade entre regimes: o período testado cobre ${Math.round(I.n / 60)} h de mercado.`];
  exp.sombra = exp.variantes.filter(v => v.aprovada).map(v => ({ versao: v.versao, desde: Date.now(), desdeT: I.v.at(-1).t }));
  S0.experimentos.unshift(exp); if (S0.experimentos.length > 100) S0.experimentos.length = 100;
  registrarEvento('experimento-lab', { ator, robo: id, resumo: `${exp.id} ${exp.nome} (${r.nome}): ${exp.variantes.map(v => v.versao + ' ' + (tipo === 'custos' ? 'medido' : v.aprovada ? 'aprovada' : 'reprovada')).join(', ')}`, dados: limpa(exp) });
  salvar();
  return limpa(exp);
}
// acompanhamento em dados novos: reproduz a regra experimental e a original só nas velas posteriores à criação do experimento
export function sombra(exp) {
  return (exp.sombra || []).map(s => {
    const v = exp.variantes.find(x => x.versao === s.versao), r = S.robos.find(x => x.id === exp.robo);
    const velas = S.velas[exp.original.genoma.moeda] || [], ini = velas.findIndex(x => x.t > s.desdeT);
    if (ini < 0 || velas.length - ini < 30) return { versao: s.versao, desde: s.desde, pronto: false, texto: 'Aguardando dados novos (30+ min de velas depois da criação).' };
    const lo = Math.max(0, ini - 300), I = new Indicadores(velas.slice(lo)), a = simular(v.genoma, I, ini - lo, I.n), b = simular(exp.original.genoma, I, ini - lo, I.n);
    return { versao: s.versao, desde: s.desde, pronto: true, minutos: velas.length - ini, experimental: { ret: a.ret, trades: a.trades, ganhos: a.ganhos, queda: a.queda }, original: { ret: b.ret, trades: b.trades, ganhos: b.ganhos, queda: b.queda }, regraAtualDoRobo: r?.versao };
  });
}
export const listaExperimentos = () => limpa((S.laboratorio?.experimentos || []).map(e => ({ ...e, acompanhamento: sombra(e) })));

/* ---------- comparador de versões e restauração (com autorização) ---------- */
export function versoes(id) {
  const r = S.robos.find(x => x.id === id); if (!r) return null;
  const ops = operacoesLeves({ robo: id }), evs = eventosEntre({ de: 0, tipos: ['versao-estrategia', 'versao-restaurada', 'versao-promovida'], robo: id }, 500);
  const g = grupos(ops, 'versao').sort((a, b) => a.chave - b.chave);
  const lista = g.map(x => {
    const l = ops.filter(o => o.versao === x.chave), m = resumir(l, CFG.inicial), ev = evs.find(e => e.dados?.versaoDepois === x.chave);
    const desc = l.length >= 2 ? (() => { const a = l.slice(0, l.length >> 1), b = l.slice(l.length >> 1); return { primeiraMetade: media(a.map(o => o.resultado)), segundaMetade: media(b.map(o => o.resultado)) }; })() : null;
    return { versao: x.chave, metricas: m, custos: m.taxas, estabilidade: desc, backtest: ev?.dados?.depois?.avaliacao || null, mudancas: ev?.dados?.mudancas || null, criadaEm: ev?.t || null, origem: ev?.dados?.origem || null, temGenoma: !!(ev?.dados?.depois?.genoma) || x.chave === r.versao };
  });
  if (!lista.some(v => v.versao === r.versao)) lista.push({ versao: r.versao, metricas: resumir([], CFG.inicial), atual: true, temGenoma: true, mudancas: null });
  for (const v of lista) v.atual = v.versao === r.versao;
  return limpa({ robo: id, nome: r.nome, atual: r.versao, regra: r.regras, versoes: lista, eventos: evs.slice(-20).reverse() });
}
function genomaDaVersao(id, versao) {
  const r = S.robos.find(x => x.id === id);
  if (versao === r.versao) return r.genoma;
  const evs = eventosEntre({ de: 0, tipos: ['versao-estrategia', 'versao-restaurada', 'versao-promovida'], robo: id }, 2000);
  for (const e of [...evs].reverse()) { if (e.dados?.versaoDepois === versao && e.dados?.depois?.genoma) return e.dados.depois.genoma; if (e.dados?.versaoAntes === versao && e.dados?.antes?.genoma) return e.dados.antes.genoma; }
  return null;
}
function trocarGenoma(r, g, tipo, ator, motivo, extra) {
  if (r.qtd>0 || S.treino?.[r.id]?.pos) throw Error('Posição aberta');
  r.versaoEm=Date.now();
  const antes = r.genoma, vAntes = r.versao;
  r.genomaAnterior = antes; r.genoma = { ...g, moeda: g.moeda || antes.moeda }; r.regras = descreve(r.genoma); r.versao++;
  registrarEvento(tipo, { ator, robo: r.id, resumo: `${r.nome}: versão ${vAntes} → ${r.versao} (${tipo === 'versao-restaurada' ? 'restaurada' : 'promovida do laboratório'}) — ${motivo}`, dados: { versaoAntes: vAntes, versaoDepois: r.versao, antes: { genoma: antes }, depois: { genoma: r.genoma }, mudancas: diferencas(antes, r.genoma), motivo, ...extra } });
  salvar(); limparCacheDiagnostico();
}
export function restaurarVersao(id, versao, motivo, ator) {
  const r = S.robos.find(x => x.id === id); if (!r) throw new Error('robô não encontrado');
  versao = +versao; if (!Number.isInteger(versao) || versao < 0) throw new Error('versão inválida');
  if (versao === r.versao) throw new Error('essa já é a versão atual');
  if (!motivo || String(motivo).trim().length < 5) throw new Error('informe o motivo (mínimo 5 caracteres)');
  const g = genomaDaVersao(id, versao); if (!g) throw new Error(`a regra da versão ${versao} não está registrada no livro`);
  trocarGenoma(r, g, 'versao-restaurada', ator, String(motivo).slice(0, 300), { restaurouVersao: versao });
  return { ok: true, versao: r.versao, regra: r.regras };
}
export function promoverExperimento(expId, versaoExp, motivo, ator) {
  const exp = (S.laboratorio?.experimentos || []).find(e => e.id === expId); if (!exp) throw new Error('experimento não encontrado');
  const v = exp.variantes.find(x => x.versao === versaoExp); if (!v) throw new Error('versão experimental não encontrada');
  if (!v.aprovada) throw new Error('só versões aprovadas no laboratório podem ser promovidas');
  if (!motivo || String(motivo).trim().length < 5) throw new Error('informe o motivo (mínimo 5 caracteres)');
  const r = S.robos.find(x => x.id === exp.robo);
  const ensaio=r.experimento;
  if(!ensaio || ensaio.status!=='medido' || ensaio.versao!==r.versao ||
      exp.original.versao!==r.versao || JSON.stringify(v.genoma)!==JSON.stringify(ensaio.candidata) ||
      !ensaio.janelas?.every(([base,c])=>c.trades>=12 && c.media>0 && c.ret>Math.max(0,base.ret) && c.queda<=base.queda)) {
    throw Error('Sem evidência prospectiva suficiente para esta versão.');
  }
  trocarGenoma(r, v.genoma, 'versao-promovida', ator, String(motivo).slice(0, 300), { experimento: exp.id, versaoExperimental: v.versao });
  return { ok: true, versao: r.versao, regra: r.regras };
}

/* ---------- relatório diário (Analista Executivo de Desempenho) ---------- */
// Só números do livro e conclusões dos módulos (com a classe de cada uma). Gerado uma vez por dia e guardado no livro (imutável).
export function relatorioDiario(dia = hojeBR(Date.now() - DIA)) {
  const ini = Date.parse(dia + 'T00:00:00-03:00'), fim = ini + DIA;
  const ops = operacoesLeves({ de: ini, ate: fim }), m = resumir(ops, CFG.inicial * S.robos.length);
  const porRobo = grupos(ops, 'robo').map(g => ({ ...g, nome: S.robos.find(r => r.id === g.chave)?.nome || g.chave })).sort((a, b) => b.liquido - a.liquido);
  const xs = ops.map(o => o.resultado_pct || 0), mu = media(xs), dp = Math.sqrt(media(xs.map(x => (x - mu) ** 2)));
  const atipicas = dp > 0 ? ops.filter(o => Math.abs((o.resultado_pct || 0) - mu) > 3 * dp).map(o => ({ id: o.id, robo: o.robo_nome, ativo: o.ativo, resultado: o.resultado, pct: o.resultado_pct })) : [];
  const evs = eventosEntre({ de: ini, ate: fim, tipos: ['versao-estrategia', 'experimento', 'experimento-lab', 'risco-pausa', 'emergencia-ativada', 'versao-restaurada', 'versao-promovida'] });
  const d = diagnosticoCompleto();
  return limpa({
    dia, geradoEm: Date.now(), fonte: 'livro de registros + módulos de diagnóstico', aviso: 'Somente dados verificáveis do livro. Hipóteses aparecem marcadas como hipótese.',
    situacao: { operacoes: m.n, liquido: m.liquido, acerto: m.acerto, custos: m.taxas, profitFactor: m.profitFactor, drawdown: m.ddMax },
    melhores: porRobo.slice(0, 3), piores: porRobo.slice(-3).reverse(),
    degradando: d.robos.filter(r => r.situacao === 'degradando').map(r => ({ id: r.id, nome: r.nome, desde: r.inicioPiora })),
    estrategiasDegradando: d.visao.estrategiasDegradando,
    problemasTecnicos: d.auditoria.achados.filter(a => a.nivel >= 2).slice(0, 10),
    mercado: d.mercado.mudancas,
    atipicas: atipicas.slice(0, 10),
    riscos: evs.filter(e => e.tipo === 'risco-pausa' || e.tipo === 'emergencia-ativada').map(e => ({ t: e.t, resumo: e.resumo })),
    experimentos: evs.filter(e => e.tipo === 'experimento' || e.tipo === 'experimento-lab').map(e => ({ t: e.t, resumo: e.resumo })),
    aprovadas: evs.filter(e => ['versao-estrategia', 'versao-promovida', 'versao-restaurada'].includes(e.tipo) || (e.tipo === 'experimento' && e.dados?.aprovada)).map(e => ({ t: e.t, resumo: e.resumo })),
    reprovadas: evs.filter(e => e.tipo === 'experimento' && e.dados && !e.dados.aprovada).map(e => ({ t: e.t, resumo: e.resumo })),
    recomendacoes: d.robos.filter(r => r.recomendacao && r.recomendacao.opcao !== 'manter').map(r => ({ robo: r.nome, ...r.recomendacao })),
    supervisor: d.supervisor,
  });
}
export function garantirRelatorio(agora = Date.now()) {
  const dia = hojeBR(agora - DIA);
  const ja = consultarEventos({ tipo: 'relatorio-diario', por: 5 }).itens.some(e => e.dados?.dia === dia);
  if (ja) return false;
  const rel = relatorioDiario(dia);
  registrarEvento('relatorio-diario', { ator: 'analista executivo', resumo: `Relatório de ${dia}: ${rel.situacao.operacoes} operações, resultado ${rel.situacao.liquido.toFixed(2)}`, dados: rel });
  return true;
}

/* ---------- linha do tempo: reconstrução do escritório num instante ---------- */
export function linhaDoTempo(t) {
  t = +t; if (!Number.isFinite(t) || t <= 0) throw new Error('data inválida');
  const ops = operacoesLeves({ ate: t + 30 * DIA }).filter(o => (o.entrada_t || o.saida_t) <= t + 2 * H);
  const fechadas = ops.filter(o => o.saida_t <= t), abertas = ops.filter(o => o.entrada_t <= t && o.saida_t > t);
  const evs = eventosEntre({ de: 0, ate: t + 1 }, 50000);
  const ctl = {}; let emerg = { ativa: false };
  for (const e of evs) {
    if (e.tipo === 'controle' && e.robo && e.dados?.depois) ctl[e.robo] = { estado: e.dados.depois.estado, motivo: e.dados.depois.motivoPausa, t: e.t };
    if (e.tipo === 'risco-pausa' && e.robo) ctl[e.robo] = { estado: 'pausado', motivo: e.resumo, t: e.t };
    if (e.tipo === 'emergencia-ativada') emerg = { ativa: true, t: e.t, resumo: e.resumo }; if (e.tipo === 'emergencia-desativada') emerg = { ativa: false, t: e.t };
  }
  const versoesEm = {}; for (const e of evs) if (['versao-estrategia', 'versao-restaurada', 'versao-promovida'].includes(e.tipo) && e.robo) versoesEm[e.robo] = e.dados?.versaoDepois;
  const robos = S.robos.map(r => {
    const f = fechadas.filter(o => o.robo === r.id), a = abertas.find(o => o.robo === r.id), m = resumir(f, CFG.inicial);
    return { id: r.id, nome: r.nome, cor: r.cor, acumulado: m.liquido, operacoes: m.n, acerto: m.acerto, estado: ctl[r.id]?.estado || 'ativo (sem registro de mudança)', motivo: ctl[r.id]?.motivo || '', versao: versoesEm[r.id] ?? null,
      posicao: a ? { op: a.id, ativo: a.ativo, desde: a.entrada_t, capital: a.capital, resultadoFinal: a.resultado } : null };
  });
  return limpa({ t, robos, emergencia: emerg, total: resumir(fechadas, CFG.inicial * S.robos.length), eventos: evs.filter(e => e.t >= t - 6 * H).slice(-60).reverse(),
    operacoesPerto: ops.filter(o => Math.abs(o.saida_t - t) <= 2 * H).slice(-40), limites: 'Reconstrução a partir do livro: operações fechadas, eventos de controle, risco, emergência e versões. Posições que ainda estavam abertas no momento aparecem com o resultado final que tiveram; o preço exato de mercado naquele segundo não é guardado.' });
}

/* ---------- diagnóstico em texto (para copiar e colar numa conversa) ---------- */
export function diagnosticoTexto() {
  const d = diagnosticoCompleto(), v = d.visao, P = x => x == null ? '—' : (x * 100).toFixed(1) + '%', U = x => x == null ? '—' : (x < 0 ? '-' : '') + 'US$ ' + Math.abs(x).toFixed(2);
  const L = [`DIAGNÓSTICO ${new Date(d.geradoEm).toISOString()} · modo ${d.modo} · fonte ${d.fonte}`, `custo atual: taxa ${v.custoAtual.taxaPct}% + slippage ${v.custoAtual.slippagePct}% por lado (ida e volta ${v.custoAtual.idaEVoltaPct.toFixed(2)}%)`,
    `VISÃO: robôs ${v.monitorados} | lucrativos ${v.lucrativos} | prejuízo ${v.prejuizo} | pausados ${v.suspensos} | degradando ${v.degradando} | operações ${v.operacoes} (24h ${v.operacoes24h}) | acerto ${P(v.acerto)} (24h ${P(v.acerto24h)}) | líquido ${U(v.liquido)} (24h ${U(v.liquido24h)}) | custos ${U(v.custos)} (24h ${U(v.custos24h)}) | maior sequência de perdas ${v.maiorSequencia}`,
    'POR DIA: ' + v.porDia.map(x => `${x.dia} ${x.n}op ${U(x.resultado)} custos ${U(x.custos)}`).join(' | '), '', 'SUPERVISOR:', ...d.supervisor.map(n => `- [${n.classe}] ${n.texto}`), '', 'COLETIVO:', ...d.coletivo.conclusoes.map(n => `- [${n.classe}] ${n.texto}`),
    '', 'MERCADO:', ...d.mercado.mudancas.map(n => `- ${n.texto}`), '', 'AUDITORIA TÉCNICA:', ...(d.auditoria.achados.length ? d.auditoria.achados.slice(0, 15).map(a => `- ${a.severidade}: ${a.descricao} — ${a.evidencia}`) : ['- nenhum achado']), '', 'ROBÔS (alvo/stop, acerto p/ empatar, situação, totais):'];
  const eq = Object.fromEntries(d.equilibrio.map(e => [e.id, e]));
  for (const r of [...d.robos].sort((a, b) => a.total.liquido - b.total.liquido)) {
    const e = eq[r.id], x = d.detalhes[r.id], t = r.total;
    L.push(`* ${r.nome} (${r.estrategia}) alvo ${e?.alvo}% stop ${e?.stop}% | empata com ${e?.atual == null ? 'impossível' : P(e.atual)} (sem slippage ${e?.semSlippage == null ? 'impossível' : P(e.semSlippage)}) | ${r.situacao} | ${t.n}op acerto ${P(t.acerto)} líquido ${U(t.liquido)} PF ${t.profitFactor === 'inf' ? '∞' : t.profitFactor?.toFixed?.(2) ?? '—'} custos ${U(t.taxas)} | motivos: ${x.porMotivo.map(g => `${g.chave} ${g.n}/${U(g.liquido)}`).join(', ')}`);
    if (t.n >= 5) for (const q of x.perguntas.filter(q => ['execucao', 'excesso', 'timing', 'significancia', 'mercado'].includes(q.id))) L.push(`    ${q.id} [${q.classe}]: ${q.texto}`);
  }
  const esc = resumoEscalacao(), ap = auditoriaAprovacoes(), P0 = x => x == null ? '—' : Math.round(x * 100) + '%';
  L.push('', `ESCALAÇÃO (${esc.titulares.length}/${esc.vagas} titulares operam com dinheiro simulado; o resto treina sem dinheiro):`);
  for (const a of [...esc.robos].sort((x, y) => (y.titular - x.titular) || (y.vivo.t - x.vivo.t))) L.push(`${a.titular ? '★' : '-'} ${a.nome} v${a.versao}: ao vivo ${a.vivo.n}op (${a.vivo.reais} reais, ${a.vivo.virtuais} treino) acerto ${P0(a.vivo.acerto)} média ${(a.vivo.media * 100).toFixed(3)}% t=${a.vivo.t.toFixed(2)}${a.motivos.length ? ' | falta: ' + a.motivos.join('; ') : ''}`);
  L.push('', `APROVAÇÕES (${ap.dias} dias) — critério atual: ${ap.criterioAtual}`,
    `ideias: ${ap.ideias.testadas} testadas, ${ap.ideias.aprovadas} aprovadas; mediana de ${ap.ideias.aprovadasResumo.medianaOps} operações (${ap.ideias.aprovadasResumo.medianaFora} fora da amostra) por ideia aprovada; ${ap.ideias.aprovadasResumo.passariamNoRigor} passariam no critério atual`,
    `versões: ${ap.versoes.trocas} trocas; mediana de ${ap.versoes.resumo.medianaOps} operações (${ap.versoes.resumo.medianaFora} fora da amostra); acerto backtest médio ${P0(ap.versoes.resumo.acertoBacktestMedio)}; ${ap.versoes.resumo.passariamNoRigor} passariam no critério atual`);
  const ee = experimentosEstrutura(), P1 = x => x == null ? '—' : (x * 100).toFixed(0) + '%';
  L.push('', `COMPARATIVO DE ESTRUTURA (backtest fora da amostra, regra atual de cada robô; objetivo ativo: ${CFG.objetivo}):`);
  if (ee.calculando) L.push('- ' + ee.texto);
  else for (const c of ee.resumo) L.push(`- [${c.classe}] ${c.combo}: ${c.operacoesFora} op. fora (média ${c.mediaOperacoesFora}/robô) | acerto fora ${P1(c.acertoFora)} | expectativa ${c.expForaPct == null ? '—' : c.expForaPct.toFixed(3) + '%'}/op | lucro nos 2 trechos: ${c.robosLucroNosDoisTrechos}/${c.robos} | passam rigor acerto ${c.passamRigorAcerto}, lucro ${c.passamRigorLucro}${c.melhorQueAtualEm ? ' | melhor que o atual em ' + c.melhorQueAtualEm : ''} — ${c.leitura}`);
  const cc = candidatasCorte();
  L.push('', 'CANDIDATAS A CORTE (robô × ativo × família, 30 dias; corte = 20+ op e t < −2; decisão do administrador):', ...(cc.filter(x => x.n >= 10).slice(0, 12).map(x => `- ${x.corte ? 'CORTE? ' : ''}[${x.classe}] ${x.nome} ${x.ativo} ${x.familia}: ${x.n} op, US$ ${x.liquido}, média ${(x.mediaPct * 100).toFixed(3)}%, t=${x.t}`)), ...(cc.some(x => x.n >= 10) ? [] : ['- nenhuma combinação com 10+ operações']));
  return L.join('\n');
}

/* ---------- candidatas a corte: combinações robô × ativo × família que perdem de forma consistente (só sugestão) ---------- */
export function candidatasCorte(dias = 30) {
  const g = {};
  for (const o of operacoesLeves({ de: Date.now() - dias * 864e5 })) { if (o.importada || o.resultado_pct == null) continue; (g[`${o.robo}|${o.ativo}|${o.estrategia}`] ||= []).push(o); }
  const nomeR = id => S.robos.find(r => r.id === id)?.nome || id;
  return Object.entries(g).map(([k, l]) => {
    const [robo, ativo, familia] = k.split('|'), xs = l.map(o => o.resultado_pct), n = xs.length, m = media(xs);
    const dp = n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) : 0, t = dp > 0 ? m / (dp / Math.sqrt(n)) : 0;
    return { robo, nome: nomeR(robo), ativo, familia: FAMILIAS[familia]?.nome.split(' (')[0] || familia, n, liquido: r2(l.reduce((s, o) => s + o.resultado, 0)), mediaPct: m, t: Math.round(t * 100) / 100,
      corte: n >= 20 && t < -2, classe: n < 20 ? 'insuficiente' : t < -2 ? 'evidencia' : 'hipotese' };
  }).sort((a, b) => a.t - b.t);
}

/* ---------- comparativo de estrutura: objetivo × tempo gráfico × saída por sinal (backtest walk-forward, dados reais) ---------- */
const COMBOS = [1, 15, 60].flatMap(tf => [1, 0].map(saiSinal => ({ tf, saiSinal, chave: `tf${tf}-${saiSinal ? 'com' : 'sem'}Sinal` })));
let estrut = { t: 0, rodando: false, v: null, erro: null };
async function calcularEstrutura() {
  const t0 = Date.now(), tx = CFG.taxa + CFG.slippage, Is = {}, linhas = [];
  for (const m of MOEDAS) Is[m] = indicadoresDe(m);
  for (const r of S.robos) {
    const I = Is[r.genoma.moeda]; if (!I) continue;
    for (const c of COMBOS) {
      const g = { ...r.genoma, p: { ...r.genoma.p }, tf: c.tf, saiSinal: c.saiSinal }, a = avaliar(g, I, [], tx, 'lucro');
      linhas.push({ robo: r.id, nome: r.nome, combo: c.chave, tf: c.tf, saiSinal: c.saiSinal, trades: a.trades, tradesFora: a.tradesFora, ganhosFora: a.ganhosFora, acertoFora: acertoFora(a), expFora: a.expFora,
        pfFora: pfFora(a), retB: a.retB, retC: a.retC, quedaMax: a.quedaMax, passaAcerto: aprovada(a, 'acerto'), passaLucro: aprovada(a, 'lucro') });
    }
    await new Promise(res => setImmediate(res)); // não trava as decisões ao vivo
  }
  const base = Object.fromEntries(linhas.filter(l => l.combo === 'tf1-comSinal').map(l => [l.robo, l]));
  const resumo = COMBOS.map(c => {
    const l = linhas.filter(x => x.combo === c.chave), tf = l.reduce((s, x) => s + x.tradesFora, 0);
    const exp = tf ? l.reduce((s, x) => s + x.expFora * x.tradesFora, 0) / tf : null, ac = tf ? l.reduce((s, x) => s + x.ganhosFora, 0) / tf : null;
    // teste do sinal pareado: entre os robôs que operaram nas duas, em quantos esta combinação teve expectativa fora da amostra maior que a atual (1 min, com sinal)
    const pares = l.filter(x => base[x.robo] && x.tradesFora > 0 && base[x.robo].tradesFora > 0 && x.expFora !== base[x.robo].expFora), melhores = pares.filter(x => x.expFora > base[x.robo].expFora).length;
    const p = pares.length ? pBinomial(melhores, pares.length) : 1, atual = c.chave === 'tf1-comSinal';
    const classe = atual ? 'fato' : tf < 30 ? 'insuficiente' : p < 0.05 && tf >= 100 ? 'evidencia' : 'hipotese';
    return { combo: c.chave, tf: c.tf, saiSinal: c.saiSinal, robos: l.length, operacoesFora: tf, mediaOperacoesFora: l.length ? r2(tf / l.length) : 0, acertoFora: ac, expForaPct: exp == null ? null : exp * 100,
      robosLucroNosDoisTrechos: l.filter(x => x.retB > 0 && x.retC > 0).length, passamRigorAcerto: l.filter(x => x.passaAcerto).length, passamRigorLucro: l.filter(x => x.passaLucro).length,
      melhorQueAtualEm: atual ? null : `${melhores} de ${pares.length} robôs (p = ${p.toFixed(3)})`, classe,
      leitura: atual ? 'Configuração atual (medida).' : classe === 'insuficiente' ? 'Operações fora da amostra insuficientes para concluir.' : classe === 'evidencia' ? 'Diferença consistente entre os robôs no backtest fora da amostra (evidência, não prova: precisa confirmar ao vivo).' : 'Diferença não é consistente entre os robôs: hipótese em aberto.' };
  });
  return { geradoEm: Date.now(), segundos: Math.round((Date.now() - t0) / 100) / 10, custoPorLado: tx, velas: Object.fromEntries(MOEDAS.map(m => [m, Is[m]?.n || 0])),
    metodo: 'Regra atual de cada robô, mudando só o tempo gráfico e a saída por sinal; walk-forward (50% treino, 25% + 25% fora da amostra) nas velas reais guardadas. O objetivo (acerto × lucro) não muda a simulação da regra atual: muda o que o rigor aprova (colunas passamRigorAcerto × passamRigorLucro).',
    criterios: { acerto: descricaoRigor('acerto'), lucro: descricaoRigor('lucro') }, resumo, linhas };
}
export function experimentosEstrutura(forcar = false) {
  if (!estrut.rodando && (forcar || !estrut.v || Date.now() - estrut.t > 30 * 60000)) {
    estrut.rodando = true; estrut.erro = null;
    calcularEstrutura().then(v => { estrut = { t: Date.now(), rodando: false, v, erro: null }; }).catch(e => { estrut.rodando = false; estrut.erro = e.message; });
  }
  return estrut.v ? { ...estrut.v, recalculando: estrut.rodando } : { calculando: true, erro: estrut.erro, texto: 'Calculando o comparativo em segundo plano (alguns segundos). Recarregue em instantes.' };
}

/* ---------- rotas ---------- */
export function rotasDiagnostico(p, q) {
  let m;
  if (p === '/api/central/diagnostico') { const d = diagnosticoCompleto(); return { ...d, detalhes: undefined }; }
  if ((m = p.match(/^\/api\/central\/diagnostico\/robo\/([\w-]+)$/))) { const d = diagnosticoCompleto().detalhes[m[1]]; return d || { erro: 'robô não encontrado', status: 404 }; }
  if (p === '/api/central/diagnostico/laboratorio') return { experimentos: listaExperimentos(), tipos: TIPOS_EXP };
  if ((m = p.match(/^\/api\/central\/diagnostico\/versoes\/([\w-]+)$/))) return versoes(m[1]) || { erro: 'robô não encontrado', status: 404 };
  if (p === '/api/central/diagnostico/relatorio') return q.dia ? relatorioDiario(q.dia) : relatorioDiario(hojeBR());
  if (p === '/api/central/diagnostico/relatorios') return consultarEventos({ tipo: 'relatorio-diario', por: 30 });
  if (p === '/api/central/diagnostico/linha-do-tempo') return linhaDoTempo(q.t || Date.now());
  if (p === '/api/central/diagnostico/escalacao') return resumoEscalacao();
  if (p === '/api/central/diagnostico/experimentos-estrutura') return experimentosEstrutura(q.forcar === '1');
  if (p === '/api/central/diagnostico/candidatas-corte') return { dias: +q.dias || 30, criterio: '20+ operações e estatística t < −2 (perde de forma consistente). Só sugestão: cortar é decisão do administrador nos limites autorizados.', itens: candidatasCorte(+q.dias || 30) };
  if (p === '/api/central/diagnostico/aprovacoes') return auditoriaAprovacoes(+q.dias || 7);
  if (p === '/api/central/diagnostico/alertas') return { alertas: [...(S.alertas || [])].reverse() };
  return null;
}
export function acoesDiagnostico(p, b, ator) {
  if (p === '/api/admin/diagnostico/experimento') { limparCacheDiagnostico(); return rodarExperimento(String(b.robo || ''), String(b.tipo || ''), ator); }
  if (p === '/api/admin/diagnostico/restaurar') { if (b.confirmar !== 'RESTAURAR') throw new Error('confirmação ausente: envie confirmar = "RESTAURAR"'); return restaurarVersao(String(b.robo || ''), b.versao, b.motivo, ator); }
  if (p === '/api/admin/diagnostico/promover') { if (b.confirmar !== 'PROMOVER') throw new Error('confirmação ausente: envie confirmar = "PROMOVER"'); return promoverExperimento(String(b.experimento || ''), String(b.versao || ''), b.motivo, ator); }
  if (p === '/api/admin/diagnostico/alertas-lidos') { for (const a of S.alertas || []) a.lido = true; return { ok: true }; }
  return null;
}
void MOEDAS;
