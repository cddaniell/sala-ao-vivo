// Motor central de risco: independente dos robôs e com autoridade para BLOQUEAR ou REDUZIR qualquer ordem.
// Os robôs não conseguem mudar estes limites (só a administração, pela API com token, e tudo vai para a auditoria).
// Também guarda os controles de cada robô (ativo, pausado, observação, ativos e estratégias autorizados...).
import { CFG, MOEDAS, ROBOS, ESTILOS, QUAL, QUALIDADE_PADRAO, LIMITES_QUALIDADE, aplicarQualidade } from './config.mjs';
import { S } from './estado.mjs';
import { P } from './mercado.mjs';
import { registrarEvento } from './livro.mjs';
import { hojeBR, r2 } from './util.mjs';
import { chavePeriodo } from './metricas.mjs';

// Limites globais (padrão). Em % do capital de referência.
export const RISCO_PADRAO = {
  perdaPorOpPct: 1.5,        // perda máxima no stop, em % do patrimônio do robô (reduz o tamanho da ordem)
  perdaDiariaRoboPct: 3,     // robô para de abrir posição no dia ao perder 3% do capital inicial
  perdaSemanalRoboPct: 6,    // idem na semana
  drawdownRoboPct: 15,       // queda do pico do robô que o coloca em pausa por risco
  perdaDiariaTotalPct: 2,    // a sala inteira para de abrir posição no dia ao perder 2% do capital total
  perdaSemanalTotalPct: 5,
  exposicaoAtivoPct: 35,     // valor em aberto num mesmo ativo, em % do patrimônio total
  exposicaoTotalPct: 60,     // valor em aberto somado, em % do patrimônio total
  posicoesMax: 20,           // posições abertas ao mesmo tempo na plataforma
  stopMaxPct: 8,             // nenhuma ordem sem stop, e nenhum stop maior que isso
  alvoMinPct: 0.1,           // take profit mínimo configurado
  bloquearAnormal: true,     // não abre posição em condições anormais de mercado
  bloquearLiquidezBaixa: true,
  perdasSeguidasMax: 8,      // perdas seguidas que pausam o robô (só volta com autorização da administração)
  perdasSeguidasDia: 3,      // perdas seguidas NO MESMO DIA que param o robô até o dia seguinte (volta sozinho)
  perdaMensalRoboPct: 6,     // regra dos 6% de Alexander Elder: perdas do mês + risco da nova ordem até 6% do capital
};
const LIMITES_CAMPO = { perdaPorOpPct: [0.1, 10], perdaDiariaRoboPct: [0.5, 50], perdaSemanalRoboPct: [0.5, 80], drawdownRoboPct: [1, 90], perdaDiariaTotalPct: [0.2, 50], perdaSemanalTotalPct: [0.5, 80], exposicaoAtivoPct: [1, 100], exposicaoTotalPct: [1, 100], posicoesMax: [1, 100], stopMaxPct: [0.1, 20], alvoMinPct: [0.01, 5], perdasSeguidasMax: [2, 100], perdasSeguidasDia: [1, 50], perdaMensalRoboPct: [0.5, 80] };

export const ESTADOS = ['ativo', 'pausado', 'desativado', 'observacao'];
export const controlePadrao = () => ({ estado: 'ativo', pausaAte: 0, moedas: null, familias: null, capitalMax: null, maxOpsDia: null, intervaloSeg: null, perdaDiariaMax: null, metaLucroDia: null, motivoPausa: '' });

export function prepararRisco() {
  S.risco = { ...RISCO_PADRAO, ...(S.risco || {}) };
  S.controle ||= {};
  for (const b of ROBOS) S.controle[b.id] = { ...controlePadrao(), ...(S.controle[b.id] || {}) };
  S.contas ||= {};
  for (const r of S.robos) S.contas[r.id] ||= { pico: Math.max(r.caixa + (r.qtd || 0) * (r.custo || 0), 1) }; // começa no patrimônio atual: não pausa ninguém por perdas antigas
  S.emergencia ||= { ativa: false, desde: 0, por: '', motivo: '' };
  S.recentes ||= {}; // proteção contra ordem duplicada
}

/* ---------- contas de cada robô (perda do dia, da semana, pico) ---------- */
export function contaDe(id) {
  const c = S.contas[id] ||= { pico: CFG.inicial }, d = hojeBR(), sem = chavePeriodo(Date.now(), 'semana'), mes = d.slice(0, 7);
  if (c.dia !== d) { c.dia = d; c.plDia = 0; c.opsDia = 0; c.seqDia = 0; c.fechadasDia = 0; c.acertosDia = 0; }
  if (c.semana !== sem) { c.semana = sem; c.plSemana = 0; }
  if (c.mes !== mes) { c.mes = mes; c.plMes = 0; }
  return c;
}
export function registrarFechamento(r, resultado) {
  const c = contaDe(r.id); c.plDia = r2(c.plDia + resultado); c.plSemana = r2(c.plSemana + resultado); c.plMes = r2((c.plMes || 0) + resultado);
  c.seqPerdas = resultado < 0 ? (c.seqPerdas || 0) + 1 : 0;
  c.seqDia = resultado < 0 ? (c.seqDia || 0) + 1 : 0;
  c.fechadasDia = (c.fechadasDia || 0) + 1; if (resultado > 0) c.acertosDia = (c.acertosDia || 0) + 1;
  const ctl = S.controle[r.id], lim = S.risco.perdasSeguidasMax, limDia = S.risco.perdasSeguidasDia;
  // freio do dia: N perdas seguidas hoje → para até a meia-noite (horário de Brasília) e volta sozinho
  if (limDia && c.seqDia >= limDia && ctl?.estado === 'ativo' && !(lim && c.seqPerdas >= lim)) {
    ctl.estado = 'pausado'; ctl.pausaAte = proximaMeiaNoiteBR(); ctl.motivoPausa = `${c.seqDia} perdas seguidas hoje (limite ${limDia}); volta sozinho amanhã`;
    registrarEvento('risco-pausa', { ator: 'motor de risco', robo: r.id, resumo: `${r.nome} parou até amanhã: ${ctl.motivoPausa}`, dados: { perdasSeguidasDia: c.seqDia, limite: limDia, ate: ctl.pausaAte } });
    alertar('info', `${r.nome} parou até amanhã depois de ${c.seqDia} perdas seguidas no dia. Posições abertas seguem geridas pelas regras.`, r.id);
  }
  if (lim && c.seqPerdas >= lim && ctl?.estado === 'ativo') {
    ctl.estado = 'pausado'; ctl.pausaAte = 0; ctl.motivoPausa = `${c.seqPerdas} perdas seguidas (limite ${lim}); volta só com autorização`;
    registrarEvento('risco-pausa', { ator: 'motor de risco', robo: r.id, resumo: `${r.nome} pausado: ${ctl.motivoPausa}`, dados: { perdasSeguidas: c.seqPerdas, limite: lim } });
    alertar('importante', `${r.nome} pausado: ${ctl.motivoPausa}. Novas entradas bloqueadas; posições abertas seguem geridas pelas regras.`, r.id);
  }
  const g = S.totais ||= {}, d = hojeBR(), sem = chavePeriodo(Date.now(), 'semana');
  if (g.dia !== d) { g.dia = d; g.plDia = 0; } if (g.semana !== sem) { g.semana = sem; g.plSemana = 0; }
  g.plDia = r2(g.plDia + resultado); g.plSemana = r2(g.plSemana + resultado);
}
export function registrarAbertura(r) { contaDe(r.id).opsDia++; }

// meia-noite do próximo dia no horário de Brasília (UTC−3, sem horário de verão)
export function proximaMeiaNoiteBR(agora = Date.now()) {
  const br = new Date(agora - 3 * 3600e3); br.setUTCHours(24, 0, 0, 0); return br.getTime() + 3 * 3600e3;
}
const patrimonio = r => r.caixa + (r.qtd > 0 && P[r.moedaPos] ? r.qtd * P[r.moedaPos] : 0);
// Robô que perde de forma consistente (estatística t da expectativa bem negativa) vai para OBSERVAÇÃO sozinho:
// continua lendo o mercado e estudando, mas sem operar. Volta quando o estudo achar uma regra que ganha fora da amostra.
export function vigiarDesempenho(r) {
  if (!QUAL.autoObservacao) return;
  const ctl = S.controle[r.id]; if (!ctl || ctl.estado !== 'ativo') return;
  const ops = (r.historico || []).filter(o => (o.fechou || 0) > (ctl.liberadoEm || 0)).slice(-40);
  if (ops.length < QUAL.autoObsMinOps) return;
  const x = ops.map(o => o.pct || 0), n = x.length, med = x.reduce((a, b) => a + b, 0) / n;
  const dp = Math.sqrt(x.reduce((a, b) => a + (b - med) ** 2, 0) / Math.max(1, n - 1)), t = dp > 0 ? med / (dp / Math.sqrt(n)) : 0;
  if (t > QUAL.autoObsT) return;
  const ac = x.filter(v => v > 0).length / n;
  ctl.estado = 'observacao'; ctl.auto = true; ctl.motivoPausa = `perde de forma consistente: ${n} operações, acerto ${Math.round(ac * 100)}%, média ${(med * 100).toFixed(2)}% por operação (t = ${t.toFixed(2)}). Fica observando até o estudo achar uma regra que ganhe fora da amostra`;
  registrarEvento('risco-pausa', { ator: 'motor de risco', robo: r.id, resumo: `${r.nome} foi para observação automática: ${ctl.motivoPausa}`, dados: { n, acerto: ac, media: med, t } });
  alertar('importante', `${r.nome} parou de operar e ficou só observando: ${ctl.motivoPausa}.`, r.id);
}
export function atualizarPicos() {
  for (const r of S.robos) {
    vigiarDesempenho(r);
    const c = contaDe(r.id), pat = patrimonio(r);
    if (pat > c.pico) c.pico = pat;
    const dd = c.pico > 0 ? 1 - pat / c.pico : 0, ctl = S.controle[r.id];
    if (dd * 100 >= S.risco.drawdownRoboPct && ctl.estado === 'ativo') {
      ctl.estado = 'pausado'; ctl.pausaAte = 0; ctl.motivoPausa = `drawdown de ${(dd * 100).toFixed(1)}% (limite ${S.risco.drawdownRoboPct}%)`;
      registrarEvento('risco-pausa', { ator: 'motor de risco', robo: r.id, resumo: `${r.nome} pausado: ${ctl.motivoPausa}`, dados: { dd, pico: c.pico, patrimonio: pat } });
      alertar('importante', `${r.nome} pausado por drawdown: ${ctl.motivoPausa}. Volta só com autorização.`, r.id);
    }
  }
}

/* ---------- estado operacional do robô ---------- */
// 'ativo' | 'pausado' | 'desativado' | 'observacao'. Pausa temporária expira sozinha.
export function estadoDe(id) {
  const c = S.controle[id]; if (!c) return 'ativo';
  if (c.estado === 'pausado' && c.pausaAte && Date.now() > c.pausaAte) { c.estado = 'ativo'; c.pausaAte = 0; c.motivoPausa = ''; registrarEvento('controle', { ator: 'sistema', robo: id, resumo: 'Pausa temporária terminou: robô ativo de novo' }); }
  return c.estado;
}
// Limites que o estudo e a pesquisa respeitam ao criar regras para este robô (ativos e estratégias autorizados).
export function limitesAutorizados(id, lim) {
  const c = S.controle?.[id]; if (!c) return lim;
  const moedas = c.moedas?.length ? lim.moedas.filter(m => c.moedas.includes(m)) : lim.moedas;
  const familias = c.familias?.length ? lim.familias.filter(f => c.familias.includes(f)) : lim.familias;
  return { ...lim, moedas: moedas.length ? moedas : lim.moedas, familias: familias.length ? familias : lim.familias };
}
export const intervaloDe = id => Math.max(CFG.esperaEntreOps, S.controle?.[id]?.intervaloSeg || 0);

/* ---------- autorização de ordem de compra ---------- */
// ordem: { robo, moeda, valor, preco, stopPct, alvoPct, familia, regime, chave }
// Retorna { ok, valor (talvez reduzido), motivos[], ajustes[] }. Ordens de SAÍDA nunca são bloqueadas.
export function autorizar(r, ordem) {
  const L = S.risco, c = S.controle[r.id], conta = contaDe(r.id), motivos = [], ajustes = [];
  let valor = ordem.valor;
  const bloq = m => motivos.push(m);
  if (S.emergencia.ativa) bloq('botão de emergência ativo: novas ordens suspensas');
  const est = estadoDe(r.id);
  if (est !== 'ativo') bloq(`robô ${est === 'observacao' ? 'em modo de observação' : est}${c.motivoPausa ? ' (' + c.motivoPausa + ')' : ''}`);
  if (c.moedas?.length && !c.moedas.includes(ordem.moeda)) bloq(`ativo ${ordem.moeda} não autorizado para este robô`);
  if (c.familias?.length && !c.familias.includes(ordem.familia)) bloq(`estratégia ${ordem.familia} não autorizada para este robô`);
  if (!(ordem.stopPct > 0)) bloq('ordem sem stop loss');
  else if (ordem.stopPct > L.stopMaxPct) bloq(`stop de ${ordem.stopPct}% acima do máximo de ${L.stopMaxPct}%`);
  if (!(ordem.alvoPct >= L.alvoMinPct)) bloq(`take profit abaixo do mínimo de ${L.alvoMinPct}%`);
  if (c.maxOpsDia && conta.opsDia >= c.maxOpsDia) bloq(`limite de ${c.maxOpsDia} operações no dia atingido`);
  else if (QUAL.maxOpsDiaRobo && conta.opsDia >= QUAL.maxOpsDiaRobo) bloq(`já fez ${conta.opsDia} operações hoje (limite geral ${QUAL.maxOpsDiaRobo}): operar demais só paga taxa`);
  const ini = CFG.inicial;
  if (-conta.plDia >= ini * L.perdaDiariaRoboPct / 100) bloq(`perda do dia do robô (${r2(-conta.plDia)}) no limite de ${L.perdaDiariaRoboPct}%`);
  if (c.perdaDiariaMax && -conta.plDia >= c.perdaDiariaMax) bloq(`perda do dia (${r2(-conta.plDia)}) no limite configurado de US$ ${c.perdaDiariaMax}`);
  if (-conta.plSemana >= ini * L.perdaSemanalRoboPct / 100) bloq(`perda da semana do robô no limite de ${L.perdaSemanalRoboPct}%`);
  const folgaMes = L.perdaMensalRoboPct ? ini * L.perdaMensalRoboPct / 100 + Math.min(0, conta.plMes || 0) : Infinity;
  if (folgaMes <= 0) bloq(`regra dos ${L.perdaMensalRoboPct}% do mês: o robô já perdeu ${r2(-conta.plMes)} neste mês e só volta no mês que vem`);
  if (c.metaLucroDia && conta.plDia >= c.metaLucroDia) bloq(`meta de lucro do dia (US$ ${c.metaLucroDia}) já alcançada`);
  const capTotal = ini * S.robos.length, g = S.totais || {};
  if (g.dia === hojeBR() && -g.plDia >= capTotal * L.perdaDiariaTotalPct / 100) bloq(`perda do dia da plataforma no limite de ${L.perdaDiariaTotalPct}%`);
  if (g.semana === chavePeriodo(Date.now(), 'semana') && -g.plSemana >= capTotal * L.perdaSemanalTotalPct / 100) bloq(`perda da semana da plataforma no limite de ${L.perdaSemanalTotalPct}%`);
  if (r.qtd > 0) bloq('robô já tem posição aberta');
  // proteção contra ordem duplicada: mesma chave (robô + ativo + minuto) só passa uma vez
  const chave = `${r.id}:${ordem.moeda}:${Math.floor(Date.now() / 60000)}`;
  if (S.recentes[chave]) bloq('ordem duplicada no mesmo minuto');
  const reg = ordem.regime || {};
  if (L.bloquearAnormal && reg.anormal) bloq('condições anormais de mercado: não é hora de abrir posição');
  if (L.bloquearLiquidezBaixa && reg.liquidez === 'reduzida') bloq('liquidez reduzida no ativo');
  if (motivos.length) return { ok: false, valor: 0, motivos, ajustes };

  // reduções de tamanho (não bloqueiam se ainda sobrar uma ordem útil)
  const pat = patrimonio(r);
  const maxRisco = pat * L.perdaPorOpPct / 100 / (ordem.stopPct / 100);
  if (valor > maxRisco) { ajustes.push(`tamanho reduzido de US$ ${r2(valor)} para US$ ${r2(maxRisco)}: perda no stop limitada a ${L.perdaPorOpPct}% do patrimônio`); valor = maxRisco; }
  // regra dos 6% (Elder): perda no stop desta ordem + perdas do mês não podem passar do limite mensal
  const maxMes = folgaMes / (ordem.stopPct / 100);
  if (valor > maxMes) { ajustes.push(`tamanho reduzido para US$ ${r2(maxMes)}: perdas do mês + risco desta ordem limitados a ${L.perdaMensalRoboPct}% do capital`); valor = maxMes; }
  if (c.capitalMax && valor > c.capitalMax) { ajustes.push(`capital máximo do robô: US$ ${c.capitalMax}`); valor = c.capitalMax; }
  const pats = S.robos.reduce((s, x) => s + patrimonio(x), 0), abertos = S.robos.filter(x => x.qtd > 0);
  const expAtivo = abertos.filter(x => x.moedaPos === ordem.moeda).reduce((s, x) => s + x.qtd * (P[x.moedaPos] || 0), 0);
  const expTotal = abertos.reduce((s, x) => s + x.qtd * (P[x.moedaPos] || 0), 0);
  if (abertos.length >= L.posicoesMax) return { ok: false, valor: 0, motivos: [`${abertos.length} posições abertas: limite de ${L.posicoesMax}`], ajustes };
  const folgaAtivo = pats * L.exposicaoAtivoPct / 100 - expAtivo, folgaTotal = pats * L.exposicaoTotalPct / 100 - expTotal;
  if (valor > folgaAtivo) { ajustes.push(`exposição em ${ordem.moeda} limitada a ${L.exposicaoAtivoPct}% do patrimônio total`); valor = folgaAtivo; }
  if (valor > folgaTotal) { ajustes.push(`exposição total limitada a ${L.exposicaoTotalPct}% do patrimônio`); valor = folgaTotal; }
  valor = Math.min(valor, r.caixa); // sem alavancagem: só o caixa disponível (mercado à vista)
  if (valor < 5) return { ok: false, valor: 0, motivos: [`depois dos limites de risco a ordem ficaria em US$ ${r2(Math.max(0, valor))}, pequena demais`], ajustes };
  S.recentes[chave] = Date.now();
  for (const [k, t] of Object.entries(S.recentes)) if (Date.now() - t > 300000) delete S.recentes[k];
  return { ok: true, valor: r2(valor), motivos, ajustes };
}

/* ---------- alterações pela administração (sempre auditadas) ---------- */
export function alterarQualidade(mud, ator) {
  const antes = { ...QUAL }, novo = {};
  for (const [k, v] of Object.entries(mud || {})) {
    if (!(k in QUALIDADE_PADRAO)) throw new Error(`campo desconhecido: ${k}`);
    if (typeof QUALIDADE_PADRAO[k] === 'boolean') novo[k] = !!v;
    else { const x = +v; if (!Number.isFinite(x)) throw new Error(`valor inválido em ${k}`); const [a, b] = LIMITES_QUALIDADE[k]; novo[k] = Math.min(b, Math.max(a, x)); }
  }
  S.qualidade = { ...aplicarQualidade(novo) };
  registrarEvento('qualidade-config', { ator, resumo: 'Configurações de qualidade das entradas alteradas', dados: { antes, depois: { ...QUAL } } });
  return { ...QUAL };
}
const num = (v, [a, b]) => { const x = +v; if (!Number.isFinite(x)) throw new Error('valor inválido'); return Math.min(b, Math.max(a, x)); };
export function alterarRisco(mud, ator) {
  const antes = { ...S.risco }, novo = { ...S.risco };
  for (const [k, v] of Object.entries(mud || {})) {
    if (!(k in RISCO_PADRAO)) throw new Error(`campo desconhecido: ${k}`);
    novo[k] = typeof RISCO_PADRAO[k] === 'boolean' ? !!v : num(v, LIMITES_CAMPO[k]);
  }
  S.risco = novo;
  registrarEvento('risco-limites', { ator, resumo: 'Limites de risco alterados', dados: { antes, depois: novo } });
  return novo;
}
export function alterarControle(id, mud, ator) {
  const r = S.robos.find(x => x.id === id); if (!r) throw new Error('robô não encontrado');
  const c = S.controle[id], antes = { ...c }, base = ROBOS.find(b => b.id === id), lim = base.lim;
  for (const [k, v] of Object.entries(mud || {})) {
    if (k === 'estado') { if (!ESTADOS.includes(v)) throw new Error('estado inválido'); c.estado = v; c.motivoPausa = v === 'pausado' ? (mud.motivo || 'pausa manual') : ''; if (v !== 'pausado') c.pausaAte = 0; if (v === 'ativo') contaDe(id).seqPerdas = 0; }
    else if (k === 'pausarMin') { const m = num(v, [1, 7 * 1440]); c.estado = 'pausado'; c.pausaAte = Date.now() + m * 60000; c.motivoPausa = `pausa temporária de ${m} min`; }
    else if (k === 'moedas') c.moedas = v == null || !v.length ? null : v.filter(m => lim.moedas.includes(m));
    else if (k === 'familias') c.familias = v == null || !v.length ? null : v.filter(f => ESTILOS[base.estilo].familias.includes(f));
    else if (['capitalMax', 'maxOpsDia', 'intervaloSeg', 'perdaDiariaMax', 'metaLucroDia'].includes(k)) c[k] = v === null || v === '' ? null : num(v, { capitalMax: [5, 1e6], maxOpsDia: [1, 1000], intervaloSeg: [CFG.esperaEntreOps, 86400], perdaDiariaMax: [1, 1e6], metaLucroDia: [1, 1e6] }[k]);
    else if (k === 'motivo') continue;
    else throw new Error(`campo desconhecido: ${k}`);
  }
  if (c.moedas && !c.moedas.length) c.moedas = null;
  registrarEvento('controle', { ator, robo: id, resumo: `Controles de ${r.nome} alterados`, dados: { antes, depois: { ...c } } });
  return c;
}
export function reiniciarCiclo(id, ator) {
  const r = S.robos.find(x => x.id === id); if (!r) throw new Error('robô não encontrado');
  const conta = contaDe(id), antes = { ultimaOp: r.ultimaOp, opsDia: conta.opsDia, pico: conta.pico };
  r.ultimaOp = 0; r.noticiaAte = 0; conta.opsDia = 0; conta.pico = patrimonio(r); conta.seqPerdas = 0;
  const c = S.controle[id]; if (c.estado === 'pausado') { c.estado = 'ativo'; c.pausaAte = 0; c.motivoPausa = ''; }
  registrarEvento('controle', { ator, robo: id, resumo: `Ciclo de ${r.nome} reiniciado (espera, contagem do dia e pico do drawdown zerados; histórico e saldo preservados)`, dados: { antes } });
}
export function emergencia(ativa, ator, motivo = '') {
  alertar(ativa ? 'critico' : 'info', ativa ? `Emergência ativada por ${ator}: novas ordens suspensas` : `Emergência desativada por ${ator}`);
  S.emergencia = { ativa: !!ativa, desde: ativa ? Date.now() : 0, por: ativa ? ator : '', motivo: ativa ? motivo || 'acionada pela administração' : '' };
  registrarEvento(ativa ? 'emergencia-ativada' : 'emergencia-desativada', { ator, resumo: ativa ? 'Botão de emergência: novas ordens suspensas (posições abertas continuam sendo geridas)' : 'Emergência desativada: novas ordens liberadas', dados: { motivo } });
}
export const MOEDAS_OK = MOEDAS;

/* ---------- alertas para a administração ---------- */
// Ficam na central (lista + aviso ao vivo). Se ALERTA_WEBHOOK estiver configurado, também são enviados por POST (JSON).
export function alertar(nivel, texto, robo = null) {
  const a = { t: Date.now(), nivel, texto, robo, lido: false };
  (S.alertas ||= []).push(a); if (S.alertas.length > 200) S.alertas.splice(0, S.alertas.length - 200);
  try { emitirAlerta?.(a); } catch {}
  if (CFG.alertaWebhook) fetch(CFG.alertaWebhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origem: 'sala-ao-vivo', modo: CFG.modo, ...a }), signal: AbortSignal.timeout(8000) })
    .catch(e => registrarEvento('erro', { ator: 'alertas', resumo: 'Falha ao enviar alerta para o webhook: ' + e.message }));
  return a;
}
let emitirAlerta = null;
export const aoAlertar = f => { emitirAlerta = f; };
