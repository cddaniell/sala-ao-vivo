// Formatação e pequenos utilitários de interface.
export const $ = id => document.getElementById(id);
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
export const T = v => String(v ?? '');
export const usd = (n, d = 2) => 'US$ ' + (+n || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const sgn = n => (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + usd(Math.abs(n));
export const pct = (n, d = 2) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs((+n || 0) * 100).toFixed(d).replace('.', ',') + '%';
export const cls = n => n > 0.005 ? 'up' : n < -0.005 ? 'dn' : '';
export const num = (n, d = 1) => (+n || 0).toFixed(d).replace('.', ',');
export const ago = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return isNaN(m) ? '' : m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`; };
export const hora = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }); };
export const NM = { BTC: 'BTC', ETH: 'ETH', XAU: 'Ouro', SOL: 'SOL', DOGE: 'DOGE', BNB: 'BNB' };
export const NOME_LONGO = { BTC: 'Bitcoin', ETH: 'Ethereum', XAU: 'Ouro (XAUUSD)', SOL: 'Solana', DOGE: 'Dogecoin', BNB: 'BNB', MACRO: 'Economia' };
export const precoFmt = (m, v) => usd(v, m === 'BTC' ? 0 : m === 'DOGE' ? 4 : 2);
export const iniciais = nome => T(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 2).toUpperCase();
export function sparkline(cv, dados, cor) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height; g.clearRect(0, 0, w, h);
  if (!dados || dados.length < 2) return;
  const mn = Math.min(...dados), mx = Math.max(...dados), r = mx - mn || 1;
  g.beginPath(); dados.forEach((p, i) => { const x = i * (w - 2) / (dados.length - 1) + 1, y = h - 2 - (p - mn) / r * (h - 4); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.strokeStyle = cor; g.lineWidth = 1.6; g.stroke();
}
