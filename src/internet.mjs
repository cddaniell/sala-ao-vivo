// Dicas da internet: procura nas manchetes (e, se configurado, em posts públicos do Instagram)
// frases que sugerem uma estratégia ("RSI sobrevendido", "rompeu a resistência", "golden cross"...).
// Cada dica vira uma hipótese na fila do Centro de Pesquisa. Nada é usado sem passar no teste.
import { CFG, MOEDAS } from './config.mjs';
import { S } from './estado.mjs';
import { TEMAS } from './noticias.mjs';
import { log } from './util.mjs';

const TERMOS = [
  [/\brsi\b|sobrevend|sobrecomprad|oversold|overbought|relative strength/i, 'rsi'],
  [/bollinger/i, 'bollinger'],
  [/golden cross|death cross|moving averages?|m[ée]dias? m[óo]ve(l|is)|\bema\s?\d|\bsma\s?\d|\bmacd\b|cruzamento/i, 'cruzamento'],
  [/breakout|breaks? (out|above)|rompe(u|imento)?|resist[eê]ncia|resistance|all-time high|m[áa]xima hist[óo]rica|donchian/i, 'donchian'],
  [/suporte|\bsupport\b|buy the dip|\bdip\b|pullback|corre[çc][ãa]o|correction|bounce|repique/i, 'reversao'],
  [/tend[eê]ncia de alta|uptrend|downtrend|trend line|linha de tend[eê]ncia|\btrend\b/i, 'tendencia'],
  [/momentum|rally|surge|dispar(a|ou)|arrancada/i, 'momentum'],
  [/volatil|\batr\b|keltner|squeeze/i, 'keltner'],
];

export function extrairDica(texto) {
  const t = String(texto || '');
  const fam = TERMOS.find(([re]) => re.test(t));
  if (!fam) return null;
  const moeda = MOEDAS.find(m => TEMAS[m]?.test(t)) || null;
  return { familia: fam[1], moeda };
}

function adicionar(fonte, texto, link) {
  const P = S.pesquisa; if (!P) return false;
  const chave = (fonte + texto).slice(0, 160);
  if (P.vistas.includes(chave)) return false;
  P.vistas.push(chave); if (P.vistas.length > 600) P.vistas.splice(0, P.vistas.length - 600);
  const d = extrairDica(texto); if (!d) return false;
  if (P.dicas.filter(x => x.status === 'na fila').length >= 25) return false;
  P.dicas.push({ id: ++P.seq, fonte, texto: texto.replace(/\s+/g, ' ').slice(0, 220), link: link || '', ...d, status: 'na fila', t: Date.now() });
  if (P.dicas.length > 80) P.dicas.splice(0, P.dicas.length - 80);
  return true;
}

// Instagram: só posts públicos, via Apify (precisa de APIFY_TOKEN e INSTAGRAM_PERFIS no config.env).
let ultimoInsta = 0;
async function instagram() {
  if (!CFG.apifyToken || !CFG.instagramPerfis.length || Date.now() - ultimoInsta < CFG.instagramHoras * 3600e3) return 0;
  ultimoInsta = Date.now();
  const r = await fetch(`https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(CFG.apifyToken)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(180000),
    body: JSON.stringify({ directUrls: CFG.instagramPerfis.map(p => `https://www.instagram.com/${p}/`), resultsType: 'posts', resultsLimit: 6, addParentData: false }) });
  if (!r.ok) throw new Error('Apify ' + r.status);
  const posts = await r.json(); let n = 0;
  for (const p of Array.isArray(posts) ? posts : []) if (p.caption && adicionar('@' + (p.ownerUsername || 'instagram'), p.caption, p.url)) n++;
  return n;
}

export async function buscarDicas() {
  if (!S.pesquisa) return;
  let n = 0;
  for (const x of (S.noticias || []).slice(-60)) if (adicionar(x.fonte || 'notícia', x.titulo, x.link)) n++;
  try { const k = await instagram(); if (k) log(`Instagram: ${k} dicas novas para testar.`); n += k; }
  catch (e) { log('Instagram (Apify) falhou, sigo sem ele:', e.message); }
  if (n) log(`Dicas: ${n} novas na fila do Centro de Pesquisa.`);
}
