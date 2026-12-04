// Sala dos Robôs Traders — AO VIVO
// Roda sem parar: recebe o preço da Coinbase a cada segundo, lê notícias,
// os robôs decidem na hora e estudam para melhorar as próprias regras.
// Dinheiro FICTÍCIO (paper trading). Nenhuma ordem vai para corretora.
// Requer Node.js 22 ou mais novo. Sem dependências: só rodar `node servidor.mjs`.

import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CFG = {
  porta: +process.env.PORTA || 3000,
  arquivo: path.join(DIR, 'dados', 'estado.json'),
  inicial: 1000,            // US$ fictícios por robô
  taxa: 0.001,              // 0,1% por operação
  decisaoSeg: 2,            // robôs avaliam o mercado a cada 2 s
  esperaEntreOps: 60,       // cada robô espera 60 s entre uma operação e outra
  noticiasMin: 3,           // busca notícias a cada 3 min
  estudoMin: 60,            // estudo a cada 60 min
  tentativas: 40,           // variações testadas por robô em cada estudo
  minimoVelasEstudo: 300,   // precisa de 300 velas de 1 min para estudar
  gemini: process.env.GEMINI_API_KEY || '',
  geminiModelo: process.env.GEMINI_MODELO || 'gemini-2.5-flash-lite',
  iaMin: +process.env.IA_MINUTOS || 30, // a IA lê as notícias no máximo a cada 30 min (cabe no plano grátis)
};
const MOEDAS = ['BTC', 'ETH', 'XAU'];
// XAU = ouro. Usamos o PAXG da Coinbase, uma moeda lastreada em 1 onça de ouro físico, que acompanha o XAUUSD.
const PRODUTO = { BTC: 'BTC-USD', ETH: 'ETH-USD', XAU: 'PAXG-USD' };
const NOME_MOEDA = { BTC: 'BTC', ETH: 'ETH', XAU: 'ouro' };

/* ======================= andares e robôs ======================= */
const ANDARES = [
  { n: 1, id: 'btc', nome: 'Mesa Bitcoin', moeda: 'BTC' },
  { n: 2, id: 'eth', nome: 'Mesa Ethereum', moeda: 'ETH' },
  { n: 3, id: 'ouro', nome: 'Mesa do Ouro', moeda: 'XAU' },
  { n: 4, id: 'lab', nome: 'Laboratório', moeda: null },
];
// Limites de cada estilo. janela em minutos. noticias = peso do humor das notícias.
// veto = abaixo desse humor não compra e vende. pausa = 1 fica de fora em evento forte do calendário econômico.
const ESTILOS = {
  tendencia: { tipo: ['tendencia'], janela: [5, 240], gatilho: [0.03, 2], alvo: [0.2, 6], stop: [0.15, 4], tamanho: [10, 50], noticias: [0, 2], veto: [-1, -0.1], pausa: [0, 1] },
  reversao: { tipo: ['reversao'], janela: [10, 480], gatilho: [0.1, 5], alvo: [0.2, 6], stop: [0.3, 6], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1] },
  lento: { tipo: ['tendencia', 'reversao'], janela: [120, 1440], gatilho: [0.2, 4], alvo: [0.8, 12], stop: [0.6, 8], tamanho: [15, 40], noticias: [0, 1.5], veto: [-1, -0.2], pausa: [0, 1] },
  defesa: { tipo: ['tendencia', 'reversao'], janela: [30, 720], gatilho: [0.1, 3], alvo: [0.2, 3], stop: [0.15, 1.2], tamanho: [5, 20], noticias: [0.5, 2], veto: [-0.5, 0.2], pausa: [1, 1] },
  scalper: { tipo: ['tendencia', 'reversao'], janela: [3, 60], gatilho: [0.02, 0.8], alvo: [0.1, 1.5], stop: [0.08, 1], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1] },
  livre: { tipo: ['tendencia', 'reversao'], janela: [3, 1440], gatilho: [0.02, 5], alvo: [0.1, 10], stop: [0.08, 8], tamanho: [10, 50], noticias: [0, 2], veto: [-1, 0.2], pausa: [0, 1] },
};
const G = (moeda, tipo, janela, gatilho, alvo, stop, tamanho, noticias, veto, pausa = 0) => ({ moeda, tipo, janela, gatilho, alvo, stop, tamanho, noticias, veto, pausa });
const ROBOS = [
  // Andar 1 — Bitcoin
  { id: 'turbo', nome: 'Turbo', cor: '#ff8a1f', andar: 1, estilo: 'tendencia', perfil: 'Segue a tendência', temas: ['BTC'], gen: G('BTC', 'tendencia', 30, 0.3, 1.5, 0.8, 30, 0.8, -0.5) },
  { id: 'zen', nome: 'Zen', cor: '#3ee6c4', andar: 1, estilo: 'lento', perfil: 'Paciente, pensa no longo prazo', temas: ['BTC', 'MACRO'], gen: G('BTC', 'reversao', 240, 1, 3, 3, 20, 0.5, -0.6) },
  { id: 'escudo', nome: 'Escudo', cor: '#ff5d73', andar: 1, estilo: 'defesa', perfil: 'Gestor de risco, foge de notícia ruim e de evento forte', temas: ['MACRO', 'BTC'], gen: G('BTC', 'tendencia', 120, 0.5, 1, 0.6, 15, 1.5, -0.1, 1) },
  { id: 'pulso', nome: 'Pulso', cor: '#ff4fd8', andar: 1, estilo: 'scalper', perfil: 'Scalper: entra e sai rápido', temas: ['BTC'], gen: G('BTC', 'tendencia', 6, 0.08, 0.35, 0.25, 25, 1, -0.4) },
  // Andar 2 — Ethereum
  { id: 'faisca', nome: 'Faísca', cor: '#ffd23f', andar: 2, estilo: 'reversao', perfil: 'Caça quedas do Ethereum', temas: ['ETH'], gen: G('ETH', 'reversao', 60, 0.8, 1.2, 1.5, 25, 1, -0.4) },
  { id: 'rocha', nome: 'Rocha', cor: '#c7d36f', andar: 2, estilo: 'lento', perfil: 'Lento e firme, olha o cenário macro', temas: ['MACRO', 'ETH'], gen: G('ETH', 'tendencia', 480, 0.8, 4, 3, 25, 0.6, -0.6) },
  { id: 'vela', nome: 'Vela', cor: '#9b8cff', andar: 2, estilo: 'scalper', perfil: 'Scalper de Ethereum', temas: ['ETH'], gen: G('ETH', 'reversao', 12, 0.15, 0.4, 0.35, 25, 1, -0.4) },
  { id: 'ancora', nome: 'Âncora', cor: '#4cc9f0', andar: 2, estilo: 'defesa', perfil: 'Protege o caixa, só entra com tudo a favor', temas: ['ETH', 'MACRO'], gen: G('ETH', 'tendencia', 180, 0.6, 1.2, 0.7, 15, 1.5, 0, 1) },
  // Andar 3 — Ouro (XAUUSD)
  { id: 'midas', nome: 'Midas', cor: '#ffcc33', andar: 3, estilo: 'tendencia', perfil: 'Segue a tendência do ouro, em velas de 6 min', temas: ['XAU', 'MACRO'], gen: G('XAU', 'tendencia', 36, 0.08, 0.5, 0.3, 30, 1, -0.5, 1) },
  { id: 'garimpo', nome: 'Garimpo', cor: '#e0a458', andar: 3, estilo: 'reversao', perfil: 'Compra o ouro quando ele escorrega', temas: ['XAU'], gen: G('XAU', 'reversao', 60, 0.2, 0.4, 0.5, 25, 1, -0.5) },
  { id: 'cofre', nome: 'Cofre', cor: '#f1e9c9', andar: 3, estilo: 'defesa', perfil: 'Ouro como proteção: sai antes de dados do Fed e do payroll', temas: ['XAU', 'MACRO'], gen: G('XAU', 'tendencia', 240, 0.15, 0.6, 0.3, 15, 1.5, -0.1, 1) },
  { id: 'lingote', nome: 'Lingote', cor: '#d4af37', andar: 3, estilo: 'scalper', perfil: 'Scalper de ouro no M6', temas: ['XAU'], gen: G('XAU', 'tendencia', 6, 0.03, 0.15, 0.1, 25, 1, -0.4, 1) },
  // Andar 4 — Laboratório: podem trocar de mercado
  { id: 'nova', nome: 'Nova', cor: '#6aa8ff', andar: 4, estilo: 'livre', perfil: 'Exploradora, lê tudo e testa ideias ousadas', temas: ['BTC', 'ETH', 'XAU', 'MACRO'], gen: G('ETH', 'tendencia', 15, 0.2, 1, 0.6, 35, 1.2, -0.3) },
  { id: 'atlas', nome: 'Atlas', cor: '#8ac926', andar: 4, estilo: 'livre', perfil: 'Testa o que funciona em cada mercado e muda de mesa', temas: ['BTC', 'ETH', 'XAU', 'MACRO'], gen: G('XAU', 'reversao', 90, 0.25, 0.6, 0.5, 30, 0.8, -0.5) },
  { id: 'eco', nome: 'Eco', cor: '#00f5d4', andar: 4, estilo: 'livre', perfil: 'Copia o que os líderes de cada andar estão fazendo', temas: ['BTC', 'ETH', 'XAU', 'MACRO'], gen: G('BTC', 'tendencia', 45, 0.25, 1, 0.6, 30, 1, -0.4) },
];
for (const b of ROBOS) b.lim = { ...ESTILOS[b.estilo], moedas: b.andar === 4 ? MOEDAS : [b.gen.moeda] };

/* ======================= utilidades ======================= */
const r2 = n => Math.round(n * 100) / 100;
const r6 = n => Math.round(n * 1e6) / 1e6;
const usd = n => 'US$ ' + r2(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = n => (n >= 0 ? '+' : '') + (n * 100).toFixed(2).replace('.', ',') + '%';
const num = (n, d = 1) => (+n).toFixed(d).replace('.', ',');
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += Math.random(); return u - 3; };
const sorteio = a => a[Math.floor(Math.random() * a.length)];
const agoraISO = () => new Date().toISOString();
const log = (...a) => console.log(new Date().toLocaleTimeString('pt-BR'), ...a);
async function pegar(url, tipo = 'json', ms = 15000) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (sala-dos-robos)' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(url + ' -> ' + r.status);
  return tipo === 'json' ? r.json() : r.text();
}

/* ======================= estado ======================= */
let S;
const novoRobo = b => ({ id: b.id, nome: b.nome, cor: b.cor, andar: b.andar, estilo: b.estilo, perfil: b.perfil, temas: b.temas, genoma: { ...b.gen }, regras: descreve(b.gen), versao: 1,
  caixa: CFG.inicial, qtd: 0, moedaPos: null, custo: 0, humorEntrada: 0, ganhos: 0, perdas: 0, acertos: 0, erros: 0, operacoes: 0,
  ultimaOp: 0, status: 'chegando na sala', fala: 'Liguei agora. Vou ler o mercado e as notícias.', licoes: [], ultimoEstudo: '' });
async function carregar() {
  try { S = JSON.parse(await fs.readFile(CFG.arquivo, 'utf8')); log('Estado carregado.'); }
  catch { S = { criado: agoraISO(), estudos: 0, ultimoEstudo: 0, velas: {}, noticias: [], humor: {}, diario: [], robos: [] };
    diario('', `Sala aberta. Cada robô recebeu ${usd(CFG.inicial)} fictícios.`); }
  // atualiza estados antigos para a versão nova sem perder nada
  for (const m of MOEDAS) S.velas[m] ||= [];
  for (const t of [...MOEDAS, 'MACRO']) S.humor[t] ??= 0;
  S.dias ||= {}; S.calendario ||= [];
  for (const b of ROBOS) {
    let r = S.robos.find(x => x.id === b.id);
    if (!r) { r = novoRobo(b); S.robos.push(r); if (S.robos.length > 6) diario(r.id, `Cheguei na sala: ${b.perfil.toLowerCase()}, no andar ${b.andar}.`); }
    Object.assign(r, { nome: b.nome, cor: b.cor, andar: b.andar, estilo: b.estilo, perfil: b.perfil, temas: b.temas });
    r.genoma.pausa ??= b.gen.pausa;
    for (const k of NUM) r.genoma[k] = clamp(r.genoma[k], b.lim[k]);
    if (!b.lim.moedas.includes(r.genoma.moeda)) { r.genoma.moeda = b.gen.moeda; }
    if (!b.lim.tipo.includes(r.genoma.tipo)) r.genoma.tipo = b.lim.tipo[0];
    r.regras = descreve(r.genoma);
  }
  S.robos = S.robos.filter(r => ROBOS.some(b => b.id === r.id));
}
let salvando = false;
async function salvar() {
  if (salvando) return; salvando = true;
  try { await fs.mkdir(path.dirname(CFG.arquivo), { recursive: true }); await fs.writeFile(CFG.arquivo + '.tmp', JSON.stringify(S)); await fs.rename(CFG.arquivo + '.tmp', CFG.arquivo); }
  catch (e) { log('Erro ao salvar:', e.message); } finally { salvando = false; }
}
function diario(robo, texto) { S.diario.push({ t: agoraISO(), robo, texto }); if (S.diario.length > 200) S.diario.splice(0, S.diario.length - 200); emitir('evento', { robo, texto }); }
const licao = (r, t) => { r.licoes.push(t); if (r.licoes.length > 30) r.licoes.shift(); };

/* ======================= preços ao vivo ======================= */
const P = { BTC: 0, ETH: 0, XAU: 0 }, tickMoeda = { BTC: 0, ETH: 0, XAU: 0 }; let ultimoTick = 0, fonte = '—';
const DE_PRODUTO = Object.fromEntries(Object.entries(PRODUTO).map(([m, p]) => [p, m]));
function registrarPreco(m, p) {
  if (!(p > 0) || !S.velas[m]) return; P[m] = p; ultimoTick = tickMoeda[m] = Date.now();
  const v = S.velas[m], min = Math.floor(Date.now() / 60000) * 60000, h = humorPara(m), e = eventoForte() ? 1 : 0;
  if (!v.length || v.at(-1).t < min) { v.push({ t: min, c: p, h, e }); if (v.length > 4000) v.splice(0, v.length - 4000); }
  else { v.at(-1).c = p; v.at(-1).h = h; if (e) v.at(-1).e = 1; }
}
async function aquecer() { // histórico das últimas 5 h em velas de 1 min
  for (const m of MOEDAS) try {
    const d = await pegar(`https://api.exchange.coinbase.com/products/${PRODUTO[m]}/candles?granularity=60`);
    const novas = d.map(x => ({ t: x[0] * 1000, c: +x[4], h: 0 })).sort((a, b) => a.t - b.t);
    const ult = S.velas[m].at(-1)?.t || 0;
    S.velas[m].push(...novas.filter(x => x.t > ult));
    if (S.velas[m].length) P[m] = S.velas[m].at(-1).c;
  } catch (e) { log('Histórico', m, 'falhou:', e.message); }
}
function conectarCoinbase() {
  let ws;
  try { ws = new WebSocket('wss://ws-feed.exchange.coinbase.com'); } catch (e) { log('WebSocket indisponível:', e.message); return setTimeout(conectarCoinbase, 10000); }
  ws.onopen = () => { fonte = 'Coinbase ao vivo'; log('Conectado à Coinbase.'); ws.send(JSON.stringify({ type: 'subscribe', product_ids: Object.values(PRODUTO), channels: ['ticker'] })); };
  ws.onmessage = ev => { try { const d = JSON.parse(ev.data); if (d.type === 'ticker') registrarPreco(DE_PRODUTO[d.product_id], +d.price); } catch {} };
  ws.onclose = () => { fonte = 'reconectando'; log('Coinbase caiu, reconectando em 5 s.'); setTimeout(conectarCoinbase, 5000); };
  ws.onerror = () => { try { ws.close(); } catch {} };
}
// reserva: se o WebSocket ficar mudo por 20 s, busca por REST
// (o ouro/PAXG negocia menos, então cada moeda é conferida separadamente)
setInterval(async () => {
  if (!S) return;
  for (const m of MOEDAS) if (Date.now() - tickMoeda[m] > 30000) try {
    registrarPreco(m, +(await pegar(`https://api.exchange.coinbase.com/products/${PRODUTO[m]}/ticker`)).price);
    if (Date.now() - ultimoTick > 30000) fonte = 'Coinbase (consulta)';
  } catch {}
}, 15000);

/* ======================= calendário econômico ======================= */
// Eventos da semana (Fed, inflação, payroll...). Fonte: Forex Factory (feed público).
let calendarioOk = false;
async function buscarCalendario() {
  try {
    const d = await pegar('https://nfs.faireconomy.media/ff_calendar_thisweek.json');
    if (!Array.isArray(d)) throw new Error('formato inesperado');
    S.calendario = d.filter(e => ['USD', 'EUR', 'CNY', 'GBP', 'JPY', 'ALL'].includes(e.country) && ['High', 'Medium'].includes(e.impact))
      .map(e => ({ titulo: String(e.title || '').slice(0, 120), pais: e.country, t: new Date(e.date).toISOString(), impacto: e.impact === 'High' ? 'alto' : 'médio', previsao: e.forecast || '', anterior: e.previous || '' }))
      .filter(e => e.titulo && !isNaN(new Date(e.t)));
    calendarioOk = true; log(`Calendário: ${S.calendario.length} eventos na semana.`);
  } catch (e) { calendarioOk = false; log('Calendário falhou (sigo sem ele):', e.message); }
}
// Evento forte = impacto alto nos EUA entre 10 min antes e 20 min depois
function eventoForte(agora = Date.now()) {
  return (S?.calendario || []).find(e => e.impacto === 'alto' && e.pais === 'USD' && agora > new Date(e.t) - 10 * 60000 && agora < +new Date(e.t) + 20 * 60000);
}
let avisoEvento = '';
function vigiarCalendario() {
  const ev = eventoForte(), prox = (S.calendario || []).find(e => e.impacto === 'alto' && e.pais === 'USD' && new Date(e.t) - Date.now() > 0 && new Date(e.t) - Date.now() < 30 * 60000);
  const chave = ev ? 'agora:' + ev.titulo + ev.t : prox ? 'prox:' + prox.titulo + prox.t : '';
  if (chave && chave !== avisoEvento) {
    avisoEvento = chave;
    diario('', ev ? `Evento forte agora: ${ev.titulo} (EUA). Robôs com pausa no calendário estão de fora.` : `Atenção: ${prox.titulo} (EUA) em ${Math.round((new Date(prox.t) - Date.now()) / 60000)} min.`);
  }
}

/* ======================= notícias ======================= */
const FEEDS = [
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=bitcoin+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=ethereum+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=(Federal+Reserve+OR+inflation+OR+%22interest+rates%22)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=crypto+(SEC+OR+regulation+OR+ETF+OR+hack)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=(gold+price+OR+XAUUSD+OR+bullion)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias BR', 'https://news.google.com/rss/search?q=bitcoin+OR+criptomoedas+when:1d&hl=pt-BR&gl=BR&ceid=BR:pt-419'],
];
const TEMAS = {
  XAU: /\b(gold|xau|xauusd|bullion|precious metals?|ouro)\b/i,
  BTC: /\b(bitcoin|btc)\b/i,
  ETH: /\b(ethereum|ether|eth)\b/i,
  MACRO: /\b(fed|federal reserve|powell|interest rates?|rate (cut|hike)|inflation|cpi|jobs report|payrolls|tariffs?|recession|treasury|yields?|dollar|juros|inflação|copom|sec|regulat\w*|etf|lawsuit|congress|stablecoin)\b/i,
};
const POS = /\b(surge[sd]?|soar(s|ed)?|rall(y|ies|ied)|gains?|jump(s|ed)?|ris(e|es|ing)|record|bullish|approv(e|es|ed|al)|inflows?|adopt\w*|rebound\w*|recover\w*|beats?|upgrade[sd]?|all-time high|breakout|buy(ing|s)?|accumulat\w*|cut rates?|rate cut|easing|sobe|alta|dispara|recorde|aprova\w*)\b/gi;
const NEG = /\b(plunge[sd]?|crash\w*|fall(s|ing)?|fell|drops?|dropped|slump\w*|bearish|outflows?|hack\w*|exploit\w*|lawsuit|bans?|banned|sell-?off|fears?|liquidat\w*|declin\w*|tumbl\w*|sink(s|ing)?|sank|warn\w*|fraud|probe|worst|exits?|reject\w*|delay\w*|lows?|losses|rate hike|hawkish|recession|cai|queda|despenca|derrete|baixa|golpe)\b/gi;
function humorPalavras(t) {
  // casos em que a palavra engana: entrada em corretora = gente querendo vender; saída = guardando
  t = t.replace(/exchange (net )?inflows?/gi, 'sell-off').replace(/exchange (net )?outflows?/gi, 'accumulation')
       .replace(/(fall|drop|ease|cool)\w* (in |of )?inflation/gi, 'easing').replace(/inflation (fall|drop|eas|cool)\w*/gi, 'easing');
  const p = (t.match(POS) || []).length, n = (t.match(NEG) || []).length; return p + n ? clamp((p - n) / (p + n), [-1, 1]) * Math.min(1, (p + n) / 2) : 0; }
function lerRSS(xml, fonteNome) {
  const itens = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
    const x = m[0], tag = n => (x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1] || '';
    const limpa = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    let titulo = limpa(tag('title')); const link = limpa(tag('link')), data = new Date(limpa(tag('pubDate')));
    const fonte = limpa(tag('source')) || fonteNome;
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
    const prompt = `Você é analista de cripto. Para cada manchete, diga o efeito provável no preço de curto prazo: nota de -1 (muito negativo) a 1 (muito positivo), e quais temas afeta: BTC, ETH, MACRO. Responda SÓ JSON: [{"i":0,"nota":0.3,"temas":["BTC"],"resumo":"frase curta em português"}]\n\n${lista}`;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${CFG.geminiModelo}:generateContent?key=${CFG.gemini}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }) });
    if (!r.ok) throw new Error('Gemini ' + r.status);
    const j = await r.json(), arr = JSON.parse(j.candidates[0].content.parts[0].text);
    for (const a of arr) { const n = novas[a.i]; if (!n) continue; n.nota = clamp(+a.nota || 0, [-1, 1]); n.temas = (a.temas || []).filter(t => TEMAS[t]); if (a.resumo) n.resumo = String(a.resumo).slice(0, 200); n.ia = true; }
    return true;
  } catch (e) { log('IA de notícias falhou, usando palavras-chave:', e.message); return false; }
}
// o ouro reage mais à economia (juros, dólar, Fed) do que as criptos
function humorPara(m) { const w = m === 'XAU' ? 0.5 : 0.35; return clamp((S.humor[m] || 0) * (1 - w) + (S.humor.MACRO || 0) * w, [-1, 1]); }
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
async function buscarNoticias() {
  const vistas = new Set(S.noticias.map(n => n.titulo.toLowerCase()));
  const novas = [];
  for (const [nome, url] of FEEDS) {
    try { for (const n of lerRSS(await pegar(url, 'text'), nome)) {
      const k = n.titulo.toLowerCase(); if (vistas.has(k)) continue; vistas.add(k);
      if (Date.now() - new Date(n.t) > 12 * 3600e3) continue;
      n.temas = Object.keys(TEMAS).filter(t => TEMAS[t].test(n.titulo)); if (!n.temas.length) continue;
      n.nota = r2(humorPalavras(n.titulo)); novas.push(n);
    } } catch (e) { log('Notícias', nome, 'falhou:', e.message); }
  }
  if (!novas.length) return;
  await notaComIA(novas.slice(0, 40));
  S.noticias.push(...novas); S.noticias.sort((a, b) => new Date(a.t) - new Date(b.t));
  if (S.noticias.length > 300) S.noticias.splice(0, S.noticias.length - 300);
  recalcularHumor();
  log(`${novas.length} notícias novas. Humor: BTC ${S.humor.BTC} ETH ${S.humor.ETH} MACRO ${S.humor.MACRO}`);
  // cada robô comenta a notícia mais forte dos temas que ele acompanha
  const fortes = novas.filter(n => Math.abs(n.nota) >= 0.5);
  for (const r of S.robos) {
    const n = fortes.find(x => x.temas.some(t => r.temas.includes(t))); if (!n) continue;
    r.status = 'lendo notícia';
    const efeito = n.nota > 0 ? 'fiquei mais otimista' : 'fiquei mais cauteloso';
    diario(r.id, `Li "${n.titulo.slice(0, 110)}" (${n.fonte}) e ${efeito} com ${n.temas.filter(t => t !== 'MACRO').map(t => NOME_MOEDA[t]).join(' e ') || 'o mercado'}.`);
  }
  emitir('noticias', S.noticias.slice(-30));
}

/* ======================= regras e estudo ======================= */
function sinal(g, velas, i) {
  const w = Math.round(g.janela); if (i < w) return 0;
  let s = 0; for (let k = i - w; k < i; k++) s += velas[k].c;
  const media = s / w, p = velas[i].c, h = velas[i].h || 0;
  const ajuste = g.noticias * h * 0.25;                // notícia boa deixa o robô mais disposto a comprar
  const gat = Math.max(0.02, g.gatilho - ajuste) / 100;
  if (h < g.veto) return -1;                           // notícia ruim demais: sai e não compra
  const sg = g.tipo === 'tendencia' ? (p > media * (1 + gat) ? 1 : p < media ? -1 : 0) : (p < media * (1 - gat) ? 1 : p > media ? -1 : 0);
  if (g.pausa >= 0.5 && velas[i].e) return sg === 1 ? 0 : -1;   // evento forte no calendário: não entra e sai
  return sg;
}
function backtest(g, v) {
  let caixa = CFG.inicial, qtd = 0, custo = 0, pico = CFG.inicial, queda = 0, ops = 0;
  for (let i = 0; i < v.length; i++) {
    const p = v[i].c, s = sinal(g, v, i);
    if (qtd > 0) { const x = p / custo - 1; if (x >= g.alvo / 100 || x <= -g.stop / 100 || s === -1) { caixa += qtd * p * (1 - CFG.taxa); qtd = 0; ops++; } }
    else if (s === 1) { const val = caixa * g.tamanho / 100; caixa -= val; qtd = val * (1 - CFG.taxa) / p; custo = p; ops++; }
    const pat = caixa + qtd * p; pico = Math.max(pico, pat); queda = Math.max(queda, 1 - pat / pico);
  }
  const ret = (caixa + qtd * v.at(-1).c) / CFG.inicial - 1;
  return ret - queda * 0.5 - (ops === 0 ? 0.001 : 0);
}
function avaliar(g, v) {
  const corte = Math.floor(v.length * 0.55), w = Math.min(Math.round(g.janela), corte - 1);
  const a = backtest(g, v.slice(0, corte)), b = backtest(g, v.slice(corte - w));
  return { a, b, nota: (a + b) / 2 };
}
const NUM = ['janela', 'gatilho', 'alvo', 'stop', 'tamanho', 'noticias', 'veto', 'pausa'];
function mutar(g, lim, forca) {
  const n = { ...g };
  for (const k of NUM) if (Math.random() < 0.45) {
    if (k === 'pausa') { if (Math.random() < 0.25) n.pausa = clamp(1 - Math.round(n.pausa), lim.pausa); }
    else n[k] = k === 'veto' ? clamp(n[k] + gauss() * 0.15, lim[k]) : clamp(n[k] * (1 + gauss() * forca), lim[k]);
  }
  if (Math.random() < 0.1) n.tipo = sorteio(lim.tipo);
  if (lim.moedas.length > 1 && Math.random() < 0.08) n.moeda = sorteio(lim.moedas);
  n.janela = Math.round(n.janela); for (const k of NUM.slice(1)) n[k] = Math.round(n[k] * 100) / 100;
  return n;
}
function cruzar(a, b, lim) {
  const n = { ...a };
  for (const k of [...NUM, 'tipo', 'moeda'].sort(() => Math.random() - 0.5).slice(0, 1 + (Math.random() < 0.4))) n[k] = b[k];
  if (!lim.tipo.includes(n.tipo)) n.tipo = a.tipo;
  if (!lim.moedas.includes(n.moeda)) n.moeda = a.moeda;
  for (const k of NUM) n[k] = clamp(n[k], lim[k]);
  return n;
}
function descreve(g) {
  const jan = g.janela >= 120 ? num(g.janela / 60) + 'h' : g.janela + ' min';
  const nm = g.moeda === 'XAU' ? 'ouro (XAUUSD)' : g.moeda;
  return `${g.tipo === 'tendencia' ? 'Compra' : 'Compra na queda de'} ${nm} quando o preço fica ${num(g.gatilho, 2)}% ${g.tipo === 'tendencia' ? 'acima' : 'abaixo'} da média de ${jan}, usando ${num(g.tamanho)}% do caixa. Sai com lucro de ${num(g.alvo, 2)}% ou prejuízo de ${num(g.stop, 2)}%. Notícias pesam ${num(g.noticias)}x, e com humor abaixo de ${num(g.veto, 2)} não compra e vende o que tiver.${g.pausa >= 0.5 ? ' Fica de fora em evento forte do calendário (Fed, inflação, payroll).' : ''}`;
}
function diferencas(a, b) {
  const nome = { janela: 'janela', gatilho: 'gatilho', alvo: 'alvo', stop: 'stop', tamanho: 'tamanho', noticias: 'peso das notícias', veto: 'limite de notícia ruim', pausa: 'pausa no calendário', tipo: 'estilo', moeda: 'mercado' };
  const f = (k, v) => k === 'janela' ? v + ' min' : k === 'pausa' ? (v >= 0.5 ? 'sim' : 'não') : k === 'moeda' ? NOME_MOEDA[v] : k === 'veto' || k === 'noticias' ? num(v, 2) : typeof v === 'number' ? num(v, 2) + '%' : ({ tendencia: 'seguir alta', reversao: 'comprar queda' }[v] || v);
  return Object.keys(nome).filter(k => a[k] !== b[k]).map(k => `${nome[k]} ${f(k, a[k])} → ${f(k, b[k])}`).join(', ');
}
function estudar() {
  const prontas = MOEDAS.every(m => S.velas[m].length >= CFG.minimoVelasEstudo);
  if (!prontas) return;
  S.estudos++; S.ultimoEstudo = Date.now();
  const V = Object.fromEntries(MOEDAS.map(m => [m, S.velas[m].slice(-3000)]));
  const at = {}; for (const r of S.robos) at[r.id] = avaliar(r.genoma, V[r.genoma.moeda]);
  const melhorDe = lista => [...lista].sort((a, b) => at[b.id].nota - at[a.id].nota)[0];
  const liderGeral = melhorDe(S.robos);
  const horas = num(Math.min(...MOEDAS.map(m => V[m].length)) / 60, 0), mudaram = [];
  for (const r of S.robos) {
    // aprende com o melhor do próprio andar; o Laboratório aprende com o melhor do prédio
    const lider = r.andar === 4 ? liderGeral : melhorDe(S.robos.filter(x => x.andar === r.andar));
    const lim = ROBOS.find(b => b.id === r.id).lim; let melhor = r.genoma, av = at[r.id], origem = '';
    for (let i = 0; i < CFG.tentativas; i++) {
      const copia = r.id !== lider.id && i % 8 === 0;
      const c = copia ? cruzar(melhor, lider.genoma, lim) : mutar(melhor, lim, r.id === 'nova' ? 0.35 : 0.2);
      const n = avaliar(c, V[c.moeda]);
      if (n.a > av.a + 0.001 && n.b > av.b + 0.001) { melhor = c; av = n; if (copia) origem = (['faisca', 'nova', 'vela'].includes(lider.id) ? 'da ' : 'do ') + lider.nome; }
    }
    if (melhor !== r.genoma) {
      const dif = diferencas(r.genoma, melhor), antes = at[r.id].nota;
      r.genoma = melhor; r.regras = descreve(melhor); r.versao++;
      r.ultimoEstudo = `Estudo ${S.estudos}: testei ${CFG.tentativas} variações nas últimas ${horas} h de preço e notícias${origem ? ' e peguei ideias ' + origem : ''}. Mudei ${dif}. Nota no histórico: ${pct(antes)} → ${pct(av.nota)}.`;
      licao(r, r.ultimoEstudo); diario(r.id, `Virei a versão ${r.versao}: ${dif}.`); mudaram.push(r.nome);
    } else r.ultimoEstudo = `Estudo ${S.estudos}: nenhuma das ${CFG.tentativas} variações foi melhor nos dois trechos do histórico. Mantive a regra.`;
  }
  diario('', `Estudo ${S.estudos} concluído (${horas} h de dados). Melhor no histórico: ${liderGeral.nome}. ${mudaram.length ? 'Evoluíram: ' + mudaram.join(', ') + '.' : 'Ninguém mudou de regra.'}`);
  salvar();
}

/* ======================= operar ======================= */
const hojeBR = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
function registrarDia(r, res) {
  const d = S.dias[hojeBR()] ||= { pl: 0, trades: 0, andares: {} };
  d.pl = r2(d.pl + res); d.trades++; d.andares[r.andar] = r2((d.andares[r.andar] || 0) + res);
  const ks = Object.keys(S.dias).sort(); for (const k of ks.slice(0, -60)) delete S.dias[k];
}
function vender(r, p, motivo) {
  const bruto = r.qtd * p * (1 - CFG.taxa), res = bruto - r.qtd * r.custo, m = r.moedaPos, x = p / r.custo - 1;
  r.caixa = r2(r.caixa + bruto); registrarDia(r, res);
  if (res >= 0) { r.ganhos = r2(r.ganhos + res); r.acertos++; } else { r.perdas = r2(r.perdas - res); r.erros++; }
  r.operacoes++; r.ultimaOp = Date.now();
  r.status = `vendeu ${NOME_MOEDA[m]} (${pct(x)})`;
  r.fala = `Vendi ${NOME_MOEDA[m]} a ${usd(p)} por ${motivo}. ${res >= 0 ? 'Lucro' : 'Prejuízo'} de ${usd(Math.abs(res))}.`;
  diario(r.id, r.fala); emitir('acao', { robo: r.id, tipo: 'venda', texto: `Vendi ${NOME_MOEDA[m]}! ${res >= 0 ? '+' : '−'}${usd(Math.abs(res))}` });
  const he = r.humorEntrada, hs = humorPara(m);
  if (motivo === 'stop') licao(r, `Stop de ${num(r.genoma.stop, 2)}% em ${m}. Entrei com humor das notícias em ${num(he, 2)}${he > 0.2 ? ': notícia boa não bastou desta vez' : ''}.`);
  if (motivo === 'alvo') licao(r, `Alvo de ${num(r.genoma.alvo, 2)}% em ${m} atingido. Entrei com humor em ${num(he, 2)} e a regra funcionou.`);
  if (motivo === 'evento do calendário') licao(r, `Saí de ${NOME_MOEDA[m]} antes de um evento forte do calendário (${pct(x)}). ${res >= 0 ? 'Guardei o lucro.' : 'Aceitei uma perda pequena para não arriscar.'}`);
  if (motivo === 'notícia ruim') licao(r, `Saí de ${m} porque o humor das notícias caiu para ${num(hs, 2)}. Resultado: ${res >= 0 ? 'protegi lucro' : 'evitei perda maior'} (${pct(x)}).`);
  r.qtd = 0; r.custo = 0; r.moedaPos = null;
}
function decidir() {
  const agora = Date.now();
  for (const r of S.robos) {
    if (agora - r.ultimaOp < CFG.esperaEntreOps * 1000) continue;
    const g = r.genoma;
    if (r.qtd > 0) {
      const m = r.moedaPos, p = P[m], v = S.velas[m]; if (!p || !v.length) continue;
      const x = p / r.custo - 1, s = sinal(g, v, v.length - 1);
      if (x >= g.alvo / 100) vender(r, p, 'alvo');
      else if (x <= -g.stop / 100) vender(r, p, 'stop');
      else if (humorPara(m) < g.veto) vender(r, p, 'notícia ruim');
      else if (g.pausa >= 0.5 && eventoForte()) vender(r, p, 'evento do calendário');
      else if (s === -1 || m !== g.moeda) vender(r, p, 'sinal de saída');
      else r.status = `segurando ${NOME_MOEDA[m]} (${pct(x)})`;
    } else {
      const m = g.moeda, p = P[m], v = S.velas[m]; if (!p || v.length < 3) continue;
      const s = sinal(g, v, v.length - 1);
      if (s === 1 && r.caixa > 5) {
        const val = r2(r.caixa * g.tamanho / 100), h = humorPara(m);
        r.caixa = r2(r.caixa - val); r.qtd = r6(val * (1 - CFG.taxa) / p); r.custo = p; r.moedaPos = m; r.operacoes++; r.ultimaOp = agora; r.humorEntrada = h;
        r.status = `comprou ${usd(val)} de ${NOME_MOEDA[m]}`;
        r.fala = `Comprei ${usd(val)} de ${NOME_MOEDA[m]} a ${usd(p)}. O preço ficou ${g.tipo === 'tendencia' ? 'acima' : 'abaixo'} da média e o humor das notícias está em ${num(h, 2)}.`;
        diario(r.id, r.fala); emitir('acao', { robo: r.id, tipo: 'compra', texto: `Comprei ${NOME_MOEDA[m]}!` });
      } else if (!r.status.startsWith('lendo') || Math.random() < 0.02)
        r.status = g.pausa >= 0.5 && eventoForte() ? 'pausa: evento forte' : humorPara(m) < g.veto ? 'notícias ruins, fora' : 'observando ' + NOME_MOEDA[m];
    }
  }
}

/* ======================= site ao vivo ======================= */
const clientes = new Set();
function emitir(tipo, dados) { const msg = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`; for (const c of clientes) c.write(msg); }
const situacao = r => Date.now() - tickMoeda[r.moedaPos || r.genoma.moeda] > 120000 ? 'sem sinal' : r.qtd > 0 ? 'operando' : 'aguardando';
function resumo() {
  const agora = Date.now(), hoje = hojeBR();
  const robos = S.robos.map(r => ({ ...r, licoes: r.licoes.slice(-10), situacao: situacao(r),
    aberto: r.qtd > 0 && P[r.moedaPos] ? r2(r.qtd * P[r.moedaPos] * (1 - CFG.taxa) - r.qtd * r.custo) : 0 }));
  const andares = ANDARES.map(a => {
    const rs = robos.filter(r => r.andar === a.n), c = k => rs.filter(r => r.situacao === k).length;
    return { ...a, operando: c('operando'), aguardando: c('aguardando'), semSinal: c('sem sinal'), robos: rs.length,
      hoje: r2(S.dias[hoje]?.andares?.[a.n] || 0), aberto: r2(rs.reduce((s, r) => s + r.aberto, 0)) };
  });
  const cal = (S.calendario || []).filter(e => +new Date(e.t) > agora - 3 * 3600e3).slice(0, 14);
  return {
    atualizado: agoraISO(), fonte, precos: { ...P }, humor: S.humor, estudos: S.estudos, hoje,
    proximoEstudoMin: Math.max(0, Math.round((S.ultimoEstudo + CFG.estudoMin * 60000 - agora) / 60000)),
    velas: Object.fromEntries(MOEDAS.map(m => [m, S.velas[m].slice(-240).map(v => r2(v.c))])),
    robos, andares, dias: Object.entries(S.dias).sort().slice(-14).map(([d, v]) => ({ d, pl: v.pl, trades: v.trades })),
    calendario: cal, calendarioOk, eventoAgora: eventoForte()?.titulo || '',
    diario: S.diario.slice(-50), noticias: S.noticias.slice(-30), ia: !!CFG.gemini, inicial: CFG.inicial,
  };
}
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/ao-vivo') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`event: estado\ndata: ${JSON.stringify(resumo())}\n\n`);
    clientes.add(res); req.on('close', () => clientes.delete(res)); return;
  }
  if (url.pathname === '/api/estado') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(resumo())); }
  const arq = path.join(DIR, 'site', url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^([/\\])+/, ''));
  if (!arq.startsWith(path.join(DIR, 'site')) || !existsSync(arq)) { res.writeHead(404); return res.end('Não encontrado'); }
  const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
  res.writeHead(200, { 'Content-Type': tipos[path.extname(arq)] || 'application/octet-stream' }); res.end(await fs.readFile(arq));
});

/* ======================= ligar ======================= */
await carregar();
await aquecer();
conectarCoinbase();
buscarNoticias(); buscarCalendario();
setInterval(buscarNoticias, CFG.noticiasMin * 60000);
setInterval(buscarCalendario, 30 * 60000);
setInterval(vigiarCalendario, 30000);
setInterval(decidir, CFG.decisaoSeg * 1000);
setInterval(() => { if (Date.now() - S.ultimoEstudo > CFG.estudoMin * 60000) estudar(); }, 60000);
setInterval(() => emitir('precos', { ...P, t: Date.now() }), 1000);
setInterval(() => emitir('estado', resumo()), 5000);
setInterval(salvar, 30000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { log('Salvando e desligando...'); await salvar(); process.exit(0); });
servidor.listen(CFG.porta, () => log(`Sala dos Robôs no ar: http://localhost:${CFG.porta}  (IA nas notícias: ${CFG.gemini ? 'ligada' : 'desligada, usando palavras-chave'})`));
