// Gráficos simples em SVG: linha/área com cruz e dica, e barras com dica por barra.
// Sem dados, mostram claramente que ainda não há informação suficiente (nada de número inventado).
const NS = 'http://www.w3.org/2000/svg';
const sv = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const UP = '#34d399', DN = '#fb7185', GRADE = '#262a38', TXT = '#9aa0b4';

function dica(box) {
  let d = box.querySelector('.gDica');
  if (!d) { d = document.createElement('div'); d.className = 'gDica'; box.append(d); }
  return {
    mostrar(html, x, y) { d.innerHTML = html; d.style.display = 'block'; const w = box.clientWidth; d.style.left = Math.min(Math.max(4, x + 12), w - d.offsetWidth - 4) + 'px'; d.style.top = Math.max(0, y - d.offsetHeight - 10) + 'px'; },
    esconder() { d.style.display = 'none'; },
  };
}
export function vazio(box, texto = 'Ainda não há operações suficientes para este gráfico.') {
  box.textContent = ''; const p = document.createElement('p'); p.className = 'gVazio'; p.textContent = texto; box.append(p);
}
const escala = (a, b, c, d) => v => b === a ? (c + d) / 2 : c + (v - a) / (b - a) * (d - c);
function marcas(min, max, n = 4, passoMin = 0) {
  if (min === max) { min -= 1; max += 1; }
  const passo0 = Math.max(passoMin, (max - min) / n), mag = 10 ** Math.floor(Math.log10(passo0)), passo = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= passo0) || passo0;
  const out = []; for (let v = Math.ceil(min / passo) * passo; v <= max + 1e-9; v += passo) out.push(Math.round(v / passo) * passo);
  return out;
}
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// pontos: [{x (tempo ms), y}]. op: { fy, fx, cor, area, altura, rotulo, polaridade }
export function linha(box, pontos, op = {}) {
  if (!pontos || pontos.length < 2) return vazio(box, op.vazio);
  box.textContent = '';
  const W = Math.max(260, box.clientWidth), H = op.altura || 220, m = { e: 64, d: 12, t: 12, b: 26 };
  const xs = pontos.map(p => p.x), ys = pontos.map(p => p.y);
  let y0 = Math.min(...ys, op.zero === false ? Infinity : 0), y1 = Math.max(...ys, op.zero === false ? -Infinity : 0);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const tk = marcas(y0, y1); y0 = Math.min(y0, tk[0]); y1 = Math.max(y1, tk.at(-1));
  const X = escala(xs[0], xs.at(-1), m.e, W - m.d), Y = escala(y0, y1, H - m.b, m.t), fy = op.fy || (v => v.toFixed(2)), fx = op.fx || (t => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));
  const s = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': op.rotulo || 'gráfico de linha' });
  for (const v of tk) { s.append(sv('line', { x1: m.e, x2: W - m.d, y1: Y(v), y2: Y(v), stroke: v === 0 ? '#3d4357' : GRADE, 'stroke-width': 1 })); const t = sv('text', { x: m.e - 8, y: Y(v) + 4, 'text-anchor': 'end', fill: TXT, 'font-size': 11 }); t.textContent = fy(v); s.append(t); }
  const nx = Math.min(5, pontos.length); for (let k = 0; k < nx; k++) { const i = Math.round(k * (pontos.length - 1) / Math.max(1, nx - 1)), t = sv('text', { x: X(xs[i]), y: H - 6, 'text-anchor': k === 0 ? 'start' : k === nx - 1 ? 'end' : 'middle', fill: TXT, 'font-size': 11 }); t.textContent = fx(xs[i]); s.append(t); }
  const d = pontos.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const cor = op.cor || (op.polaridade ? (ys.at(-1) >= 0 ? UP : DN) : SERIES[0]);
  if (op.area) s.append(sv('path', { d: `${d}L${X(xs.at(-1))},${Y(Math.max(y0, Math.min(0, y1)))}L${X(xs[0])},${Y(Math.max(y0, Math.min(0, y1)))}Z`, fill: cor, 'fill-opacity': 0.14 }));
  s.append(sv('path', { d, fill: 'none', stroke: cor, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  const cruz = sv('line', { y1: m.t, y2: H - m.b, stroke: '#6c7288', 'stroke-dasharray': '3 3', visibility: 'hidden' }), pt = sv('circle', { r: 4.5, fill: cor, stroke: '#141721', 'stroke-width': 2, visibility: 'hidden' });
  s.append(cruz, pt); box.append(s);
  const dc = dica(box);
  const mover = e => {
    const r = s.getBoundingClientRect(), mx = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    let i = 0, best = Infinity; pontos.forEach((p, k) => { const dd = Math.abs(X(p.x) - mx); if (dd < best) { best = dd; i = k; } });
    const p = pontos[i]; cruz.setAttribute('x1', X(p.x)); cruz.setAttribute('x2', X(p.x)); pt.setAttribute('cx', X(p.x)); pt.setAttribute('cy', Y(p.y));
    cruz.setAttribute('visibility', 'visible'); pt.setAttribute('visibility', 'visible');
    dc.mostrar(`<b>${esc(fy(p.y))}</b><span>${esc(op.fxDica ? op.fxDica(p.x) : new Date(p.x).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</span>${p.extra ? `<span>${esc(p.extra)}</span>` : ''}`, X(p.x), Y(p.y));
  };
  s.addEventListener('pointermove', mover); s.addEventListener('pointerdown', mover);
  s.addEventListener('pointerleave', () => { cruz.setAttribute('visibility', 'hidden'); pt.setAttribute('visibility', 'hidden'); dc.esconder(); });
}

// itens: [{rotulo, valor, dica}]. op: { fy, polaridade (verde/vermelho pelo sinal), cor, horizontal, altura }
export function barras(box, itens, op = {}) {
  if (!itens || !itens.length) return vazio(box, op.vazio);
  box.textContent = '';
  const fy = op.fy || (v => v.toFixed(2)), cores = v => op.polaridade ? (v >= 0 ? UP : DN) : (op.cor || SERIES[0]);
  const dc = dica(box);
  if (op.horizontal) {
    const W = Math.max(260, box.clientWidth), lh = 26, H = itens.length * lh + 8, rot = Math.min(150, W * 0.32), val = 86;
    const vs = itens.map(i => i.valor), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), X = escala(lo, hi === lo ? lo + 1 : hi, rot + 6, W - val);
    const s = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': op.rotulo || 'gráfico de barras' });
    s.append(sv('line', { x1: X(0), x2: X(0), y1: 0, y2: H, stroke: '#3d4357' }));
    itens.forEach((it, k) => {
      const y = k * lh + 4, x0 = X(Math.min(0, it.valor)), x1 = X(Math.max(0, it.valor));
      const t = sv('text', { x: rot, y: y + 15, 'text-anchor': 'end', fill: '#eef0f6', 'font-size': 12 }); t.textContent = it.rotulo.length > 22 ? it.rotulo.slice(0, 21) + '…' : it.rotulo;
      const b = sv('rect', { x: x0, y: y + 4, width: Math.max(2, x1 - x0), height: lh - 10, rx: 3, fill: cores(it.valor) });
      const v = sv('text', { x: W - 4, y: y + 15, 'text-anchor': 'end', fill: TXT, 'font-size': 11.5 }); v.textContent = fy(it.valor);
      const alvo = sv('rect', { x: 0, y, width: W, height: lh, fill: 'transparent' });
      alvo.addEventListener('pointermove', e => { const r = s.getBoundingClientRect(); dc.mostrar(`<b>${esc(it.rotulo)}</b><span>${esc(fy(it.valor))}</span>${it.dica ? `<span>${esc(it.dica)}</span>` : ''}`, e.clientX - r.left, y + 4); });
      alvo.addEventListener('pointerleave', () => dc.esconder());
      if (it.ir) { alvo.style.cursor = 'pointer'; alvo.addEventListener('click', it.ir); }
      s.append(t, b, v, alvo);
    });
    box.append(s); return;
  }
  const W = Math.max(260, box.clientWidth), H = op.altura || 200, m = { e: 58, d: 8, t: 10, b: 24 };
  const vs = itens.map(i => i.valor); let lo = Math.min(0, ...vs), hi = Math.max(0, ...vs); if (lo === hi) hi = lo + 1;
  const tk = marcas(lo, hi, 4, op.inteiro ? 1 : 0); lo = Math.min(lo, tk[0]); hi = Math.max(hi, tk.at(-1));
  const Y = escala(lo, hi, H - m.b, m.t), bw = (W - m.e - m.d) / itens.length, gap = Math.min(6, bw * 0.25);
  const s = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': op.rotulo || 'gráfico de barras' });
  for (const v of tk) { s.append(sv('line', { x1: m.e, x2: W - m.d, y1: Y(v), y2: Y(v), stroke: v === 0 ? '#3d4357' : GRADE })); const t = sv('text', { x: m.e - 8, y: Y(v) + 4, 'text-anchor': 'end', fill: TXT, 'font-size': 11 }); t.textContent = fy(v); s.append(t); }
  const passoRot = Math.ceil(itens.length / Math.max(1, Math.floor((W - m.e) / 64)));
  itens.forEach((it, k) => {
    const x = m.e + k * bw + gap / 2, y0 = Y(Math.max(0, it.valor)), y1 = Y(Math.min(0, it.valor));
    s.append(sv('rect', { x, y: y0, width: Math.max(1, bw - gap), height: Math.max(1, y1 - y0), rx: Math.min(3, (bw - gap) / 2), fill: it.cor || cores(it.valor) }));
    if (k % passoRot === 0) { const t = sv('text', { x: x + (bw - gap) / 2, y: H - 6, 'text-anchor': 'middle', fill: TXT, 'font-size': 10.5 }); t.textContent = it.rotulo; s.append(t); }
    const alvo = sv('rect', { x: m.e + k * bw, y: m.t, width: bw, height: H - m.t - m.b, fill: 'transparent' });
    alvo.addEventListener('pointermove', e => { const r = s.getBoundingClientRect(); dc.mostrar(`<b>${esc(it.rotuloLongo || it.rotulo)}</b><span>${esc(fy(it.valor))}</span>${it.dica ? `<span>${esc(it.dica)}</span>` : ''}`, e.clientX - r.left, y0); });
    alvo.addEventListener('pointerleave', () => dc.esconder());
    s.append(alvo);
  });
  box.append(s);
}
