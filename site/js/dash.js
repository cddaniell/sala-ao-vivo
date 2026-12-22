// Painel completo do robô novo — tudo com dados REAIS vindos de /data.
const $ = id => document.getElementById(id);
const fmt = (n, c = 2) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const sgn = n => (n >= 0 ? '+' : '') + fmt(n);
const cls = n => n > 0 ? 'pos' : n < 0 ? 'neg' : '';
const hora = t => { if (!t) return '—'; const d = new Date(t * 1000); const z = x => String(x).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const dur = s => { s = Math.max(0, s | 0); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0; return h ? `${h}h ${m}m` : `${m}m`; };

function curva(cv, hist, virtual) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
  g.clearRect(0, 0, w, h);
  const pts = (hist || []).map(p => +p[1]);
  if (pts.length < 2) { g.fillStyle = '#5c6672'; g.font = '13px sans-serif'; g.textAlign = 'center'; g.fillText('curva aparece quando houver histórico', w / 2, h / 2); return; }
  let mn = Math.min(virtual, ...pts), mx = Math.max(virtual, ...pts); const pad = (mx - mn) * 0.12 || 1; mn -= pad; mx += pad;
  const X = i => 6 + i * (w - 12) / (pts.length - 1), Y = v => h - 8 - (v - mn) / (mx - mn) * (h - 16);
  // linha da base (US$ 1000)
  g.strokeStyle = '#2a333f'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, Y(virtual)); g.lineTo(w, Y(virtual)); g.stroke(); g.setLineDash([]);
  const sobe = pts[pts.length - 1] >= pts[0], cor = sobe ? '#16c784' : '#ea3943';
  const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, (sobe ? 'rgba(22,199,132,.28)' : 'rgba(234,57,67,.28)')); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.beginPath(); g.moveTo(X(0), Y(pts[0])); pts.forEach((v, i) => g.lineTo(X(i), Y(v)));
  g.lineTo(X(pts.length - 1), h); g.lineTo(X(0), h); g.closePath(); g.fillStyle = grad; g.fill();
  g.beginPath(); g.moveTo(X(0), Y(pts[0])); pts.forEach((v, i) => g.lineTo(X(i), Y(v))); g.strokeStyle = cor; g.lineWidth = 2; g.stroke();
}

function donut(svg, pct) {
  const p = Math.max(0, Math.min(100, pct));
  svg.innerHTML = `
   <circle cx="18" cy="18" r="15.9" fill="none" stroke="#0e1420" stroke-width="3.6"/>
   <circle cx="18" cy="18" r="15.9" fill="none" stroke="#f0b90b" stroke-width="3.6" stroke-linecap="round"
     stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="25" transform="rotate(-90 18 18)"/>
   <text x="18" y="19.5" text-anchor="middle" font-size="7" font-weight="700" fill="#eaecef">${Math.round(p)}%</text>`;
}

function barras(el, mapa, chaveNet = 'net') {
  const itens = Object.entries(mapa || {}).map(([nome, a]) => ({ nome, ...a }));
  if (!itens.length) { el.innerHTML = '<div class="vazio">sem dados ainda</div>'; return; }
  itens.sort((a, b) => b[chaveNet] - a[chaveNet]);
  const maxAbs = Math.max(1, ...itens.map(i => Math.abs(i[chaveNet])));
  el.innerHTML = itens.map(i => {
    const ac = i.trades ? Math.round(100 * i.wins / i.trades) : 0;
    const larg = Math.abs(i[chaveNet]) / maxAbs * 100, cor = i[chaveNet] >= 0 ? '#16c784' : '#ea3943';
    return `<div class="barrow"><span class="nm">${i.nome}</span>
      <span class="bar"><i style="width:${larg}%;background:${cor}"></i></span>
      <span class="vv"><b class="${cls(i[chaveNet])}">${sgn(i[chaveNet])}</b> · ${ac}% · ${i.trades}t</span></div>`;
  }).join('');
}

function render(d) {
  $('status').textContent = 'robô ao vivo';
  $('eq').textContent = 'US$ ' + fmt(d.equity);
  const r = d.retorno_pct || 0; const re = $('ret'); re.textContent = (r >= 0 ? '+' : '') + r.toFixed(2) + '%'; re.className = 'ret ' + cls(r);
  $('eqmini').textContent = `base US$ ${fmt(d.virtual, 0)} · pico US$ ${fmt(d.pico)} · realizado ${sgn(d.realizado)}`;
  curva($('curva'), d.equity_hist, d.virtual);
  const eh = d.equity_hist || [];
  $('curvamini').textContent = eh.length > 1 ? `${eh.length} pontos · início ${hora(eh[0][0])}` : 'aguardando histórico';

  const payoff = d.payoff == null ? '—' : d.payoff.toFixed(2);
  const kpis = [
    ['Realizado total', sgn(d.realizado), cls(d.realizado)],
    ['Hoje', sgn(d.realizado_hoje), cls(d.realizado_hoje)],
    ['Na semana', sgn(d.realizado_semana), cls(d.realizado_semana)],
    ['Drawdown', '-' + fmt(d.drawdown_pct) + '%', d.drawdown_pct > 0 ? 'neg' : ''],
    ['Trades fechados', d.trades, ''],
    ['Vitórias', d.wins, ''],
    ['Acerto', Math.round(d.acerto_pct) + '%', ''],
    ['Payoff', payoff, d.payoff == null ? '' : d.payoff >= 1.5 ? 'pos' : d.payoff < 1 ? 'neg' : ''],
    ['Expectativa/trade', sgn(d.expectativa), cls(d.expectativa)],
    ['Entradas', d.entradas, ''],
    ['Operando agora', `${d.abertas_n}/${d.max_open || '—'}`, ''],
    ['Ganho médio', sgn(d.avg_win), 'pos'],
  ];
  $('kpis').innerHTML = kpis.map(([k, v, c]) => `<div class="kpi"><div class="k">${k}</div><div class="v ${c}">${v}</div></div>`).join('');

  donut($('donut'), d.uso_pct);
  $('capinfo').innerHTML = `<b style="color:var(--txt)">${d.abertas_n}</b> de <b style="color:var(--txt)">${d.max_open || '—'}</b> vagas em uso<br>` +
    `risco ~1% do capital por trade<br>sem alavancagem · sem martingale`;

  // operando agora
  const ab = Object.entries(d.abertas || {});
  const tb = $('abertas').querySelector('tbody');
  if (!ab.length) { tb.innerHTML = '<tr><td colspan="6" class="vazio">nenhuma posição aberta agora — o robô está observando</td></tr>'; }
  else {
    tb.innerHTML = '<tr><th>Par</th><th>Estratégia</th><th>Entrada</th><th>Stop</th><th>Alvo</th><th>R:R · tempo</th></tr>' +
      ab.map(([s, m]) => {
        const rr = (m.entry - m.stop) ? ((m.tp - m.entry) / (m.entry - m.stop)) : 0;
        const t = m.entry_time ? dur(Date.now() / 1000 - m.entry_time) : '—';
        return `<tr><td class="ou">${s}</td><td>${m.strategy || ''}</td><td>${m.entry}</td>
          <td class="neg">${m.stop}</td><td class="pos">${m.tp}</td><td>${rr ? rr.toFixed(2) : '—'}:1 · ${t}</td></tr>`;
      }).join('');
  }

  // fechadas
  const hist = (d.history || []).slice().reverse();
  const tf = $('fechadas').querySelector('tbody');
  if (!hist.length) { tf.innerHTML = '<tr><td colspan="5" class="vazio">nenhuma operação fechada ainda</td></tr>'; }
  else {
    tf.innerHTML = '<tr><th>Quando</th><th>Par</th><th>Estratégia</th><th>Saída</th><th>Resultado</th></tr>' +
      hist.slice(0, 40).map(h => `<tr><td>${hora(h.t)}</td><td class="ou">${h.symbol}</td><td>${h.strategy || ''}</td>
        <td>${h.motivo === 'alvo' ? '🎯 alvo' : '🛑 stop'}</td><td class="${cls(h.net)}">${sgn(h.net)}</td></tr>`).join('');
  }

  barras($('porestr'), d.by_strategy);
  barras($('porpar'), d.by_symbol);
  $('rodape').innerHTML = `último ciclo do robô: ${hora(d.atualizado)} · atualiza sozinho · os operadores na sala 3D são enfeite;<br>os números e posições acima são 100% reais do robô na testnet. Dinheiro real só com autorização.`;
}

async function puxa() {
  try { const d = await (await fetch('/data', { cache: 'no-store' })).json(); render(d); }
  catch (e) { $('status').textContent = 'sem conexão com o robô (tentando de novo)'; }
}
puxa(); setInterval(puxa, 12000);
addEventListener('resize', puxa);
