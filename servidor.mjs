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
const MOEDAS = ['BTC', 'ETH'];

/* ======================= robôs ======================= */
// janela em minutos. noticias = quanto o humor das notícias pesa. veto = abaixo desse humor não compra e vende.
const ROBOS = [
  { id: 'turbo', nome: 'Turbo', cor: '#ff8a1f', perfil: 'Segue a tendência', temas: ['BTC'],
    lim: { tipo: ['tendencia'], janela: [5, 240], gatilho: [0.05, 2], alvo: [0.3, 6], stop: [0.2, 4], tamanho: [10, 50], noticias: [0, 2], veto: [-1, -0.1] },
    gen: { moeda: 'BTC', tipo: 'tendencia', janela: 30, gatilho: 0.3, alvo: 1.5, stop: 0.8, tamanho: 30, noticias: 0.8, veto: -0.5 } },
  { id: 'zen', nome: 'Zen', cor: '#3ee6c4', perfil: 'Paciente, pensa no longo prazo', temas: ['BTC', 'ETH', 'MACRO'],
    lim: { tipo: ['tendencia', 'reversao'], janela: [60, 1440], gatilho: [0.3, 4], alvo: [1, 10], stop: [1, 8], tamanho: [10, 30], noticias: [0, 1.5], veto: [-1, -0.2] },
    gen: { moeda: 'BTC', tipo: 'reversao', janela: 240, gatilho: 1, alvo: 3, stop: 3, tamanho: 20, noticias: 0.5, veto: -0.6 } },
  { id: 'faisca', nome: 'Faísca', cor: '#ffd23f', perfil: 'Caça quedas do Ethereum', temas: ['ETH'],
    lim: { tipo: ['reversao'], janela: [10, 480], gatilho: [0.2, 5], alvo: [0.4, 6], stop: [0.5, 6], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0] },
    gen: { moeda: 'ETH', tipo: 'reversao', janela: 60, gatilho: 0.8, alvo: 1.2, stop: 1.5, tamanho: 25, noticias: 1, veto: -0.4 } },
  { id: 'escudo', nome: 'Escudo', cor: '#ff5d73', perfil: 'Gestor de risco, foge de notícia ruim', temas: ['MACRO', 'BTC'],
    lim: { tipo: ['tendencia', 'reversao'], janela: [30, 720], gatilho: [0.2, 3], alvo: [0.3, 3], stop: [0.2, 1.2], tamanho: [5, 20], noticias: [0.5, 2], veto: [-0.5, 0.2] },
    gen: { moeda: 'BTC', tipo: 'tendencia', janela: 120, gatilho: 0.5, alvo: 1, stop: 0.6, tamanho: 15, noticias: 1.5, veto: -0.1 } },
  { id: 'nova', nome: 'Nova', cor: '#6aa8ff', perfil: 'Exploradora, lê tudo e testa ideias ousadas', temas: ['BTC', 'ETH', 'MACRO'],
    lim: { tipo: ['tendencia', 'reversao'], janela: [3, 1440], gatilho: [0.05, 5], alvo: [0.3, 10], stop: [0.2, 8], tamanho: [10, 50], noticias: [0, 2], veto: [-1, 0.2] },
    gen: { moeda: 'ETH', tipo: 'tendencia', janela: 15, gatilho: 0.2, alvo: 1, stop: 0.6, tamanho: 35, noticias: 1.2, veto: -0.3 } },
  { id: 'rocha', nome: 'Rocha', cor: '#c7d36f', perfil: 'Lento e firme, olha o cenário macro', temas: ['MACRO', 'ETH'],
    lim: { tipo: ['tendencia', 'reversao'], janela: [120, 1440], gatilho: [0.3, 4], alvo: [1.5, 12], stop: [1, 8], tamanho: [15, 40], noticias: [0, 1.5], veto: [-1, -0.2] },
    gen: { moeda: 'ETH', tipo: 'tendencia', janela: 480, gatilho: 0.8, alvo: 4, stop: 3, tamanho: 25, noticias: 0.6, veto: -0.6 } },
];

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
const novoRobo = b => ({ id: b.id, nome: b.nome, cor: b.cor, perfil: b.perfil, temas: b.temas, genoma: { ...b.gen }, regras: descreve(b.gen), versao: 1,
  caixa: CFG.inicial, qtd: 0, moedaPos: null, custo: 0, humorEntrada: 0, ganhos: 0, perdas: 0, acertos: 0, erros: 0, operacoes: 0,
  ultimaOp: 0, status: 'chegando na sala', fala: 'Liguei agora. Vou ler o mercado e as notícias.', licoes: [], ultimoEstudo: '' });
async function carregar() {
  try { S = JSON.parse(await fs.readFile(CFG.arquivo, 'utf8')); log('Estado carregado.'); }
  catch { S = { criado: agoraISO(), estudos: 0, ultimoEstudo: 0, velas: { BTC: [], ETH: [] }, noticias: [], humor: { BTC: 0, ETH: 0, MACRO: 0 }, diario: [], robos: [] };
    diario('', `Sala aberta. Cada robô recebeu ${usd(CFG.inicial)} fictícios.`); }
  for (const b of ROBOS) if (!S.robos.find(r => r.id === b.id)) S.robos.push(novoRobo(b));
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
const P = { BTC: 0, ETH: 0 }; let ultimoTick = 0, fonte = '—';
function registrarPreco(m, p) {
  if (!(p > 0)) return; P[m] = p; ultimoTick = Date.now();
  const v = S.velas[m], min = Math.floor(Date.now() / 60000) * 60000, h = humorPara(m);
  if (!v.length || v.at(-1).t < min) { v.push({ t: min, c: p, h }); if (v.length > 4000) v.splice(0, v.length - 4000); }
  else { v.at(-1).c = p; v.at(-1).h = h; }
}
async function aquecer() { // histórico das últimas 5 h em velas de 1 min
  for (const m of MOEDAS) try {
    const d = await pegar(`https://api.exchange.coinbase.com/products/${m}-USD/candles?granularity=60`);
    const novas = d.map(x => ({ t: x[0] * 1000, c: +x[4], h: 0 })).sort((a, b) => a.t - b.t);
    const ult = S.velas[m].at(-1)?.t || 0;
    S.velas[m].push(...novas.filter(x => x.t > ult));
    if (S.velas[m].length) P[m] = S.velas[m].at(-1).c;
  } catch (e) { log('Histórico', m, 'falhou:', e.message); }
}
function conectarCoinbase() {
  let ws;
  try { ws = new WebSocket('wss://ws-feed.exchange.coinbase.com'); } catch (e) { log('WebSocket indisponível:', e.message); return setTimeout(conectarCoinbase, 10000); }
  ws.onopen = () => { fonte = 'Coinbase ao vivo'; log('Conectado à Coinbase.'); ws.send(JSON.stringify({ type: 'subscribe', product_ids: ['BTC-USD', 'ETH-USD'], channels: ['ticker'] })); };
  ws.onmessage = ev => { try { const d = JSON.parse(ev.data); if (d.type === 'ticker') registrarPreco(d.product_id.split('-')[0], +d.price); } catch {} };
  ws.onclose = () => { fonte = 'reconectando'; log('Coinbase caiu, reconectando em 5 s.'); setTimeout(conectarCoinbase, 5000); };
  ws.onerror = () => { try { ws.close(); } catch {} };
}
// reserva: se o WebSocket ficar mudo por 20 s, busca por REST
setInterval(async () => {
  if (Date.now() - ultimoTick < 20000) return;
  for (const m of MOEDAS) try { registrarPreco(m, +(await pegar(`https://api.exchange.coinbase.com/products/${m}-USD/ticker`)).price); fonte = 'Coinbase (consulta)'; } catch {}
}, 10000);

/* ======================= notícias ======================= */
const FEEDS = [
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=bitcoin+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=ethereum+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=(Federal+Reserve+OR+inflation+OR+%22interest+rates%22)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias', 'https://news.google.com/rss/search?q=crypto+(SEC+OR+regulation+OR+ETF+OR+hack)+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['Google Notícias BR', 'https://news.google.com/rss/search?q=bitcoin+OR+criptomoedas+when:1d&hl=pt-BR&gl=BR&ceid=BR:pt-419'],
];
const TEMAS = {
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
function humorPara(m) { return clamp(S.humor[m] * 0.65 + S.humor.MACRO * 0.35, [-1, 1]); }
function recalcularHumor() {
  const agora = Date.now();
  for (const tema of ['BTC', 'ETH', 'MACRO']) {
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
    diario(r.id, `Li "${n.titulo.slice(0, 110)}" (${n.fonte}) e ${efeito} com ${n.temas.filter(t => t !== 'MACRO').join(' e ') || 'o mercado'}.`);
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
  if (g.tipo === 'tendencia') return p > media * (1 + gat) ? 1 : p < media ? -1 : 0;
  return p < media * (1 - gat) ? 1 : p > media ? -1 : 0;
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
const NUM = ['janela', 'gatilho', 'alvo', 'stop', 'tamanho', 'noticias', 'veto'];
function mutar(g, lim, forca) {
  const n = { ...g };
  for (const k of NUM) if (Math.random() < 0.45) n[k] = k === 'veto' ? clamp(n[k] + gauss() * 0.15, lim[k]) : clamp(n[k] * (1 + gauss() * forca), lim[k]);
  if (Math.random() < 0.1) n.tipo = sorteio(lim.tipo);
  if (Math.random() < 0.05) n.moeda = sorteio(MOEDAS);
  n.janela = Math.round(n.janela); for (const k of NUM.slice(1)) n[k] = Math.round(n[k] * 100) / 100;
  return n;
}
function cruzar(a, b, lim) {
  const n = { ...a };
  for (const k of [...NUM, 'tipo'].sort(() => Math.random() - 0.5).slice(0, 1 + (Math.random() < 0.4))) n[k] = b[k];
  if (!lim.tipo.includes(n.tipo)) n.tipo = a.tipo;
  for (const k of NUM) n[k] = clamp(n[k], lim[k]);
  return n;
}
function descreve(g) {
  const jan = g.janela >= 120 ? num(g.janela / 60) + 'h' : g.janela + ' min';
  return `${g.tipo === 'tendencia' ? 'Compra' : 'Compra na queda de'} ${g.moeda} quando o preço fica ${num(g.gatilho, 2)}% ${g.tipo === 'tendencia' ? 'acima' : 'abaixo'} da média de ${jan}, usando ${num(g.tamanho)}% do caixa. Sai com lucro de ${num(g.alvo, 2)}% ou prejuízo de ${num(g.stop, 2)}%. Notícias pesam ${num(g.noticias)}x, e com humor abaixo de ${num(g.veto, 2)} não compra e vende o que tiver.`;
}
function diferencas(a, b) {
  const nome = { janela: 'janela', gatilho: 'gatilho', alvo: 'alvo', stop: 'stop', tamanho: 'tamanho', noticias: 'peso das notícias', veto: 'limite de notícia ruim', tipo: 'estilo', moeda: 'moeda' };
  const f = (k, v) => k === 'janela' ? v + ' min' : k === 'veto' || k === 'noticias' ? num(v, 2) : typeof v === 'number' ? num(v, 2) + '%' : ({ tendencia: 'seguir alta', reversao: 'comprar queda' }[v] || v);
  return Object.keys(nome).filter(k => a[k] !== b[k]).map(k => `${nome[k]} ${f(k, a[k])} → ${f(k, b[k])}`).join(', ');
}
function estudar() {
  const prontas = MOEDAS.every(m => S.velas[m].length >= CFG.minimoVelasEstudo);
  if (!prontas) return;
  S.estudos++; S.ultimoEstudo = Date.now();
  const V = { BTC: S.velas.BTC.slice(-3000), ETH: S.velas.ETH.slice(-3000) };
  const at = {}; for (const r of S.robos) at[r.id] = avaliar(r.genoma, V[r.genoma.moeda]);
  const lider = [...S.robos].sort((a, b) => at[b.id].nota - at[a.id].nota)[0];
  const horas = num(Math.min(V.BTC.length, V.ETH.length) / 60, 0), mudaram = [];
  for (const r of S.robos) {
    const lim = ROBOS.find(b => b.id === r.id).lim; let melhor = r.genoma, av = at[r.id], origem = '';
    for (let i = 0; i < CFG.tentativas; i++) {
      const copia = r.id !== lider.id && i % 8 === 0;
      const c = copia ? cruzar(melhor, lider.genoma, lim) : mutar(melhor, lim, r.id === 'nova' ? 0.35 : 0.2);
      const n = avaliar(c, V[c.moeda]);
      if (n.a > av.a + 0.001 && n.b > av.b + 0.001) { melhor = c; av = n; if (copia) origem = (['faisca', 'nova'].includes(lider.id) ? 'da ' : 'do ') + lider.nome; }
    }
    if (melhor !== r.genoma) {
      const dif = diferencas(r.genoma, melhor), antes = at[r.id].nota;
      r.genoma = melhor; r.regras = descreve(melhor); r.versao++;
      r.ultimoEstudo = `Estudo ${S.estudos}: testei ${CFG.tentativas} variações nas últimas ${horas} h de preço e notícias${origem ? ' e peguei ideias ' + origem : ''}. Mudei ${dif}. Nota no histórico: ${pct(antes)} → ${pct(av.nota)}.`;
      licao(r, r.ultimoEstudo); diario(r.id, `Virei a versão ${r.versao}: ${dif}.`); mudaram.push(r.nome);
    } else r.ultimoEstudo = `Estudo ${S.estudos}: nenhuma das ${CFG.tentativas} variações foi melhor nos dois trechos do histórico. Mantive a regra.`;
  }
  diario('', `Estudo ${S.estudos} concluído (${horas} h de dados). Melhor no histórico: ${lider.nome}. ${mudaram.length ? 'Evoluíram: ' + mudaram.join(', ') + '.' : 'Ninguém mudou de regra.'}`);
  salvar();
}

/* ======================= operar ======================= */
function vender(r, p, motivo) {
  const bruto = r.qtd * p * (1 - CFG.taxa), res = bruto - r.qtd * r.custo, m = r.moedaPos, x = p / r.custo - 1;
  r.caixa = r2(r.caixa + bruto);
  if (res >= 0) { r.ganhos = r2(r.ganhos + res); r.acertos++; } else { r.perdas = r2(r.perdas - res); r.erros++; }
  r.operacoes++; r.ultimaOp = Date.now();
  r.status = `vendeu ${m} (${pct(x)})`;
  r.fala = `Vendi ${m} a ${usd(p)} por ${motivo}. ${res >= 0 ? 'Lucro' : 'Prejuízo'} de ${usd(Math.abs(res))}.`;
  diario(r.id, r.fala); emitir('acao', { robo: r.id, tipo: 'venda', texto: `Vendi ${m}! ${res >= 0 ? '+' : '−'}${usd(Math.abs(res))}` });
  const he = r.humorEntrada, hs = humorPara(m);
  if (motivo === 'stop') licao(r, `Stop de ${num(r.genoma.stop, 2)}% em ${m}. Entrei com humor das notícias em ${num(he, 2)}${he > 0.2 ? ': notícia boa não bastou desta vez' : ''}.`);
  if (motivo === 'alvo') licao(r, `Alvo de ${num(r.genoma.alvo, 2)}% em ${m} atingido. Entrei com humor em ${num(he, 2)} e a regra funcionou.`);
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
      else if (s === -1 || m !== g.moeda) vender(r, p, 'sinal de saída');
      else r.status = `segurando ${m} (${pct(x)})`;
    } else {
      const m = g.moeda, p = P[m], v = S.velas[m]; if (!p || v.length < 3) continue;
      const s = sinal(g, v, v.length - 1);
      if (s === 1 && r.caixa > 5) {
        const val = r2(r.caixa * g.tamanho / 100), h = humorPara(m);
        r.caixa = r2(r.caixa - val); r.qtd = r6(val * (1 - CFG.taxa) / p); r.custo = p; r.moedaPos = m; r.operacoes++; r.ultimaOp = agora; r.humorEntrada = h;
        r.status = `comprou ${usd(val)} de ${m}`;
        r.fala = `Comprei ${usd(val)} de ${m} a ${usd(p)}. O preço ficou ${g.tipo === 'tendencia' ? 'acima' : 'abaixo'} da média e o humor das notícias está em ${num(h, 2)}.`;
        diario(r.id, r.fala); emitir('acao', { robo: r.id, tipo: 'compra', texto: `Comprei ${m}!` });
      } else if (!r.status.startsWith('lendo')) r.status = humorPara(m) < g.veto ? 'notícias ruins, fora' : 'observando ' + m;
      else if (Math.random() < 0.02) r.status = 'observando ' + m;
    }
  }
}

/* ======================= site ao vivo ======================= */
const clientes = new Set();
function emitir(tipo, dados) { const msg = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`; for (const c of clientes) c.write(msg); }
function resumo() {
  return {
    atualizado: agoraISO(), fonte, precos: { ...P }, humor: S.humor, estudos: S.estudos,
    proximoEstudoMin: Math.max(0, Math.round((S.ultimoEstudo + CFG.estudoMin * 60000 - Date.now()) / 60000)),
    velas: { BTC: S.velas.BTC.slice(-240).map(v => r2(v.c)), ETH: S.velas.ETH.slice(-240).map(v => r2(v.c)) },
    robos: S.robos, diario: S.diario.slice(-40), noticias: S.noticias.slice(-30), ia: !!CFG.gemini,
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
buscarNoticias();
setInterval(buscarNoticias, CFG.noticiasMin * 60000);
setInterval(decidir, CFG.decisaoSeg * 1000);
setInterval(() => { if (Date.now() - S.ultimoEstudo > CFG.estudoMin * 60000) estudar(); }, 60000);
setInterval(() => emitir('precos', { BTC: P.BTC, ETH: P.ETH, t: Date.now() }), 1000);
setInterval(() => emitir('estado', resumo()), 5000);
setInterval(salvar, 30000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { log('Salvando e desligando...'); await salvar(); process.exit(0); });
servidor.listen(CFG.porta, () => log(`Sala dos Robôs no ar: http://localhost:${CFG.porta}  (IA nas notícias: ${CFG.gemini ? 'ligada' : 'desligada, usando palavras-chave'})`));
