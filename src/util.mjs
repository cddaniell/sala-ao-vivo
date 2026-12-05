// Pequenas utilidades usadas em todo o servidor.
export const r2 = n => Math.round(n * 100) / 100;
export const r4 = n => Math.round(n * 1e4) / 1e4;
export const r6 = n => Math.round(n * 1e6) / 1e6;
export const usd = n => 'US$ ' + r2(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = n => (n >= 0 ? '+' : '') + (n * 100).toFixed(2).replace('.', ',') + '%';
export const num = (n, d = 1) => (+n).toFixed(d).replace('.', ',');
export const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
export const lim = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
export const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += Math.random(); return u - 3; };
export const sorteio = a => a[Math.floor(Math.random() * a.length)];
export const agoraISO = () => new Date().toISOString();
export const log = (...a) => console.log(new Date().toLocaleTimeString('pt-BR'), ...a);
export const hojeBR = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

export async function pegar(url, tipo = 'json', ms = 15000) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (sala-dos-robos)' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(url.split('?')[0] + ' -> ' + r.status);
  return tipo === 'json' ? r.json() : r.text();
}

export const limparXML = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
