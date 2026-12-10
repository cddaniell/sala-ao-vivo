// Indicadores técnicos calculados sobre velas de 1 minuto: {t, o, a (máxima), b (mínima), c, hu (humor), e (evento)}.
// Cada indicador é calculado uma vez por série e guardado em cache (o estudo testa milhares de variações).
import { lim } from './util.mjs';

export class Indicadores {
  constructor(v) { this.v = v; this.n = v.length; this.cache = new Map(); }
  get(tipo, n) {
    n = Math.max(1, Math.round(n));
    const k = tipo + ':' + n; let a = this.cache.get(k);
    if (!a) { a = CALC[tipo](this.v, n); this.cache.set(k, a); }
    return a;
  }
}

const CALC = {
  sma(v, n) { const o = new Float64Array(v.length).fill(NaN); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i].c; if (i >= n) s -= v[i - n].c; if (i >= n - 1) o[i] = s / n; } return o; },
  ema(v, n) { const o = new Float64Array(v.length), k = 2 / (n + 1); let e = v[0]?.c || 0; for (let i = 0; i < v.length; i++) { e = i ? v[i].c * k + e * (1 - k) : v[i].c; o[i] = e; } return o; },
  std(v, n) { const o = new Float64Array(v.length).fill(NaN); let s = 0, q = 0; for (let i = 0; i < v.length; i++) { const c = v[i].c; s += c; q += c * c; if (i >= n) { const x = v[i - n].c; s -= x; q -= x * x; } if (i >= n - 1) { const m = s / n; o[i] = Math.sqrt(Math.max(0, q / n - m * m)); } } return o; },
  // RSI de Wilder (1978)
  rsi(v, n) { const o = new Float64Array(v.length).fill(NaN); let g = 0, p = 0; for (let i = 1; i < v.length; i++) { const d = v[i].c - v[i - 1].c, up = Math.max(0, d), dn = Math.max(0, -d); if (i <= n) { g += up / n; p += dn / n; } else { g = (g * (n - 1) + up) / n; p = (p * (n - 1) + dn) / n; } if (i >= n) o[i] = p === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / p); } return o; },
  // ATR de Wilder: amplitude média verdadeira
  atr(v, n) { const o = new Float64Array(v.length).fill(NaN); let a = 0; for (let i = 0; i < v.length; i++) { const x = v[i], pc = i ? v[i - 1].c : x.c, tr = Math.max((x.a ?? x.c) - (x.b ?? x.c), Math.abs((x.a ?? x.c) - pc), Math.abs((x.b ?? x.c) - pc)); a = i < n ? a + tr / n : (a * (n - 1) + tr) / n; if (i >= n - 1) o[i] = a; } return o; },
  // máxima das n velas ANTERIORES (rompimento de Donchian)
  max(v, n) { const o = new Float64Array(v.length).fill(NaN), dq = []; for (let i = 0; i < v.length; i++) { if (i >= n) o[i] = v[dq[0]].a ?? v[dq[0]].c; while (dq.length && (v[dq.at(-1)].a ?? v[dq.at(-1)].c) <= (v[i].a ?? v[i].c)) dq.pop(); dq.push(i); if (dq[0] <= i - n) dq.shift(); } return o; },
  min(v, n) { const o = new Float64Array(v.length).fill(NaN), dq = []; for (let i = 0; i < v.length; i++) { if (i >= n) o[i] = v[dq[0]].b ?? v[dq[0]].c; while (dq.length && (v[dq.at(-1)].b ?? v[dq.at(-1)].c) >= (v[i].b ?? v[i].c)) dq.pop(); dq.push(i); if (dq[0] <= i - n) dq.shift(); } return o; },
  ret(v, n) { const o = new Float64Array(v.length).fill(NaN); for (let i = n; i < v.length; i++) o[i] = v[i].c / v[i - n].c - 1; return o; },
};

// Contexto de mercado em cada vela: é o que o "cérebro" de cada operador usa para aprender
// em que situações as suas entradas costumam dar certo ou errado (meta-labeling, López de Prado 2018).
export const CARACTERISTICAS = [
  { id: 'vies', nome: 'base' },
  { id: 'rsi', nome: 'RSI alto (mercado esticado para cima)' },
  { id: 'z', nome: 'preço acima da média de 1 h' },
  { id: 'tend', nome: 'tendência de alta (média 30 min > 4 h)' },
  { id: 'vol', nome: 'volatilidade acima do normal' },
  { id: 'humor', nome: 'notícias otimistas' },
  { id: 'hs', nome: 'horário (madrugada × tarde, UTC)' },
  { id: 'hc', nome: 'horário (manhã × noite, UTC)' },
  { id: 'mom', nome: 'alta forte na última hora' },
  { id: 'ev', nome: 'evento forte no calendário' },
  // inteligência de 6 meses (inteligencia.mjs): estimados com dados anteriores ao backtest
  { id: 'saz', nome: 'horário que costuma subir no semestre' },
  { id: 'faixa', nome: 'preço perto da máxima de 6 meses' },
  { id: 'lider', nome: 'a moeda que costuma puxar subiu na última hora' },
];
const Z0 = [0, 0, 0];
export function caracteristicas(ind, i) {
  const v = ind.v, x = v[i], c = x.c;
  const rsi = ind.get('rsi', 14)[i], m60 = ind.get('sma', 60)[i], d60 = ind.get('std', 60)[i];
  const m30 = ind.get('sma', 30)[i], m240 = ind.get('sma', 240)[i], a14 = ind.get('atr', 14)[i], a240 = ind.get('atr', 240)[i];
  const r60 = ind.get('ret', 60)[i], h = new Date(x.t).getUTCHours() + new Date(x.t).getUTCMinutes() / 60;
  const ok = n => Number.isFinite(n);
  return [
    1,
    ok(rsi) ? (rsi - 50) / 50 : 0,
    ok(d60) && d60 > 0 ? lim((c - m60) / d60 / 3) : 0,
    ok(m240) && m240 > 0 ? lim((m30 / m240 - 1) * 60) : 0,
    ok(a14) && ok(a240) && a240 > 0 && a14 > 0 ? lim(Math.log(a14 / a240)) : 0,
    lim(x.hu || 0),
    Math.sin(h / 24 * 2 * Math.PI),
    Math.cos(h / 24 * 2 * Math.PI),
    ok(r60) ? lim(r60 * 50) : 0,
    x.e ? 1 : 0,
    lim((x.z || Z0)[0]), lim((x.z || Z0)[1]), lim((x.z || Z0)[2]),
  ];
}
