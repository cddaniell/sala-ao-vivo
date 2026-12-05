// Classificação do regime de mercado e fotografia dos indicadores numa vela.
// É o que vai para o prontuário de cada operação e o que o motor de risco usa para
// reconhecer quando NÃO operar (condições anormais ou liquidez reduzida).
import { tickMoeda } from './mercado.mjs';

const fin = Number.isFinite;
const r4 = x => fin(x) ? Math.round(x * 1e4) / 1e4 : null;

// Eficiência de Kaufman: deslocamento líquido / caminho percorrido (1 = linha reta, 0 = vai e volta).
function eficiencia(v, i, n) {
  if (i < n) return null;
  let cam = 0; for (let k = i - n + 1; k <= i; k++) cam += Math.abs(v[k].c - v[k - 1].c);
  return cam > 0 ? Math.abs(v[i].c - v[i - n].c) / cam : 0;
}

export function indicadoresEm(I, i) {
  const v = I.v, x = v[i], c = x.c;
  const m30 = I.get('sma', 30)[i], m60 = I.get('sma', 60)[i], m240 = I.get('sma', 240)[i], d60 = I.get('std', 60)[i];
  const a14 = I.get('atr', 14)[i], a240 = I.get('atr', 240)[i], rsi = I.get('rsi', 14)[i], r60 = I.get('ret', 60)[i], r5 = I.get('ret', 5)[i];
  const e12 = I.get('ema', 12)[i], e26 = I.get('ema', 26)[i];
  const hi = I.get('max', 120)[i], lo = I.get('min', 120)[i];
  return {
    preco: c, rsi14: r4(rsi), distMedia60: fin(m60) ? r4(c / m60 - 1) : null, zMedia60: fin(d60) && d60 > 0 ? r4((c - m60) / d60) : null,
    tendencia: fin(m240) && m240 > 0 ? r4(m30 / m240 - 1) : null, macd: fin(e26) && e26 > 0 ? r4(e12 / e26 - 1) : null,
    atrPct: fin(a14) && c ? r4(a14 / c) : null, volRel: fin(a14) && fin(a240) && a240 > 0 ? r4(a14 / a240) : null,
    ret60: r4(r60), ret5: r4(r5), eficiencia120: r4(eficiencia(v, i, 120)),
    resistencia120: fin(hi) ? hi : null, suporte120: fin(lo) ? lo : null,
    humor: x.hu ?? 0, eventoForte: !!x.e,
  };
}

// Regime: tendência (alta / baixa / lateral / indefinida), volatilidade, liquidez e anormalidade.
export function regimeEm(I, i, moeda) {
  const ind = indicadoresEm(I, i), v = I.v;
  const er = ind.eficiencia120, tend = ind.tendencia;
  let tendencia = 'indefinida';
  if (er != null && tend != null) {
    if (er >= 0.25 && tend > 0.0005) tendencia = 'alta';
    else if (er >= 0.25 && tend < -0.0005) tendencia = 'baixa';
    else if (er < 0.15) tendencia = 'lateral';
  }
  const volatilidade = ind.volRel == null ? 'normal' : ind.volRel > 1.6 ? 'alta' : ind.volRel < 0.6 ? 'baixa' : 'normal';
  // liquidez: velas paradas (abertura = máxima = mínima = fechamento) nos últimos 30 min ou preço sem atualizar
  let paradas = 0; for (let k = Math.max(0, i - 29); k <= i; k++) { const x = v[k]; if (x.a === x.b) paradas++; }
  const semTick = moeda && tickMoeda[moeda] ? Date.now() - tickMoeda[moeda] > 30000 : false;
  const liquidez = paradas > 15 || semTick ? 'reduzida' : 'normal';
  // anormal: movimento de 5 min maior que 6 ATRs (choque) — não é hora de abrir posição
  const anormal = ind.ret5 != null && ind.atrPct ? Math.abs(ind.ret5) > 6 * ind.atrPct * Math.sqrt(5) : false;
  const partes = [tendencia === 'alta' ? 'tendência de alta' : tendencia === 'baixa' ? 'tendência de baixa' : tendencia === 'lateral' ? 'consolidação' : 'sem direção clara'];
  if (volatilidade !== 'normal') partes.push(volatilidade + ' volatilidade');
  if (liquidez === 'reduzida') partes.push('liquidez reduzida');
  if (anormal) partes.push('condições anormais');
  return { tendencia, volatilidade, liquidez, anormal, rotulo: partes.join(' · '), chave: tendencia + (volatilidade !== 'normal' ? '/' + volatilidade : ''), indicadores: ind };
}

// Tipo de lógica de cada família (para saber que tipo de erro é possível).
export const LOGICA = { tendencia: 'segue tendência', cruzamento: 'segue tendência', momentum: 'rompimento', donchian: 'rompimento', keltner: 'rompimento', reversao: 'reversão à média', rsi: 'reversão à média', bollinger: 'reversão à média' };

// Hipótese da entrada, em uma frase, por família.
export function hipotese(familia, g) {
  const alvo = g.alvo.toFixed(2).replace('.', ','), stop = g.stop.toFixed(2).replace('.', ',');
  const base = {
    tendencia: 'o preço acima da média indica tendência de alta que deve continuar',
    cruzamento: 'a média rápida acima da lenta indica que a alta ganhou força',
    momentum: 'a alta recente tende a continuar (momentum)',
    donchian: 'o rompimento da máxima recente deve puxar o preço para cima',
    keltner: 'o rompimento do canal de volatilidade deve continuar',
    reversao: 'a queda abaixo da média foi exagerada e o preço deve voltar para ela',
    rsi: 'o mercado ficou sobrevendido e deve repicar',
    bollinger: 'o preço fora da banda inferior é um exagero e deve voltar para a média',
  }[familia] || 'a regra deu sinal de compra';
  return `Hipótese: ${base}, alcançando +${alvo}% antes de cair ${stop}%.`;
}
