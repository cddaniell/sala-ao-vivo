// Notícias: RSS de cripto, ouro e economia. Cada manchete ganha nota de −1 a +1 (palavras-chave ou IA Gemini)
// e forma o "humor" de cada mercado (Tetlock 2007: notícias pessimistas antecipam queda).
import { CFG, MOEDAS, NOME_MOEDA, ANDARES } from './config.mjs';
import { S, diario, emitir } from './estado.mjs';
import { pegar, log, clamp, r2, limparXML } from './util.mjs';

const FEEDS = [
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
  // primeira mão: redações especializadas e o próprio Fed
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['The Block', 'https://www.theblock.co/rss.xml'],
  ['Bitcoin Magazine', 'https://bitcoinmagazine.com/.rss/full/'],
  ['Federal Reserve', 'https://www.federalreserve.gov/feeds/press_all.xml'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=bitcoin+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=ethereum+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=(Federal+Reserve+OR+inflation+OR+%22interest+rates%22)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=crypto+(SEC+OR+regulation+OR+ETF+OR+hack)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=(gold+price+OR+XAUUSD+OR+bullion)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=solana+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=dogecoin+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=(BNB+OR+%22BNB+Chain%22+OR+Binance)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias BR', 'https://news.google.com/rss/search?q=bitcoin+OR+criptomoedas+when:1d&hl=pt-BR&gl=BR&ceid=BR:pt-419'],
];
export const TEMAS = {
  XAU: /\b(gold|xau|xauusd|bullion|precious metals?|ouro)\b/i,
  BTC: /\b(bitcoin|btc)\b/i,
  ETH: /\b(ethereum|ether|eth)\b/i,
  SOL: /\b(solana)\b|\$SOL\b|\bSOL (price|token|etf)\b/i,
  DOGE: /\b(dogecoin|doge)\b/i,
  BNB: /\b(bnb|bnb chain|binance coin|binance)\b/i,
  MACRO: /\b(fed|federal reserve|powell|interest rates?|rate (cut|hike)|inflation|cpi|jobs report|payrolls|tariffs?|recession|treasury|yields?|dollar|juros|inflação|copom|sec|regulat\w*|etf|lawsuit|congress|stablecoin)\b/i,
};
const POS = /\b(surge[sd]?|soar(s|ed)?|rall(y|ies|ied)|gains?|jump(s|ed)?|ris(e|es|ing)|record|bullish|approv(e|es|ed|al)|inflows?|adopt\w*|rebound\w*|recover\w*|beats?|upgrade[sd]?|all-time high|breakout|buy(ing|s)?|accumulat\w*|cut rates?|rate cut|easing|sobe|alta|dispara|recorde|aprova\w*)\b/gi;
const NEG = /\b(plunge[sd]?|crash\w*|fall(s|ing)?|fell|drops?|dropped|slump\w*|bearish|outflows?|hack\w*|exploit\w*|lawsuit|bans?|banned|sell-?off|fears?|liquidat\w*|declin\w*|tumbl\w*|sink(s|ing)?|sank|warn\w*|fraud|probe|worst|exits?|reject\w*|delay\w*|lows?|losses|rate hike|hawkish|recession|cai|queda|despenca|derrete|baixa|golpe)\b/gi;
function humorPalavras(t) {
  // casos em que a palavra engana: entrada em corretora = gente querendo vender; saída = guardando
  t = t.replace(/exchange (net )?inflows?/gi, 'sell-off').replace(/exchange (net )?outflows?/gi, 'accumulation')
       .replace(/(fall|drop|ease|cool)\w* (in |of )?inflation/gi, 'easing').replace(/inflation (fall|drop|eas|cool)\w*/gi, 'easing');
  const p = (t.match(POS) || []).length, n = (t.match(NEG) || []).length;
  return p + n ? clamp((p - n) / (p + n), [-1, 1]) * Math.min(1, (p + n) / 2) : 0;
}
function lerRSS(xml, fonteNome) {
  const itens = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
    const x = m[0], tag = n => limparXML((x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1]);
    let titulo = tag('title'); const link = tag('link'), data = new Date(tag('pubDate'));
    const fonte = tag('source') || fonteNome;
    if (fonteNome.startsWith('Google')) titulo = titulo.replace(/\s+-\s+[^-]+$/, '');
    if (titulo && !isNaN(data)) itens.push({ titulo, link: link.startsWith('https://') ? link : '', t: data.toISOString(), fonte });
  }
  return itens;
}
let ultimaIA = 0;
async function notaComIA(novas) {
  if (!CFG.gemini || !novas.length || Date.now() - ultimaIA < CFG.iaMin * 60000) return false;
  ultimaIA = Date.now();
  try {
    const lista = novas.map((n, i) => `${i}. ${n.titulo}`).join('\n');
    const prompt = `Você é analista de cripto e ouro. Para cada manchete, diga o efeito provável no preço de curto prazo: nota de -1 (muito negativo) a 1 (muito positivo), e quais temas afeta: BTC, ETH, XAU (ouro), SOL, DOGE, BNB, MACRO. Responda SÓ JSON: [{"i":0,"nota":0.3,"temas":["BTC"],"resumo":"frase curta em português"}]\n\n${lista}`;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${CFG.geminiModelo}:generateContent?key=${CFG.gemini}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }) });
    if (!r.ok) throw new Error('Gemini ' + r.status);
    const j = await r.json(), arr = JSON.parse(j.candidates[0].content.parts[0].text);
    for (const a of arr) { const n = novas[a.i]; if (!n) continue; n.nota = clamp(+a.nota || 0, [-1, 1]); const t = (a.temas || []).filter(t => TEMAS[t]); if (t.length) n.temas = t; if (a.resumo) n.resumo = String(a.resumo).slice(0, 200); n.ia = true; }
    return true;
  } catch (e) { log('IA de notícias falhou, usando palavras-chave:', e.message); return false; }
}
// o ouro reage mais à economia (juros, dólar, Fed) do que as criptos (Baur e Lucey 2010)
export function humorPara(m) { const w = m === 'XAU' ? 0.5 : 0.35; return clamp((S.humor[m] || 0) * (1 - w) + (S.humor.MACRO || 0) * w, [-1, 1]); }
function recalcularHumor() {
  const agora = Date.now();
  for (const tema of [...MOEDAS, 'MACRO']) {
    let soma = 0, peso = 0;
    for (const n of S.noticias) {
      if (!n.temas.includes(tema)) continue;
      const horas = (agora - new Date(n.t)) / 3600e3; if (horas > 12) continue;
      const w = Math.exp(-horas / 3); soma += n.nota * w; peso += w;
    }
    S.humor[tema] = peso ? r2(clamp(soma / Math.max(peso, 1.5), [-1, 1])) : 0;
  }
}
const SIM = [['Bitcoin surges as ETF inflows hit record', ['BTC']], ['Ethereum falls after major exchange hack', ['ETH']], ['Gold rallies as Fed signals rate cut', ['XAU', 'MACRO']],
  ['Solana network outage sparks sell-off fears', ['SOL']], ['Dogecoin jumps on new adoption deal', ['DOGE']], ['Binance faces new lawsuit, BNB drops', ['BNB']], ['Inflation cools, rate cut bets rise', ['MACRO']], ['Solana ETF approval boosts SOL price', ['SOL']]];
function simularNoticias() {
  const n = SIM[Math.floor(Math.random() * SIM.length)], t = new Date().toISOString();
  return [{ titulo: n[0] + ' #' + Math.floor(Math.random() * 1000), link: '', t, fonte: 'simulação', temas: n[1], nota: r2(humorPalavras(n[0])) }];
}
export async function buscarNoticias() {
  if (CFG.simular) { const novas = simularNoticias(); S.noticias.push(...novas); recalcularHumor(); redacao(novas); emitir('noticias', S.noticias.slice(-30)); return; }
  const vistas = new Set(S.noticias.map(n => n.titulo.toLowerCase()));
  const novas = [];
  await Promise.all(FEEDS.map(async ([nome, url]) => {
    try { for (const n of lerRSS(await pegar(url, 'text'), nome)) {
      const k = n.titulo.toLowerCase(); if (vistas.has(k)) continue; vistas.add(k);
      if (Date.now() - new Date(n.t) > 12 * 3600e3) continue;
      n.temas = Object.keys(TEMAS).filter(t => TEMAS[t].test(n.titulo)); if (!n.temas.length) continue;
      n.nota = r2(humorPalavras(n.titulo)); novas.push(n);
    } } catch (e) { log('Notícias', nome, 'falhou:', e.message); }
  }));
  recalcularHumor();
  if (!novas.length) return;
  await notaComIA(novas.slice(0, 40));
  S.noticias.push(...novas); S.noticias.sort((a, b) => new Date(a.t) - new Date(b.t));
  if (S.noticias.length > 300) S.noticias.splice(0, S.noticias.length - 300);
  recalcularHumor();
  log(`${novas.length} notícias novas. Humor: ${[...MOEDAS, 'MACRO'].map(t => `${t} ${S.humor[t]}`).join(' ')}`);
  redacao(novas);
  emitir('noticias', S.noticias.slice(-30));
}

/* ---------- redação ----------
   Cada repórter lê as manchetes novas dos mercados que cobre, escolhe a mais forte e leva até a sala daquele mercado.
   Quem está na sala sem posição aberta para e vai ver a notícia na TV do lounge (mas volta na hora se a regra mandar entrar). */
const ultimaEntregaSala = {};
function redacao(novas) {
  const agora = Date.now();
  for (const rep of S.reporteres || []) {
    const minhas = novas.filter(n => n.temas.some(t => rep.temas.includes(t)));
    rep.lidas = (rep.lidas || 0) + minhas.length; if (!minhas.length) continue;
    const n = [...minhas].sort((a, b) => Math.abs(b.nota) - Math.abs(a.nota))[0];
    rep.ultimaLida = { titulo: n.titulo, nota: n.nota, t: agora };
    if (Math.abs(n.nota) < 0.3) continue;
    let moedas = n.temas.filter(t => t !== 'MACRO' && rep.temas.includes(t));
    if (!moedas.length) moedas = n.temas.includes('MACRO') ? ['XAU', 'BTC'] : [];
    const sala = moedas.map(m => ANDARES.find(a => a.moeda === m)).find(a => a && agora - (ultimaEntregaSala[a.n] || 0) > 6 * 60000);
    if (!sala) continue;
    ultimaEntregaSala[sala.n] = agora;
    rep.entrega = { sala: sala.n, titulo: n.titulo, nota: n.nota, t: agora, ate: agora + 45000 };
    rep.ultima = { sala: sala.n, titulo: n.titulo, nota: n.nota, t: agora }; rep.enviadas = (rep.enviadas || 0) + 1;
    for (const r of S.robos) if (r.qtd <= 0 && (r.andar === sala.n || r.genoma.moeda === sala.moeda)) { r.noticiaAte = agora + 75000; r.noticiaDet = `${n.titulo.slice(0, 90)} (via ${rep.nome})`; }
    diario(rep.id, `Levei para a ${sala.nome}: "${n.titulo.slice(0, 120)}" (${n.fonte}). Leitura: ${n.nota > 0 ? 'positiva' : 'negativa'} (${n.nota > 0 ? '+' : ''}${n.nota}).`);
    emitir('alerta', { de: rep.id, sala: sala.n, titulo: n.titulo, nota: n.nota });
  }
}
