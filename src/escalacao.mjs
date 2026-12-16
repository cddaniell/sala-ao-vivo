// Escalação: só os até 10 robôs que comprovadamente acertam mais do que erram operam com o dinheiro simulado da conta.
// Os outros seguem a mesma regra em TREINO (operações virtuais: mesmos sinais, mesmas saídas, mesmos custos, sem dinheiro)
// e estudam até o próprio histórico provar que merecem voltar. A escalação é refeita a cada 10 min e cada mudança vai para o livro.
//
// Para ser TITULAR o robô precisa, na versão atual da regra:
//  1) backtest aprovado no rigor (ver rigor.mjs: 30+ operações, 12+ fora da amostra, acerto fora > 50%, fator de lucro ≥ 1,2);
//  2) registro ao vivo (reais + treino) com pelo menos 10 operações e expectativa líquida positiva; no objetivo "acerto" também acerto > 50%,
//     no objetivo "lucro" fator de lucro ≥ 1,2.
// Entre os que passam, ganham as vagas os de maior estatística t da expectativa (média ÷ erro padrão).
import { CFG } from './config.mjs';
import { S, diario } from './estado.mjs';
import { aprovada, reprovacoes } from './rigor.mjs';
import { registrarEvento, operacoesLeves } from './livro.mjs';
import { alertar } from './risco.mjs';
import { gestaoEntrada } from './estrategias.mjs';

export const ESCALA = {
  vagas: process.env.TITULARES !== undefined ? +process.env.TITULARES : 10, // 0 = desliga a escalação (todos operam)
  minOps: 10, minAcerto: 0.5, minPfLucro: 1.2, janela: 30, reavaliarMin: 10,
  // provisórios: enquanto NINGUÉM passa no rigor, os melhores do último semestre (reais + treino, qualquer versão) ocupam as vagas
  provisorios: process.env.PROVISORIOS !== '0', provMinOps: 3, provDias: 182, // último semestre
  // caminho extra: também vira provisório quem tem backtest de 6 meses positivo (com volume e acerto mínimos), mesmo sem operações recentes positivas
  provBt6m: true, provTrades6mMin: 20, provRet6mMin: 0, provAcerto6mMin: 0.33,
};

const T = () => (S.treino ||= {});
export const treinoDe = id => (T()[id] ||= { pos: null, ops: [] });
export const ehProvisorio = id => (S.escalacao?.provisorios || []).includes(id);
export const ehTitular = id => ESCALA.vagas <= 0 || (S.escalacao?.titulares || []).includes(id);

// operações reais (não importadas) por robô e versão, com cache de 2 min
let cacheReais = { t: 0, por: {} };
function reaisPorRobo() {
  if (Date.now() - cacheReais.t > 120000) {
    const por = {};
    try { for (const o of operacoesLeves({ de: Date.now() - Math.max(30, ESCALA.provDias) * 864e5 })) if (!o.importada) (por[o.robo] ||= []).push({ pct: o.resultado_pct, t: o.saida_t, versao: o.versao, real: true }); } catch {}
    cacheReais = { t: Date.now(), por };
  }
  return cacheReais.por;
}

export function registroAoVivo(r) {
  const reais = (reaisPorRobo()[r.id] || []).filter(o => o.versao === r.versao);
  const virt = treinoDe(r.id).ops.filter(o => o.versao === r.versao);
  const ops = [...reais, ...virt].sort((a, b) => a.t - b.t).slice(-ESCALA.janela);
  const n = ops.length, ganhos = ops.filter(o => o.pct > 0).length, media = n ? ops.reduce((s, o) => s + o.pct, 0) / n : 0;
  const dp = n > 1 ? Math.sqrt(ops.reduce((s, o) => s + (o.pct - media) ** 2, 0) / (n - 1)) : 0;
  const g = ops.filter(o => o.pct > 0).reduce((s, o) => s + o.pct, 0), p = -ops.filter(o => o.pct <= 0).reduce((s, o) => s + o.pct, 0);
  return { n, reais: ops.filter(o => o.real).length, virtuais: ops.filter(o => !o.real).length, acerto: n ? ganhos / n : 0, media, pf: p > 0 ? g / p : (g > 0 ? 10 : 0), t: dp > 0 ? media / (dp / Math.sqrt(n)) : 0 };
}

export function avaliarRobo(r) {
  const vivo = registroAoVivo(r), motivos = [];
  if (!r.notaEstudo) motivos.push('ainda sem estudo da versão atual');
  else if (!aprovada(r.notaEstudo)) motivos.push('backtest: ' + reprovacoes(r.notaEstudo)[0]);
  if (vivo.n < ESCALA.minOps) motivos.push(`ao vivo: só ${vivo.n} operações na versão ${r.versao} (mínimo ${ESCALA.minOps})`);
  else {
    if (CFG.objetivo === 'lucro') { if (vivo.pf < ESCALA.minPfLucro) motivos.push(`ao vivo: fator de lucro ${vivo.pf.toFixed(2)} (mínimo ${ESCALA.minPfLucro})`); }
    else if (vivo.acerto <= ESCALA.minAcerto) motivos.push(`ao vivo: acerto ${Math.round(vivo.acerto * 100)}% (precisa passar de ${ESCALA.minAcerto * 100}%)`);
    if (vivo.media <= 0) motivos.push(`ao vivo: expectativa ${(vivo.media * 100).toFixed(3)}% por operação (precisa ser positiva)`);
  }
  return { id: r.id, nome: r.nome, versao: r.versao, apto: !motivos.length, motivos, vivo };
}

// resultado recente (reais + treino, qualquer versão) para escolher os provisórios
export function registroRecente(r, agora = Date.now()) {
  const de = agora - ESCALA.provDias * 864e5;
  const ops = [...(reaisPorRobo()[r.id] || []), ...treinoDe(r.id).ops].filter(o => o.t >= de);
  const n = ops.length, soma = ops.reduce((s, o) => s + o.pct, 0);
  return { n, soma, media: n ? soma / n : 0, acerto: n ? ops.filter(o => o.pct > 0).length / n : 0 };
}

export function escalar(forcar = false) {
  const e = (S.escalacao ||= { titulares: [], t: 0, avaliacao: [] });
  if (!forcar && Date.now() - e.t < ESCALA.reavaliarMin * 60000) return e;
  const av = S.robos.map(avaliarRobo);
  const aptos = av.filter(a => a.apto && S.controle?.[a.id]?.estado !== 'desativado').sort((a, b) => b.vivo.t - a.vivo.t || b.vivo.acerto - a.vivo.acerto);
  let novos = ESCALA.vagas > 0 ? aptos.slice(0, ESCALA.vagas).map(a => a.id) : S.robos.map(r => r.id), provisorios = [];
  // ninguém passou no rigor: os melhores do treino operam como PROVISÓRIOS (resultado positivo e 3+ operações no último semestre)
  if (ESCALA.vagas > 0 && ESCALA.provisorios && !aptos.length) {
    const livres = id => !['desativado', 'pausado', 'observacao'].includes(S.controle?.[id]?.estado);
    provisorios = S.robos.filter(r => livres(r.id)).map(r => {
      const rec = registroRecente(r), n = r.notaEstudo;
      const recOk = rec.n >= ESCALA.provMinOps && rec.media > 0;
      const btOk = ESCALA.provBt6m && n && n.trades6m >= ESCALA.provTrades6mMin && n.ret6m > ESCALA.provRet6mMin && n.acerto6m >= ESCALA.provAcerto6mMin;
      return { id: r.id, rec, bt: btOk ? n : null, ok: recOk || btOk, via: recOk ? 'recente' : 'backtest6m', score: (recOk ? rec.media : 0) + (btOk ? n.ret6m : 0) };
    }).filter(x => x.ok).sort((a, b) => b.score - a.score).slice(0, ESCALA.vagas);
    for (const x of provisorios) { const a = av.find(y => y.id === x.id); if (a) { a.provisorio = true; a.recente = x.rec; a.provVia = x.via; a.bt6m = x.bt; } }
    provisorios = provisorios.map(x => x.id); novos = provisorios;
  }
  const antes = new Set(e.titulares), entraram = novos.filter(id => !antes.has(id)), sairam = e.titulares.filter(id => !novos.includes(id));
  Object.assign(e, { titulares: novos, provisorios, t: Date.now(), avaliacao: av, vagas: ESCALA.vagas });
  const nome = id => S.robos.find(r => r.id === id)?.nome || id;
  if (entraram.length || sairam.length) {
    const resumo = `Escalação: ${novos.length} ${provisorios.length ? 'provisório(s), ninguém passou no rigor' : 'titular(es)'}${entraram.length ? '; entraram ' + entraram.map(nome).join(', ') : ''}${sairam.length ? '; saíram ' + sairam.map(nome).join(', ') : ''}`;
    registrarEvento('escalacao', { ator: 'escalação', resumo, dados: { titulares: novos, provisorios, entraram, sairam, criterios: ESCALA, avaliacao: av.map(a => ({ id: a.id, versao: a.versao, apto: a.apto, motivos: a.motivos, vivo: a.vivo })) } });
    alertar('info', resumo);
    for (const id of entraram) { const a = av.find(x => x.id === id); diario(id, provisorios.includes(id)
      ? (a?.provVia === 'backtest6m' && a?.bt6m
        ? `Entrei como titular PROVISÓRIO: ninguém passou no rigor ainda e meu backtest dos últimos 6 meses está entre os melhores (${Math.round((a.bt6m.ret6m || 0) * 1000) / 10}% em ${a.bt6m.trades6m} operações, ${Math.round((a.bt6m.acerto6m || 0) * 100)}% de acerto). Opero com o dinheiro simulado da conta, com o mesmo controle de risco.`
        : `Entrei como titular PROVISÓRIO: ninguém passou no rigor ainda e meu resultado do último semestre está entre os melhores (${a?.recente?.n} operações, resultado positivo). Opero com o dinheiro simulado da conta, com o mesmo controle de risco.`)
      : `Entrei para os titulares: meu registro ao vivo e o backtest passaram no rigor. Agora opero com o dinheiro simulado da conta.`); }
    for (const id of sairam) diario(id, `Saí dos titulares: ${av.find(a => a.id === id)?.motivos[0] || 'outro robô tem desempenho melhor'}. Volto ao treino até provar de novo.`);
  }
  return e;
}

// ---- treino virtual: mesma regra, mesmas saídas, mesmos custos, sem dinheiro ----
const custoIda = () => CFG.slippage, custoTaxa = () => CFG.taxa;
export function abrirTreino(r, m, p, agora = Date.now(), I = null) {
  const t = treinoDe(r.id); if (t.pos) return false;
  const ge = I ? gestaoEntrada(r.genoma, I, I.n - 1) : { stop: r.genoma.stop, alvo: r.genoma.alvo, modo: 'fixo' };
  t.pos = { m, entrada: p * (1 + custoIda()), t: agora, topo: p, versao: r.versao, est: r.genoma.estrategia, gestao: ge, valor: Math.round(r.caixa * r.genoma.tamanho) / 100 };
  return true;
}
// devolve o motivo de saída (ou null) — mesmas regras de saída do operar.decidir
export function gerirTreino(r, p, s, agora = Date.now()) {
  const t = treinoDe(r.id), q = t.pos; if (!q || !p) return null;
  if (p > q.topo) q.topo = p;
  if (agora - q.t < CFG.esperaEntreOps * 1000) return null;
  const g = r.genoma, x = p / q.entrada - 1, gs = q.gestao || { stop: g.stop, alvo: g.alvo };
  const motivo = x >= gs.alvo / 100 ? 'alvo' : x <= -gs.stop / 100 ? 'stop' : g.trail > 0.01 && q.topo > q.entrada && p <= q.topo * (1 - g.trail / 100) ? 'stop móvel' : q.m !== g.moeda ? 'troca de mercado pelo estudo' : s === -1 && g.saiSinal !== 0 ? 'sinal de saída' : null;
  if (!motivo) return null;
  const pct = p * (1 - custoIda()) * (1 - custoTaxa()) ** 2 / q.entrada - 1;
  const op = { pct: Math.round(pct * 1e6) / 1e6, t: agora, abriu: q.t, versao: q.versao, m: q.m, motivo, valor: q.valor || null };
  t.ops.push(op); if (t.ops.length > 400) t.ops.splice(0, t.ops.length - 400); // guarda até 400 para a janela do semestre
  t.pos = null;
  registrarEvento('treino-op', { ator: r.id, robo: r.id, resumo: `${r.nome} (treino, sem dinheiro): ${motivo} ${(pct * 100).toFixed(2)}%`, dados: op });
  return op;
}

// resultado do treino (virtual, sem dinheiro): valor em US$ = % da operação × valor que ela usaria (estimado pelo caixa atual nas antigas)
export function resumoTreino(r, desdeDia, agora = Date.now()) {
  const t = treinoDe(r.id), val = o => o.valor ?? Math.round(r.caixa * r.genoma.tamanho) / 100, us = o => o.pct * val(o);
  const hoje = t.ops.filter(o => o.t >= desdeDia), sem = t.ops.filter(o => o.t >= agora - 7 * 864e5), soma = l => Math.round(l.reduce((s, o) => s + us(o), 0) * 100) / 100;
  const q = t.pos, aberta = q ? { m: q.m, desde: q.t } : null;
  return { hojeN: hoje.length, hojeUsd: soma(hoje), hojeAcertos: hoje.filter(o => o.pct > 0).length, semanaN: sem.length, semanaUsd: soma(sem), semanaAcerto: sem.length ? sem.filter(o => o.pct > 0).length / sem.length : null,
    total: t.ops.length, aberta, ultima: t.ops.at(-1) ? { pct: t.ops.at(-1).pct, t: t.ops.at(-1).t, m: t.ops.at(-1).m, motivo: t.ops.at(-1).motivo } : null };
}

export function resumoEscalacao() {
  const e = S.escalacao || { titulares: [], avaliacao: [] };
  return { vagas: ESCALA.vagas, objetivo: CFG.objetivo, criterios: ESCALA, titulares: e.titulares, provisorios: e.provisorios || [], t: e.t,
    robos: (e.avaliacao || []).map(a => ({ ...a, titular: e.titulares.includes(a.id), treinoAberto: !!S.treino?.[a.id]?.pos })) };
}
