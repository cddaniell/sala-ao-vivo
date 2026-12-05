// Métricas de desempenho calculadas SÓ a partir das operações registradas no livro.
// Cuidados estatísticos: taxa de acerto com intervalo de Wilson (1927), Sharpe/Sortino só com amostra mínima,
// e ranking que não premia lucro pontual (usa a estatística t da expectativa, que cresce com consistência e amostra).
export const AMOSTRA_MIN = 10;     // menos que isso: "amostra insuficiente" e fora do ranking
export const AMOSTRA_SHARPE = 30;  // Sharpe/Sortino só a partir de 30 operações

// intervalo de confiança de 95% para uma proporção (Wilson)
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

const media = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const desvio = a => { if (a.length < 2) return 0; const m = media(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };

// Curva de patrimônio e drawdown a partir de uma lista de operações em ordem de fechamento.
export function curva(ops, capital = 0) {
  let acc = 0, pico = capital, ddMax = 0, ddMaxUsd = 0;
  const pontos = ops.map(o => {
    acc += o.resultado; const pat = capital + acc; if (pat > pico) pico = pat;
    const ddUsd = pico - pat, dd = pico > 0 ? ddUsd / pico : 0; if (dd > ddMax) ddMax = dd; if (ddUsd > ddMaxUsd) ddMaxUsd = ddUsd;
    return { t: o.saida_t, acc, pat, dd, ddUsd };
  });
  if (ops.length) pontos.unshift({ t: ops[0].entrada_t || ops[0].saida_t - 1, acc: 0, pat: capital, dd: 0, ddUsd: 0 }); // a curva começa no zero
  return { pontos, ddMax, ddMaxUsd };
}

// Resumo completo de um conjunto de operações. capital = capital de referência (para drawdown em %).
export function resumir(ops, capital = 0) {
  const n = ops.length, res = ops.map(o => o.resultado), pcts = ops.map(o => o.resultado_pct || 0);
  const pos = res.filter(x => x > 0), neg = res.filter(x => x <= 0);
  const lucro = pos.reduce((s, x) => s + x, 0), prejuizo = -neg.reduce((s, x) => s + x, 0), liquido = lucro - prejuizo;
  const [acIni, acFim] = wilson(pos.length, n);
  const expectativa = n ? liquido / n : 0, dp = desvio(res), tstat = n >= 2 && dp > 0 ? expectativa / (dp / Math.sqrt(n)) : 0;
  const mP = media(pcts), dpP = desvio(pcts), baixo = Math.sqrt(media(pcts.map(x => Math.min(0, x) ** 2)));
  const c = curva(ops, capital);
  // maior sequência de perdas
  let seq = 0, seqMax = 0; for (const x of res) { seq = x <= 0 ? seq + 1 : 0; if (seq > seqMax) seqMax = seq; }
  return {
    n, vencedoras: pos.length, perdedoras: neg.length, lucro, prejuizo, liquido, taxas: ops.reduce((s, o) => s + (o.taxas || 0), 0),
    acerto: n ? pos.length / n : null, acertoIC: n ? [acIni, acFim] : null,
    profitFactor: prejuizo > 0 ? lucro / prejuizo : (lucro > 0 ? Infinity : null),
    ganhoMedio: pos.length ? lucro / pos.length : 0, perdaMedia: neg.length ? prejuizo / neg.length : 0,
    payoff: neg.length && pos.length ? (lucro / pos.length) / (prejuizo / neg.length) : null,
    expectativa, tstat,
    sharpe: n >= AMOSTRA_SHARPE && dpP > 0 ? mP / dpP : null,          // por operação, sem anualizar (operações têm durações diferentes)
    sortino: n >= AMOSTRA_SHARPE && baixo > 0 ? mP / baixo : null,
    ddMax: c.ddMax, ddMaxUsd: c.ddMaxUsd, perdasSeguidas: seqMax,
    duracaoMedia: n ? media(ops.map(o => o.duracao_s || 0)) : null,
    amostraOk: n >= AMOSTRA_MIN,
  };
}

// Nota de consistência para ranking: estatística t da expectativa (média / erro padrão).
// Um lucro único e grande não sobe ninguém: precisa ganhar de forma repetida e com amostra.
// Penaliza drawdown grande. Sem amostra mínima, não entra no ranking.
export function notaConsistencia(m) {
  if (!m.amostraOk) return null;
  return m.tstat - m.ddMax * 5;
}

// Agrupa operações por uma chave e resume cada grupo.
export function agrupar(ops, chave, capitalDe = () => 0) {
  const g = new Map();
  for (const o of ops) { const k = typeof chave === 'function' ? chave(o) : o[chave]; if (!g.has(k)) g.set(k, []); g.get(k).push(o); }
  return [...g.entries()].map(([k, l]) => ({ chave: k, ...resumir(l, capitalDe(k)) }));
}

// Resultado por período (dia, semana ISO ou mês) no fuso de Brasília.
const fmtDia = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
export function chavePeriodo(t, tipo) {
  const d = fmtDia(t);
  if (tipo === 'dia') return d;
  if (tipo === 'mes') return d.slice(0, 7);
  const x = new Date(d + 'T12:00:00Z'), dia = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - dia + 3);
  const ano = x.getUTCFullYear(), semana = 1 + Math.round((x - new Date(Date.UTC(ano, 0, 4))) / 6048e5 - 3 / 7 + ((new Date(Date.UTC(ano, 0, 4)).getUTCDay() + 6) % 7) / 7);
  return `${ano}-S${String(semana).padStart(2, '0')}`;
}
export function porPeriodo(ops, tipo) {
  const g = new Map();
  for (const o of ops) { const k = chavePeriodo(o.saida_t, tipo); const v = g.get(k) || { periodo: k, resultado: 0, n: 0, vencedoras: 0 }; v.resultado += o.resultado; v.n++; if (o.resultado > 0) v.vencedoras++; g.set(k, v); }
  return [...g.values()].sort((a, b) => a.periodo < b.periodo ? -1 : 1);
}

// Histograma dos resultados percentuais (distribuição de positivas e negativas).
export function histograma(ops, faixas = 14) {
  if (!ops.length) return [];
  const xs = ops.map(o => (o.resultado_pct || 0) * 100), lim = Math.max(0.2, ...xs.map(Math.abs));
  const passo = 2 * lim / faixas, out = Array.from({ length: faixas }, (_, i) => ({ de: -lim + i * passo, ate: -lim + (i + 1) * passo, n: 0 }));
  for (const x of xs) out[Math.min(faixas - 1, Math.floor((x + lim) / passo))].n++;
  return out;
}

// Calibração da pontuação do cérebro: a "chance" estimada bate com o acerto real?
// Mostra por faixa quantas operações e quantas deram lucro, e o Brier score (0 = perfeito, 0,25 = moeda).
export function calibracao(lista) {
  const faixas = [[0, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 1.01]].map(([a, b]) => ({ de: a, ate: Math.min(1, b), n: 0, acertos: 0, somaChance: 0 }));
  let brier = 0, n = 0;
  for (const { chance, y } of lista) {
    if (chance == null) continue; n++; brier += (chance - y) ** 2;
    const f = faixas.find(x => chance >= x.de && chance < (x.ate === 1 ? 1.01 : x.ate)); f.n++; f.acertos += y; f.somaChance += chance;
  }
  return { n, brier: n ? brier / n : null, faixas: faixas.map(f => ({ de: f.de, ate: f.ate, n: f.n, real: f.n ? f.acertos / f.n : null, prevista: f.n ? f.somaChance / f.n : null })) };
}
