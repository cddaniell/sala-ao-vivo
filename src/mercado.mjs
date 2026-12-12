// Preços ao vivo da Coinbase (WebSocket + consulta de reserva) e velas de 1 minuto com abertura, máxima, mínima e fechamento.
// O que a Coinbase não tiver vem dos dados públicos da Binance (consulta a cada 5 s).
// Com SIMULAR=1 os preços são simulados (passeio aleatório), para testar sem internet.
import { CFG, MOEDAS, PRODUTO, BINANCE } from './config.mjs';
import { S } from './estado.mjs';
import { pegar, log } from './util.mjs';
import { humorPara } from './noticias.mjs';
import { eventoForte } from './calendario.mjs';
import { marcarVela } from './inteligencia.mjs';

export const P = Object.fromEntries(MOEDAS.map(m => [m, 0]));
export const tickMoeda = Object.fromEntries(MOEDAS.map(m => [m, 0]));
const naCoinbase = new Set(MOEDAS); // moedas que a Coinbase negocia (as outras vão para a Binance)
const BINANCE_URLS = ['https://data-api.binance.vision', 'https://api.binance.com'];
async function binance(caminho) {
  let erro; for (const u of BINANCE_URLS) { try { return await pegar(u + caminho); } catch (e) { erro = e; } } throw erro;
}
export const origens = {};
export const fonte = { nome: '—', ultimoTick: 0 };
const DE_PRODUTO = Object.fromEntries(Object.entries(PRODUTO).map(([m, p]) => [p, m]));

export function registrarPreco(m, p, t = Date.now(), origem = "local") {
  if (!Number.isFinite(p) || !(p > 0) || !S?.velas[m] || !Number.isFinite(t) || t < tickMoeda[m]) return;
  origens[m]=origem;
  P[m] = p; fonte.ultimoTick = tickMoeda[m] = t;
  const v = S.velas[m], min = Math.floor(t / 60000) * 60000, hu = Math.round(humorPara(m) * 100) / 100, e = eventoForte(t) ? 1 : 0;
  const u = v.at(-1);
  if (!u || u.t < min) { const nv = { t: min, o: p, a: p, b: p, c: p, hu, e }; marcarVela(m, nv); v.push(nv); if (v.length > CFG.velasGuardadas) v.splice(0, v.length - CFG.velasGuardadas); }
  else { u.c = p; if (p > u.a) u.a = p; if (p < u.b) u.b = p; u.hu = hu; if (e) u.e = 1; }
}

const juntar = (m, novas) => { const ult = S.velas[m].at(-1)?.t || 0; S.velas[m].push(...novas.filter(x => x.t > ult)); if (S.velas[m].length) P[m] = S.velas[m].at(-1).c; };
// histórico das últimas 5 h em velas de 1 min, para não começar do zero
export async function aquecer() {
  if (CFG.simular) return simularHistorico();
  await Promise.all(MOEDAS.map(async m => {
    try {
      const d = await pegar(`https://api.exchange.coinbase.com/products/${PRODUTO[m]}/candles?granularity=60`);
      if (!Array.isArray(d)) throw new Error('resposta inesperada');
      juntar(m, d.map(x => ({ t: x[0] * 1000, b: +x[1], a: +x[2], o: +x[3], c: +x[4], hu: 0 })).sort((a, b) => a.t - b.t));
    } catch (e) {
      naCoinbase.delete(m);
      try {
        const d = await binance(`/api/v3/klines?symbol=${BINANCE[m]}&interval=1m&limit=600`);
        juntar(m, d.map(x => ({ t: x[0], o: +x[1], a: +x[2], b: +x[3], c: +x[4], hu: 0 })));
        log(`${m}: sem Coinbase, usando Binance.`);
      } catch (e2) { log('Histórico', m, 'falhou:', e2.message); }
    }
  }));
}

// Memória longa: completa o histórico de velas de 1 min até CFG.velasGuardadas (7 dias), inclusive os buracos
// de quando o servidor ficou desligado. Roda em segundo plano ao ligar e a cada 6 h, sem atrapalhar o ao vivo.
const espera = ms => new Promise(r => setTimeout(r, ms));
function mesclar(m, novas) {
  if (!novas.length) return 0;
  const mapa = new Map(S.velas[m].map(v => [v.t, v]));
  let n = 0; for (const v of novas) if (!mapa.has(v.t)) { mapa.set(v.t, v); n++; }
  const lista = [...mapa.values()].sort((a, b) => a.t - b.t);
  S.velas[m] = lista.slice(-CFG.velasGuardadas);
  return n;
}
function buracos(m, agora) {
  const v = S.velas[m], ini = Math.floor(agora / 60000) * 60000 - CFG.velasGuardadas * 60000, out = [];
  const primeiro = v.find(x => x.t >= ini)?.t;
  if (primeiro == null) return [[ini, agora]];
  if (primeiro - ini > 5 * 60000) out.push([ini, primeiro - 60000]);
  for (let i = 1; i < v.length; i++) if (v[i].t >= ini && v[i].t - v[i - 1].t > 5 * 60000) out.push([v[i - 1].t + 60000, v[i].t - 60000]);
  return out;
}
let completando = false;
export async function completarHistorico() {
  if (CFG.simular || completando) return; completando = true;
  const t0 = Date.now(); let total = 0;
  try {
    for (const m of MOEDAS) {
      let novas = 0;
      for (const [a, b] of buracos(m, Date.now())) {
        for (let fim = b; fim > a; fim -= 300 * 60000) {
          const ini = Math.max(a, fim - 299 * 60000);
          try {
            let lote;
            if (naCoinbase.has(m)) {
              const d = await pegar(`https://api.exchange.coinbase.com/products/${PRODUTO[m]}/candles?granularity=60&start=${new Date(ini).toISOString()}&end=${new Date(fim).toISOString()}`);
              lote = Array.isArray(d) ? d.map(x => ({ t: x[0] * 1000, b: +x[1], a: +x[2], o: +x[3], c: +x[4], hu: 0 })) : [];
            } else {
              const d = await binance(`/api/v3/klines?symbol=${BINANCE[m]}&interval=1m&startTime=${ini}&endTime=${fim}&limit=300`);
              lote = d.map(x => ({ t: x[0], o: +x[1], a: +x[2], b: +x[3], c: +x[4], hu: 0 }));
            }
            novas += mesclar(m, lote);
          } catch (e) { log(`Histórico longo ${m}: ${e.message}`); await espera(2000); }
          await espera(150); // respeita o limite de consultas das corretoras
        }
      }
      if (novas) log(`Memória longa ${m}: +${novas} velas (agora ${S.velas[m].length}, ~${(S.velas[m].length / 1440).toFixed(1)} dias).`);
      total += novas;
    }
    if (total) log(`Memória longa completa em ${Math.round((Date.now() - t0) / 1000)} s.`);
  } finally { completando = false; }
}

export function conectar() {
  if (CFG.simular) return simularAoVivo();
  // Binance por consulta, para as moedas fora da Coinbase
  setInterval(async () => {
    for (const m of MOEDAS) if (!naCoinbase.has(m)) try { registrarPreco(m, +(await binance(`/api/v3/ticker/price?symbol=${BINANCE[m]}`)).price, Date.now(), "Binance REST"); } catch {}
  }, 5000);
  abrirWS();
  // reserva: se uma moeda da Coinbase ficar muda por 30 s, consulta por REST (o PAXG negocia menos)
  setInterval(async () => {
    for (const m of naCoinbase) if (Date.now() - tickMoeda[m] > 30000) try {
      registrarPreco(m, +(await pegar(`https://api.exchange.coinbase.com/products/${PRODUTO[m]}/ticker`)).price, Date.now(), "Coinbase REST");
      if (Date.now() - fonte.ultimoTick > 30000) fonte.nome = 'Coinbase (consulta)';
    } catch {}
  }, 15000);
}
function abrirWS() {
  let ws;
  try { ws = new WebSocket('wss://ws-feed.exchange.coinbase.com'); } catch (e) { log('WebSocket indisponível:', e.message); return setTimeout(abrirWS, 10000); }
  ws.onopen = () => { fonte.nome = 'Coinbase ao vivo'; log('Conectado à Coinbase.'); ws.send(JSON.stringify({ type: 'subscribe', product_ids: [...naCoinbase].map(m => PRODUTO[m]), channels: ['ticker'] })); };
  ws.onmessage = ev => { try { const d = JSON.parse(ev.data); if (d.type === 'ticker') registrarPreco(DE_PRODUTO[d.product_id], +d.price, Date.now(), "Coinbase WS"); else if (d.type === 'error') log('Coinbase:', d.message, d.reason || ''); } catch {} };
  ws.onclose = () => { fonte.nome = 'reconectando'; log('Coinbase caiu, reconectando em 5 s.'); setTimeout(abrirWS, 5000); };
  ws.onerror = () => { try { ws.close(); } catch {} };
}

/* ---------- modo simulado ---------- */
const BASE = { BTC: 97000, ETH: 3600, XAU: 2650, SOL: 210, DOGE: 0.38, BNB: 690 }, VOL = { BTC: 0.0012, ETH: 0.0016, XAU: 0.0004, SOL: 0.002, DOGE: 0.0025, BNB: 0.0014 };
const passo = (m, p, f = 1) => p * Math.exp(((Math.random() - 0.5) * 2 * VOL[m] + Math.sin(Date.now() / 3.6e6 + m.length) * VOL[m] * 0.05) * f);
function simularHistorico() {
  for (const m of MOEDAS) {
    if (S.velas[m].length >= 300) { P[m] = S.velas[m].at(-1).c; continue; }
    let p = BASE[m]; const agora = Math.floor(Date.now() / 60000) * 60000;
    for (let i = 600; i > 0; i--) { const o = p; p = passo(m, p); S.velas[m].push({ t: agora - i * 60000, o, a: Math.max(o, p) * (1 + Math.random() * VOL[m] / 3), b: Math.min(o, p) * (1 - Math.random() * VOL[m] / 3), c: p, hu: 0 }); }
    P[m] = p;
  }
}
function simularAoVivo() {
  fonte.nome = 'simulação';
  setInterval(() => { for (const m of MOEDAS) registrarPreco(m, passo(m, P[m] || BASE[m], 0.18)); }, 1000);
}
