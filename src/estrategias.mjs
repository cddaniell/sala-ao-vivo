// As 8 famílias de estratégia que os operadores podem usar, com parâmetros, sinal e descrição.
// Sinal: 1 = entrar (comprar), -1 = sair, 0 = nada. Só compra (sem venda a descoberto), como no mercado à vista.
import { clamp, gauss, sorteio, num } from './util.mjs';
import { CFG, NOME_MOEDA, QUAL, custoIdaVoltaPct } from './config.mjs';
const TFS = [1, 15, 60];
import { BASE_FAMILIA } from './biblioteca.mjs';

const fin = Number.isFinite;
const J = 'jan'; // parâmetro de janela (em minutos/velas): limitado pelo estilo do operador

export const FAMILIAS = {
  tendencia: {
    nome: 'Tendência (preço acima da média)',
    params: { janela: { t: J, f: [3, 1440], d: 30 }, gatilho: { f: [0.02, 5], d: 0.3 } },
    sinal(I, i, p, d) { const m = I.get('sma', p.janela)[i], c = I.v[i].c; if (!fin(m)) return 0; const g = Math.max(0.01, p.gatilho * (1 - d)) / 100; return c > m * (1 + g) ? 1 : c < m ? -1 : 0; },
    texto: p => `compra quando o preço passa ${num(p.gatilho, 2)}% acima da média de ${jan(p.janela)} e sai quando volta para baixo dela`,
  },
  reversao: {
    nome: 'Reversão à média (compra na queda)',
    params: { janela: { t: J, f: [3, 1440], d: 60 }, gatilho: { f: [0.05, 5], d: 0.5 } },
    sinal(I, i, p, d) { const m = I.get('sma', p.janela)[i], c = I.v[i].c; if (!fin(m)) return 0; const g = Math.max(0.02, p.gatilho * (1 - d)) / 100; return c < m * (1 - g) ? 1 : c > m ? -1 : 0; },
    texto: p => `compra quando o preço cai ${num(p.gatilho, 2)}% abaixo da média de ${jan(p.janela)} e sai quando volta para cima dela`,
  },
  cruzamento: {
    nome: 'Cruzamento de médias (MACD)',
    params: { rapida: { t: J, f: [3, 240], d: 12 }, lenta: { t: J, f: [10, 1440], d: 60 }, gatilho: { f: [0, 1], d: 0.05 } },
    sinal(I, i, p, d) { const a = I.get('ema', p.rapida)[i], b = I.get('ema', p.lenta)[i]; if (i < p.lenta) return 0; const g = Math.max(0, p.gatilho * (1 - d)) / 100; return a > b * (1 + g) ? 1 : a < b ? -1 : 0; },
    texto: p => `compra quando a média rápida de ${jan(p.rapida)} fica ${num(p.gatilho, 2)}% acima da lenta de ${jan(p.lenta)} e sai quando ela cruza para baixo`,
  },
  rsi: {
    nome: 'RSI de Wilder (sobrevendido)',
    params: { periodo: { t: J, f: [4, 120], d: 14 }, compra: { f: [10, 45], d: 30 }, venda: { f: [50, 90], d: 65 } },
    sinal(I, i, p, d) { const r = I.get('rsi', p.periodo)[i]; if (!fin(r)) return 0; return r < p.compra + d * 8 ? 1 : r > p.venda ? -1 : 0; },
    texto: p => `compra quando o RSI de ${jan(p.periodo)} cai abaixo de ${num(p.compra, 0)} e sai acima de ${num(p.venda, 0)}`,
  },
  bollinger: {
    nome: 'Bandas de Bollinger',
    params: { janela: { t: J, f: [10, 1440], d: 60 }, k: { f: [0.8, 3.5], d: 2 } },
    sinal(I, i, p, d) { const m = I.get('sma', p.janela)[i], s = I.get('std', p.janela)[i], c = I.v[i].c; if (!fin(m) || !fin(s)) return 0; return c < m - s * p.k * (1 - d * 0.5) ? 1 : c > m ? -1 : 0; },
    texto: p => `compra quando o preço fura a banda de ${num(p.k, 1)} desvios abaixo da média de ${jan(p.janela)} e sai na média`,
  },
  donchian: {
    nome: 'Rompimento de Donchian (Tartarugas)',
    params: { entrada: { t: J, f: [5, 1440], d: 60 }, saida: { t: J, f: [3, 720], d: 30 } },
    sinal(I, i, p) { const hi = I.get('max', p.entrada)[i], lo = I.get('min', p.saida)[i], c = I.v[i].c; if (!fin(hi) || !fin(lo)) return 0; return c > hi ? 1 : c < lo ? -1 : 0; },
    texto: p => `compra quando o preço rompe a máxima dos últimos ${jan(p.entrada)} e sai se perder a mínima dos últimos ${jan(p.saida)}`,
  },
  momentum: {
    nome: 'Momentum de série temporal',
    params: { janela: { t: J, f: [10, 1440], d: 60 }, limiar: { f: [0, 3], d: 0.3 } },
    sinal(I, i, p, d) { const r = I.get('ret', p.janela)[i]; if (!fin(r)) return 0; return r > Math.max(0, p.limiar * (1 - d)) / 100 ? 1 : r < 0 ? -1 : 0; },
    texto: p => `compra quando o preço subiu mais de ${num(p.limiar, 2)}% nos últimos ${jan(p.janela)} e sai quando o saldo do período fica negativo`,
  },
  keltner: {
    nome: 'Canal de Keltner (rompimento de volatilidade)',
    params: { janela: { t: J, f: [5, 720], d: 20 }, mult: { f: [0.3, 3], d: 1 } },
    sinal(I, i, p, d) { const m = I.get('ema', p.janela)[i], a = I.get('atr', p.janela)[i], c = I.v[i].c; if (!fin(a) || i < p.janela) return 0; return c > m + a * p.mult * (1 - d * 0.5) ? 1 : c < m ? -1 : 0; },
    texto: p => `compra quando o preço passa ${num(p.mult, 1)} ATR acima da média de ${jan(p.janela)} e sai quando volta para baixo da média`,
  },
  // Túnel de Vegas (duas EMAs formam um "túnel"): compra com o preço acima do túnel e o túnel subindo; sai quando o preço perde a EMA lenta.
  // Método público muito usado em ouro (XAUUSD), presente no robô-modelo estudado. Só compra (à vista).
  vegas: {
    nome: 'Túnel de Vegas (duas EMAs)',
    params: { rapida: { t: J, f: [20, 400], d: 144 }, lenta: { t: J, f: [40, 900], d: 169 } },
    sinal(I, i, p, d) { const a = I.get('ema', p.rapida)[i], b = I.get('ema', p.lenta)[i], bk = I.get('ema', p.lenta)[i - Math.max(2, Math.round(p.lenta / 8))], c = I.v[i].c;
      if (i < p.lenta || !fin(a) || !fin(b) || !fin(bk)) return 0; const subindo = b > bk; const folga = 1 + d * 0.1;
      return c > a * folga && c > b && a > b && subindo ? 1 : c < b ? -1 : 0; },
    texto: p => `compra quando o preço fica acima do túnel das EMAs de ${jan(p.rapida)} e ${jan(p.lenta)} com o túnel subindo, e sai quando perde a EMA lenta`,
  },
  // Supertrend (banda de ATR que vira de lado): acompanha a tendência e inverte quando o preço fecha do outro lado da banda.
  // Cobre a família Half Trend / HiLo "escada" do robô-modelo. Estado calculado uma vez por série e guardado em cache.
  supertrend: {
    nome: 'Supertrend (banda de ATR que acompanha a tendência)',
    params: { periodo: { t: J, f: [5, 200], d: 10 }, mult: { f: [1, 6], d: 3 } },
    sinal(I, i, p, d) { const st = superTrend(I, p.periodo, p.mult * (1 - d * 0.1)); const dir = st[i]; if (!dir) return 0; return dir > 0 && st[i - 1] <= 0 ? 1 : dir < 0 ? -1 : (dir > 0 ? 0 : 0); },
    texto: p => `compra quando o Supertrend (ATR de ${jan(p.periodo)}, ${num(p.mult, 1)}×) vira para cima e sai quando ele vira para baixo`,
  },
  // Varredura de liquidez (stop-hunt institucional): o preço fura a mínima das últimas velas (tira os stops embaixo) e FECHA de volta acima dela,
  // sinal de que os grandes compraram na ponta vendedora. Compra na recuperação; sai quando perde a mínima recente. Conceito público de "smart money".
  liquidez: {
    nome: 'Varredura de liquidez (stop-hunt institucional)',
    params: { janela: { t: J, f: [10, 720], d: 60 }, saida: { t: J, f: [5, 360], d: 20 } },
    sinal(I, i, p, d) { const lo = I.get('min', p.janela)[i], loS = I.get('min', p.saida)[i], x = I.v[i], c = x.c; if (!fin(lo)) return 0;
      const furou = (x.b ?? c) < lo * (1 - d * 0.02), voltou = c > lo;          // pavio abaixo da mínima anterior e fechamento de volta acima
      if (furou && voltou) return 1; if (fin(loS) && c < loS) return -1; return 0; },
    texto: p => `compra quando o preço fura a mínima dos últimos ${jan(p.janela)} (varre a liquidez) e fecha de volta acima dela, e sai se perder a mínima dos últimos ${jan(p.saida)}`,
  },
};

// Supertrend: recorrência padrão (Olson). dir = +1 tendência de alta, -1 de baixa. Guardado em cache por (período, múltiplo).
function superTrend(I, periodo, mult) {
  const key = `st:${periodo}:${Math.round(mult * 100)}`; let a = I.cache.get(key); if (a) return a;
  const v = I.v, atr = I.get('atr', periodo), n = v.length, dir = new Int8Array(n);
  let fUp = NaN, fLow = NaN, d = 1;
  for (let i = 0; i < n; i++) {
    if (!fin(atr[i])) { dir[i] = 0; continue; }
    const hl2 = ((v[i].a ?? v[i].c) + (v[i].b ?? v[i].c)) / 2, bUp = hl2 + mult * atr[i], bLow = hl2 - mult * atr[i], c = v[i].c, cp = v[i - 1]?.c ?? c;
    const pUp = fin(fUp) ? fUp : bUp, pLow = fin(fLow) ? fLow : bLow;             // bandas finais da vela anterior
    fUp = (bUp < pUp || cp > pUp) ? bUp : pUp;                                     // banda de cima só desce (ou reinicia num rompimento)
    fLow = (bLow > pLow || cp < pLow) ? bLow : pLow;                               // banda de baixo só sobe
    d = c > pUp ? 1 : c < pLow ? -1 : d;                                           // fechou acima da banda de cima = alta; abaixo da de baixo = baixa
    dir[i] = d;
  }
  I.cache.set(key, dir); return dir;
}
for (const [k, f] of Object.entries(FAMILIAS)) f.base = BASE_FAMILIA[k] || [];

// O que o operador está olhando agora: quão perto o mercado está do gatilho da regra (texto curto para o balão).
const sinalPct = v => (v >= 0 ? '+' : '−') + num(Math.abs(v), 2) + '%';
const LEITURA = {
  tendencia: (I, i, p) => { const m = I.get('sma', p.janela)[i]; return fin(m) ? `preço ${sinalPct((I.v[i].c / m - 1) * 100)} da média · entra em +${num(p.gatilho, 2)}%` : ''; },
  reversao: (I, i, p) => { const m = I.get('sma', p.janela)[i]; return fin(m) ? `preço ${sinalPct((I.v[i].c / m - 1) * 100)} da média · entra em −${num(p.gatilho, 2)}%` : ''; },
  cruzamento: (I, i, p) => { const a = I.get('ema', p.rapida)[i], b = I.get('ema', p.lenta)[i]; return b ? `médias ${sinalPct((a / b - 1) * 100)} · entra em +${num(p.gatilho, 2)}%` : ''; },
  rsi: (I, i, p) => { const r = I.get('rsi', p.periodo)[i]; return fin(r) ? `RSI ${num(r, 0)} · entra abaixo de ${num(p.compra, 0)}` : ''; },
  bollinger: (I, i, p) => { const m = I.get('sma', p.janela)[i], s = I.get('std', p.janela)[i]; return fin(s) && s > 0 ? `${num((I.v[i].c - m) / s, 1).replace('-', '−')} desvios · entra em −${num(p.k, 1)}` : ''; },
  donchian: (I, i, p) => { const h = I.get('max', p.entrada)[i]; return fin(h) ? `${sinalPct((I.v[i].c / h - 1) * 100)} da máxima · entra ao romper` : ''; },
  momentum: (I, i, p) => { const r = I.get('ret', p.janela)[i]; return fin(r) ? `variação ${sinalPct(r * 100)} · entra em +${num(p.limiar, 2)}%` : ''; },
  keltner: (I, i, p) => { const m = I.get('ema', p.janela)[i], a = I.get('atr', p.janela)[i]; return fin(a) && a > 0 ? `${num((I.v[i].c - m) / a, 1).replace('-', '−')} ATR · entra em +${num(p.mult, 1)}` : ''; },
};
export const leitura = (g, I, i) => { try { return LEITURA[g.estrategia](I, i, g.p); } catch { return ''; } };

function jan(m) { m = Math.round(m); return m >= 120 ? num(m / 60) + ' h' : m + ' min'; }

// Sinal completo: notícias, veto de notícia ruim e pausa no calendário em volta da regra da família.
export function sinal(g, I, i, auditoria) {
  const x = I.v[i], h = x.hu || 0;
  if (h < g.veto) { if(auditoria) auditoria.motivo='humor'; return -1; }                                   // notícia ruim demais: não compra e sai
  const d = clamp(g.noticias * h * 0.25, [-0.5, 0.5]);         // notícia boa deixa o operador mais disposto
  const s = FAMILIAS[g.estrategia].sinal(I, i, g.p, d);
  if (g.pausa >= 0.5 && x.e) { if(auditoria) auditoria.motivo='calendário'; return s === 1 ? 0 : -1; }          // evento forte no calendário: fica de fora
  if (s === 1 && QUAL.filtroTendencia && !tendenciaMaiorOk(I, i)) { if(auditoria) auditoria.motivo='tendência'; return 0; } // só compra a favor da tendência maior
  return s;
}
// Tendência maior: preço acima da média longa e média subindo (comparada com 1/4 da janela atrás).
// Como os robôs só compram, isto evita "comprar faca caindo" em mercado de queda.
export function tendenciaMaiorOk(I, i) {
  const n = Math.max(5, Math.round(QUAL.tendenciaJanela / (I.tf || 1))), m = I.get('ema', n), k = Math.max(2, Math.round(n / 4)); // janela em minutos → em velas do tempo gráfico
  if (i < n || !fin(m[i]) || !fin(m[i - k])) return true;      // sem histórico suficiente: não bloqueia
  return I.v[i].c > m[i] && m[i] > m[i - k];
}

const RISCO = ['alvo', 'stop', 'trail', 'tamanho', 'noticias', 'veto', 'pausa', 'confianca', 'atr', 'rr'];
// faixas de reserva para quem montar limites sem os genes novos (ex.: o Centro de Pesquisa)
const LIM_RISCO = { atr: [0, 4], rr: [1.2, 4], trail: [0, 3], confianca: [0, 0.8] };

// Stop e alvo de uma entrada. Com o gene "atr" ligado (>= 1), o stop acompanha a volatilidade:
// stop = atr × ATR de 15 min (estimado pelo ATR das velas de 1 min × √15) e alvo = rr × stop.
// Com "atr" = 0, vale o stop e o alvo fixos em % (como antes). Referência: Wilder (ATR) e a regra de alvo ≥ 2× o risco.
export function volatilidade15(I, i) {
  const tf = I.tf || 1, a = I.get('atr', tf > 1 ? 14 : 60)[i], c = I.v[i]?.c; // em velas de tf min: ATR × √(15/tf) estima o de 15 min
  return Number.isFinite(a) && c > 0 ? a / c * 100 * Math.sqrt(15 / tf) : null;
}
export function gestaoEntrada(g, I, i) {
  const v = g.atr >= 1 ? volatilidade15(I, i) : null;
  let ge;
  if (!v) ge = { stop: g.stop, alvo: g.alvo, modo: 'fixo' };
  else { const stop = clamp(g.atr * v, [0.08, 8]); ge = { stop, alvo: stop * (g.rr || 2), modo: 'atr', vol: Math.round(v * 1000) / 1000 }; }
  // nenhum alvo ou stop menor do que os custos permitem: alvo pequeno perde mesmo acertando
  const c = custoIdaVoltaPct(), minS = QUAL.stopMinCustos * c, minA = QUAL.alvoMinCustos * c;
  if (ge.stop < minS) { ge.stop = minS; ge.ajustado = true; }
  if (ge.alvo < minA) { ge.alvo = minA; ge.ajustado = true; }
  ge.stop = Math.round(Math.min(ge.stop, 8) * 1000) / 1000; ge.alvo = Math.round(ge.alvo * 1000) / 1000;
  return ge;
}
const faixa = (fam, k, lim) => { const sp = FAMILIAS[fam].params[k]; return sp.t === J ? [Math.max(sp.f[0], lim.jan[0]), Math.min(sp.f[1], lim.jan[1])] : sp.f; };
const arred = (k, v, fam) => FAMILIAS[fam].params[k]?.t === J ? Math.round(v) : Math.round(v * 100) / 100;

// Garante que o genoma respeita a família e os limites do estilo do operador.
export function normalizar(g, lim) {
  const n = { ...g, p: { ...(g.p || {}) } };
  if (!lim.familias.includes(n.estrategia)) n.estrategia = lim.familias[0];
  if (!lim.moedas.includes(n.moeda)) n.moeda = lim.moedas[0];
  const fam = FAMILIAS[n.estrategia];
  for (const k of Object.keys(n.p)) if (!fam.params[k]) delete n.p[k];
  for (const [k, sp] of Object.entries(fam.params)) {
    const fx = faixa(n.estrategia, k, lim);
    n.p[k] = arred(k, clamp(Number.isFinite(+n.p[k]) ? +n.p[k] : sp.d, fx), n.estrategia);
  }
  if (n.estrategia === 'cruzamento' && n.p.lenta < n.p.rapida * 1.5) n.p.lenta = Math.round(clamp(n.p.rapida * 2, faixa('cruzamento', 'lenta', lim)));
  if (n.estrategia === 'cruzamento' && n.p.lenta <= n.p.rapida) n.p.rapida = Math.max(3, Math.round(n.p.lenta / 2));
  if (n.estrategia === 'vegas' && n.p.lenta <= n.p.rapida) n.p.lenta = Math.round(clamp(n.p.rapida * 1.2, faixa('vegas', 'lenta', lim)));
  if (n.estrategia === 'donchian' && n.p.saida > n.p.entrada) n.p.saida = Math.max(3, Math.round(n.p.entrada / 2));
  if (n.estrategia === 'rsi' && n.p.venda <= n.p.compra + 5) n.p.venda = Math.min(90, n.p.compra + 20);
  if (!Number.isFinite(+n.rr)) n.rr = 2;
  n.tf = TFS.includes(+n.tf) ? +n.tf : 1;          // tempo gráfico em minutos (sem o gene = 1 min, como antes)
  n.saiSinal = n.saiSinal === 0 ? 0 : 1;           // 1 = o sinal de saída da regra fecha a posição (como antes)
  for (const k of RISCO) { const fx = lim[k] || LIM_RISCO[k]; n[k] = Math.round(clamp(Number.isFinite(+n[k]) ? +n[k] : fx[0], fx) * 100) / 100; }
  n.pausa = n.pausa >= 0.5 ? 1 : 0;
  n.atr = n.atr < 0.8 ? 0 : Math.max(1, n.atr);   // abaixo de 1 ATR o stop vira ruído: desliga e volta ao stop fixo
  if (n.confianca < 0.3 && lim.confianca[0] < 0.3) n.confianca = 0; // filtro fraco demais não serve para nada
  return n;
}

// Genoma aleatório de uma família (exploração).
export function aleatorio(lim, moeda, familia, base) {
  const fam = FAMILIAS[familia], p = {};
  for (const k of Object.keys(fam.params)) { const [a, b] = faixa(familia, k, lim); p[k] = FAMILIAS[familia].params[k].t === J ? Math.exp(Math.log(a) + Math.random() * (Math.log(b) - Math.log(a))) : a + Math.random() * (b - a); }
  return normalizar({ ...base, moeda, estrategia: familia, p }, lim);
}

export function mutar(g, lim, forca, escolherFamilia) {
  let n = { ...g, p: { ...g.p } };
  for (const k of Object.keys(n.p)) if (Math.random() < 0.5) n.p[k] = n.p[k] * (1 + gauss() * forca);
  for (const k of RISCO) if (Math.random() < 0.35) {
    if (k === 'pausa') { if (Math.random() < 0.25) n.pausa = 1 - n.pausa; }
    else if (k === 'veto') n.veto += gauss() * 0.15;
    else if (k === 'atr') n.atr = n.atr ? (Math.random() < 0.12 ? 0 : n.atr * (1 + gauss() * forca)) : (Math.random() < 0.4 ? 1.2 + Math.random() * 1.8 : 0);
    else if (k === 'confianca' || k === 'trail') n[k] = n[k] ? n[k] * (1 + gauss() * forca) + gauss() * 0.03 : (Math.random() < 0.4 ? (lim[k] || LIM_RISCO[k])[0] + Math.random() * ((lim[k] || LIM_RISCO[k])[1] - (lim[k] || LIM_RISCO[k])[0]) * 0.6 : 0);
    else n[k] = n[k] * (1 + gauss() * forca);
  }
  if (lim.moedas.length > 1 && Math.random() < 0.08) n.moeda = sorteio(lim.moedas);
  if (CFG.tfLivre && Math.random() < 0.06) n.tf = sorteio(TFS);                 // só com TF_LIVRE=1
  if (CFG.saiSinalLivre && Math.random() < 0.06) n.saiSinal = n.saiSinal ? 0 : 1; // só com SAI_SINAL_LIVRE=1
  if (Math.random() < 0.12) { const f = escolherFamilia ? escolherFamilia() : sorteio(lim.familias); if (f !== n.estrategia) n = aleatorio(lim, n.moeda, f, n); }
  return normalizar(n, lim);
}

export function cruzar(a, b, lim) {
  let n;
  if (a.estrategia === b.estrategia) { n = { ...a, p: { ...a.p } }; for (const k of Object.keys(n.p)) if (Math.random() < 0.5) n.p[k] = b.p[k]; }
  else if (lim.familias.includes(b.estrategia) && Math.random() < 0.5) n = { ...a, estrategia: b.estrategia, p: { ...b.p } };
  else n = { ...a, p: { ...a.p } };
  for (const k of RISCO) if (Math.random() < 0.3) n[k] = b[k];
  if (Math.random() < 0.3 && lim.moedas.includes(b.moeda)) n.moeda = b.moeda;
  return normalizar(n, lim);
}

const nomeMercado = m => m === 'XAU' ? 'ouro (XAUUSD)' : m;
export function descreve(g) {
  const f = FAMILIAS[g.estrategia];
  const sa = g.atr >= 1 ? `stop de ${num(g.atr, 1)} ATR de 15 min (acompanha a volatilidade) e alvo de ${num(g.rr, 1)}× o stop` : `alvo de ${num(g.alvo, 2)}% e stop de ${num(g.stop, 2)}%`;
  return `${f.nome} em ${nomeMercado(g.moeda)}${(g.tf || 1) > 1 ? ` (velas de ${g.tf} min)` : ''}: ${f.texto(g.p)}. Usa ${num(g.tamanho)}% do caixa, ${sa}` +
    `${g.trail > 0.01 ? `, com stop móvel de ${num(g.trail, 2)}% abaixo do topo` : ''}. Notícias pesam ${num(g.noticias)}x; com humor abaixo de ${num(g.veto, 2)} não compra.` +
    `${g.confianca > 0.01 ? ` O cérebro só libera a entrada com chance de acerto acima de ${num(g.confianca * 100, 0)}%.` : ''}` +
    `${g.pausa >= 0.5 ? ' Fica de fora em evento forte do calendário.' : ''}` + `${g.saiSinal === 0 ? ' Só sai pelo alvo, stop ou stop móvel (ignora o sinal de saída).' : ''}`;
}

const ROTULO = { janela: 'janela', gatilho: 'gatilho %', rapida: 'média rápida', lenta: 'média lenta', periodo: 'período', compra: 'RSI de compra', venda: 'RSI de venda', k: 'desvios da banda', entrada: 'canal de entrada', saida: 'canal de saída', limiar: 'limiar %', mult: 'múltiplo do ATR' };
export function diferencas(a, b) {
  const out = [];
  if (a.estrategia !== b.estrategia) out.push(`estratégia ${FAMILIAS[a.estrategia].nome.split(' (')[0]} → ${FAMILIAS[b.estrategia].nome.split(' (')[0]}`);
  else for (const k of Object.keys(b.p)) if (a.p[k] !== b.p[k]) out.push(`${ROTULO[k] || k} ${FAMILIAS[b.estrategia].params[k]?.t === J ? jan(a.p[k]) : num(a.p[k], 2)} → ${FAMILIAS[b.estrategia].params[k]?.t === J ? jan(b.p[k]) : num(b.p[k], 2)}`);
  if (a.moeda !== b.moeda) out.push(`mercado ${NOME_MOEDA[a.moeda]} → ${NOME_MOEDA[b.moeda]}`);
  const nome = { alvo: 'alvo', stop: 'stop', trail: 'stop móvel', tamanho: 'tamanho', noticias: 'peso das notícias', veto: 'limite de notícia ruim', pausa: 'pausa no calendário', confianca: 'confiança mínima', atr: 'stop por ATR', rr: 'alvo ÷ stop', tf: 'tempo gráfico (min)', saiSinal: 'saída por sinal' };
  const vv = (k, x) => k === 'saiSinal' ? (x === 0 ? 'não' : 'sim') : k === 'tf' ? String(x || 1) : k === 'pausa' ? (x ? 'sim' : 'não') : k === 'atr' ? (x >= 1 ? num(x, 1) + ' ATR' : 'desligado') : num(x ?? 0, 2);
  for (const k of Object.keys(nome)) if ((a[k] ?? (k === 'tf' || k === 'saiSinal' ? 1 : 0)) !== (b[k] ?? (k === 'tf' || k === 'saiSinal' ? 1 : 0))) out.push(`${nome[k]} ${vv(k, a[k])} → ${vv(k, b[k])}`);
  return out.join(', ');
}

// Converte o genoma da versão antiga ({tipo, janela, gatilho...}) sem perder o que foi aprendido.
export function migrarGenoma(g) {
  if (g.estrategia) return g;
  return { moeda: g.moeda, estrategia: g.tipo === 'reversao' ? 'reversao' : 'tendencia', p: { janela: g.janela, gatilho: g.gatilho },
    alvo: g.alvo, stop: g.stop, trail: 0, tamanho: g.tamanho, noticias: g.noticias, veto: g.veto, pausa: g.pausa || 0, confianca: 0 };
}
export const chaveGenoma = g => g.moeda + g.estrategia + Object.values(g.p).map(v => Math.round(v * 10)).join('.') + Math.round(g.alvo * 20) + Math.round(g.stop * 20) + (g.atr >= 1 ? 'a' + Math.round(g.atr * 10) + 'r' + Math.round((g.rr || 2) * 10) : '') + ((g.tf || 1) > 1 ? 't' + g.tf : '') + (g.saiSinal === 0 ? 'x' : '');
