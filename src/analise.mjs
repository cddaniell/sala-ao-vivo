// Prontuário pós-operação: classifica por que uma operação deu errado (ou certo) com regras explícitas
// sobre o que foi medido de verdade (excursão máxima a favor/contra, regime na entrada e na saída, custos, motivo).
// E detecta padrões recorrentes por robô SÓ quando há amostra suficiente (nada de conclusão com 2 operações).
import { LOGICA } from './regime.mjs';
import { wilson } from './metricas.mjs';

export const CATEGORIAS = {
  'custos de negociação': { sugestao: 'Alvo maior ou menos operações: o movimento a favor existiu, mas não pagou taxa e slippage.', pesquisa: 'alvo' },
  'slippage / execução': { sugestao: 'A saída saiu bem pior que o stop (salto de preço entre leituras). Reduzir o tamanho em mercado rápido.', pesquisa: 'tamanho' },
  'falso rompimento': { sugestao: 'Exigir confirmação do rompimento (fechar acima por mais tempo ou gatilho maior).', pesquisa: 'gatilho' },
  'mercado lateral': { sugestao: 'Evitar estratégias de tendência quando a eficiência do preço é baixa (consolidação).', pesquisa: 'regime' },
  'tendência mal identificada': { sugestao: 'A regra comprou contra a tendência maior. Filtrar entradas pela média de 4 h.', pesquisa: 'regime' },
  'volatilidade inesperada': { sugestao: 'A volatilidade subiu muito durante a operação. Stop proporcional ao ATR ou tamanho menor.', pesquisa: 'stop' },
  'stop mal dimensionado': { sugestao: 'O preço chegou a andar a favor e devolveu tudo. Testar stop móvel ou alvo mais curto.', pesquisa: 'trail' },
  'entrada antecipada': { sugestao: 'A entrada veio antes da virada: o preço só caiu depois. Exigir sinal mais forte.', pesquisa: 'gatilho' },
  'entrada atrasada': { sugestao: 'Comprou depois de uma alta forte já feita. Limitar a entrada quando a alta da última hora é grande.', pesquisa: 'gatilho' },
  'relação risco/retorno inadequada': { sugestao: 'O alvo é menor que o stop: precisa acertar muito para compensar. Rever alvo e stop.', pesquisa: 'alvo' },
  'mercado mudou (notícias/evento)': { sugestao: 'Saída por notícia ou evento: confirmar se o veto de notícias está no nível certo.', pesquisa: 'veto' },
  'encerramento administrativo': { sugestao: 'Encerrada por decisão da administração (emergência). Não é erro da estratégia.', pesquisa: null },
  'oscilação normal (sem causa clara)': { sugestao: 'Nenhuma causa específica medida. Uma perda isolada pode ser só a variação normal do mercado.', pesquisa: null },
};

const p2 = x => (x * 100).toFixed(2).replace('.', ',') + '%';

// op: { familia, motivo, genoma{alvo,stop,trail}, resultadoPct (líquido), movimentoPct (preço bruto), mfe, mae, duracaoS,
//       regimeEntrada, regimeSaida, indEntrada, indSaida, custoPct }
export function classificar(op) {
  const g = op.genoma, logica = LOGICA[op.familia] || '', cats = [];
  const alvo = g.alvo / 100, stop = g.stop / 100, rE = op.regimeEntrada || {}, rS = op.regimeSaida || {}, iE = op.indEntrada || {}, iS = op.indSaida || {};
  const evid = {};
  if (op.motivo === 'encerramento de emergência') cats.push('encerramento administrativo');
  if (op.resultadoPct <= 0 && op.movimentoPct > 0) { cats.push('custos de negociação'); evid['custos de negociação'] = `o preço andou ${p2(op.movimentoPct)} a favor, mas os custos de ${p2(op.custoPct)} levaram para ${p2(op.resultadoPct)}`; }
  if (op.motivo === 'stop' && op.movimentoPct < -stop * 1.3) { cats.push('slippage / execução'); evid['slippage / execução'] = `stop de −${p2(stop)} executado em ${p2(op.movimentoPct)}`; }
  if (logica === 'rompimento' && op.mfe < alvo * 0.15 && op.duracaoS < 1800) { cats.push('falso rompimento'); evid['falso rompimento'] = `rompeu e voltou em ${Math.round(op.duracaoS / 60)} min; o melhor momento foi só ${p2(op.mfe)}`; }
  if ((logica === 'segue tendência' || logica === 'rompimento') && rE.tendencia === 'lateral') { cats.push('mercado lateral'); evid['mercado lateral'] = `regime na entrada: consolidação (eficiência ${iE.eficiencia120 ?? '—'})`; }
  if ((logica === 'reversão à média' && rE.tendencia === 'baixa') || (logica !== 'reversão à média' && rE.tendencia === 'baixa')) { cats.push('tendência mal identificada'); evid['tendência mal identificada'] = `comprou com o mercado em tendência de baixa (média 30 min ${p2(iE.tendencia || 0)} da de 4 h)`; }
  if (iE.volRel && iS.volRel && iS.volRel / iE.volRel > 1.6) { cats.push('volatilidade inesperada'); evid['volatilidade inesperada'] = `volatilidade relativa foi de ${iE.volRel} para ${iS.volRel}`; }
  if (op.mfe >= Math.max(alvo * 0.6, 0.002)) { cats.push('stop mal dimensionado'); evid['stop mal dimensionado'] = `chegou a +${p2(op.mfe)} (alvo +${p2(alvo)}) e terminou em ${p2(op.resultadoPct)}`; }
  if (op.mfe < 0.0005 && logica === 'reversão à média') { cats.push('entrada antecipada'); evid['entrada antecipada'] = `o preço nunca andou a favor (melhor momento ${p2(op.mfe)})`; }
  if (logica !== 'reversão à média' && iE.ret60 != null && iE.atrPct && iE.ret60 > iE.atrPct * 8 && op.mfe < alvo * 0.3) { cats.push('entrada atrasada'); evid['entrada atrasada'] = `já tinha subido ${p2(iE.ret60)} na última hora antes de comprar`; }
  if (alvo < stop * 0.8) { cats.push('relação risco/retorno inadequada'); evid['relação risco/retorno inadequada'] = `alvo ${p2(alvo)} contra stop ${p2(stop)}`; }
  if (op.motivo === 'notícia ruim' || op.motivo === 'evento do calendário') { cats.push('mercado mudou (notícias/evento)'); evid['mercado mudou (notícias/evento)'] = `saída por ${op.motivo}`; }
  if (!cats.length) cats.push('oscilação normal (sem causa clara)');
  return { principal: cats[0], categorias: cats, evidencias: evid };
}

// Monta a análise completa do prontuário (negativa ou positiva).
export function analisar(op) {
  const rE = op.regimeEntrada || {}, rS = op.regimeSaida || {};
  const mudou = rE.tendencia && rS.tendencia && rE.tendencia !== rS.tendencia;
  if (op.resultadoPct > 0) {
    const contrib = (op.contribuicoes || []).filter(c => c.v > 0).map(c => c.nome);
    return {
      tipo: 'positiva',
      estrategia: op.estrategiaNome,
      contribuiram: contrib.length ? contrib : ['a regra da estratégia (o cérebro ainda não tinha dados para pesar os indicadores)'],
      comportamento: `Entrou com ${rE.rotulo || 'regime não medido'} e saiu com ${rS.rotulo || 'regime não medido'}. Melhor momento +${p2(op.mfe)}, pior ${p2(-op.mae)}.`,
      condicoes: `Saída por ${op.motivo}. ${op.motivo === 'alvo' || op.motivo === 'stop móvel' ? 'O movimento esperado aconteceu.' : 'Saiu com lucro antes do alvo.'}`,
      consistente: op.motivo === 'alvo' || op.motivo === 'stop móvel' ? 'Sim: o preço fez o que a hipótese previa e a saída foi a planejada.' : `Em parte: terminou positiva, mas por ${op.motivo}, não pelo alvo.`,
    };
  }
  const c = classificar(op), cat = CATEGORIAS[c.principal];
  return {
    tipo: 'negativa',
    hipotese: op.hipotese,
    categoria: c.principal, categorias: c.categorias, evidencias: c.evidencias,
    identificouErrado: c.evidencias[c.principal] || 'Nenhum sinal medido indica erro de leitura.',
    aconteceu: `O preço foi até +${p2(op.mfe)} a favor e ${p2(-op.mae)} contra; saída por ${op.motivo} em ${p2(op.resultadoPct)}.`,
    falhaEstrategia: ['falso rompimento', 'mercado lateral', 'tendência mal identificada', 'entrada antecipada', 'entrada atrasada', 'relação risco/retorno inadequada', 'stop mal dimensionado'].includes(c.principal) ? 'Provável: a regra entrou numa situação em que ela costuma falhar.' : 'Não há evidência de falha da regra.',
    erroExecucao: c.categorias.includes('slippage / execução') ? 'Sim: a execução saiu bem pior que o stop planejado.' : 'Não: a execução ficou dentro do planejado.',
    mercadoMudou: mudou ? `Sim: de ${rE.rotulo} para ${rS.rotulo}.` : c.categorias.includes('volatilidade inesperada') ? 'Sim: a volatilidade subiu bastante.' : 'Não de forma relevante.',
    aprendizado: `Perda classificada como "${c.principal}". Uma perda sozinha não prova nada: o padrão só vira regra se repetir com amostra suficiente.`,
    sugestao: cat.sugestao,
  };
}

// Padrões recorrentes nos erros de um robô. Só aponta padrão com ≥ 8 perdas analisadas,
// categoria em ≥ 40% delas e limite inferior de Wilson ≥ 25% (não é acaso de amostra pequena).
export function padroesDeErro(perdas) {
  const n = perdas.length, cont = {};
  for (const o of perdas) for (const k of (o.dados?.analise?.categorias || [o.categoria]).filter(Boolean)) cont[k] = (cont[k] || 0) + 1;
  const lista = Object.entries(cont).map(([k, v]) => { const [ic] = wilson(v, n); return { categoria: k, n: v, parcela: n ? v / n : 0, icMin: ic, sugestao: CATEGORIAS[k]?.sugestao || '' }; }).sort((a, b) => b.n - a.n);
  const recorrentes = n >= 8 ? lista.filter(x => x.parcela >= 0.4 && x.icMin >= 0.25 && x.categoria !== 'oscilação normal (sem causa clara)' && x.categoria !== 'encerramento administrativo') : [];
  return { perdas: n, amostraOk: n >= 8, lista, recorrentes };
}

// Filtro de regime aprendido: o robô evita um regime em que ELE perde de forma estatisticamente clara
// (≥ 12 operações no regime, expectativa negativa e t ≤ −1,5). Deixa 1 em 5 sinais passar (exploração)
// para continuar medindo; se os dados mudarem, o filtro some sozinho.
export function regimesRuins(ops) {
  const g = {};
  for (const o of ops) if (o.regime && !o.importada) (g[o.regime] ||= []).push(o.resultado_pct || 0);
  const out = [];
  for (const [k, xs] of Object.entries(g)) {
    const n = xs.length; if (n < 12) continue;
    const m = xs.reduce((s, x) => s + x, 0) / n, dp = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
    const t = dp > 0 ? m / (dp / Math.sqrt(n)) : 0;
    if (m < 0 && t <= -1.5) out.push({ regime: k, n, media: m, t });
  }
  return out;
}
