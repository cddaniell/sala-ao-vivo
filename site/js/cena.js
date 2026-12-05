// Cena 3D isométrica: o escritório de um andar (pessoas de terno nas mesas, telões, estante, cidade
// pela janela) e o prédio inteiro com os 4 andares. Balões em HTML acompanham a cabeça de cada pessoa.
import * as THREE from 'three';
import { pessoa, POSES, cadeira, mesa, planta, estante, textura, malha, caixa, M } from './pessoas.js';
import { el, T, usd, sgn, pct, cls, NM, precoFmt } from './formato.js';

const OURO = 0xf5c542;

export function criarCena(palco, api) {
  const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const fraco = Math.min(innerWidth, innerHeight) < 500;
  R.setPixelRatio(Math.min(devicePixelRatio, fraco ? 1.5 : 2));
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.25;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.domElement.className = 'cena'; palco.prepend(R.domElement);
  const sc = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 400);
  sc.add(new THREE.HemisphereLight(0xd0d8ff, 0x3a2c20, 2.1));
  const sol = new THREE.DirectionalLight(0xfff1dc, 2.1); sol.position.set(-6, 14, 9); sol.castShadow = true;
  sol.shadow.mapSize.set(fraco ? 1024 : 2048, fraco ? 1024 : 2048); Object.assign(sol.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 }); sol.shadow.bias = -0.0005; sol.shadow.normalBias = 0.02;
  sc.add(sol, sol.target);
  const neon = (pai, x1, z1, x2, z2, y, cor = OURO) => { const L = Math.hypot(x2 - x1, z2 - z1); const o = malha(pai, caixa(L, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: cor }), (x1 + x2) / 2, y, (z1 + z2) / 2); o.rotation.y = -Math.atan2(z2 - z1, x2 - x1); o.castShadow = false; return o; };
  const plano = (pai, w, h, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; pai.add(m); return m; };

  /* =================== ESCRITÓRIO =================== */
  const W = 14, D = 10, HW = 3.2, escr = new THREE.Group(); sc.add(escr);
  // piso de madeira escura
  const piso = textura(1024, 1024); {
    const g = piso.g; g.fillStyle = '#2a201a'; g.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 1024; y += 64) for (let x = -((y / 64) % 3) * 120; x < 1024; x += 360) {
      const l = 22 + Math.random() * 10; g.fillStyle = `hsl(24,${22 + Math.random() * 8}%,${l * 0.6}%)`; g.fillRect(x + 2, y + 2, 356, 60);
      g.strokeStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 10, y + 12 + k * 12 + Math.random() * 4); g.bezierCurveTo(x + 120, y + 8 + k * 13, x + 240, y + 18 + k * 11, x + 350, y + 10 + k * 12); g.stroke(); }
    }
    piso.t.wrapS = piso.t.wrapT = THREE.RepeatWrapping; piso.t.repeat.set(W / 5, D / 5);
  }
  const chao = plano(escr, W, D, new THREE.MeshStandardMaterial({ map: piso.t, roughness: 0.55, metalness: 0.05 }), 0, 0.001, 0); chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true;
  malha(escr, caixa(W + 0.2, 0.3, D + 0.2), M(0x16171c), 0, -0.15, 0);
  // tapete sob as mesas
  const tap = textura(256, 256); { const g = tap.g; g.fillStyle = '#1b2233'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#2b3550'; g.lineWidth = 6; g.strokeRect(12, 12, 232, 232); g.strokeStyle = '#c9a43c55'; g.lineWidth = 2; g.strokeRect(24, 24, 208, 208); }
  const tapete = plano(escr, 9.6, 7.6, new THREE.MeshStandardMaterial({ map: tap.t, roughness: 1 }), -0.1, 0.006, 0.2); tapete.rotation.x = -Math.PI / 2; tapete.receiveShadow = true;
  // paredes
  const parede = M(0x1d1f27, { roughness: 0.9 });
  malha(escr, caixa(W, HW, 0.2), parede, 0, HW / 2, -D / 2 - 0.1);
  malha(escr, caixa(0.2, HW, D), parede, -W / 2 - 0.1, HW / 2, 0);
  malha(escr, caixa(W, 0.14, 0.04), M(0x101116), 0, 0.07, -D / 2 + 0.02); malha(escr, caixa(0.04, 0.14, D), M(0x101116), -W / 2 + 0.02, 0.07, 0);
  // janela com a cidade à noite (parede do fundo, à direita)
  const cid = textura(1024, 400); {
    const g = cid.g, gr = g.createLinearGradient(0, 0, 0, 400); gr.addColorStop(0, '#0b1230'); gr.addColorStop(0.6, '#1d1f45'); gr.addColorStop(1, '#3a2346'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 400);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`; g.fillRect(Math.random() * 1024, Math.random() * 160, 1.5, 1.5); }
    for (let camada = 0; camada < 2; camada++) for (let x = 0; x < 1024;) {
      const w = 40 + Math.random() * 70, h = 120 + Math.random() * (camada ? 200 : 140), y = 400 - h;
      g.fillStyle = camada ? '#0d0f1a' : '#171a2c'; g.fillRect(x, y, w, h);
      for (let yy = y + 8; yy < 396; yy += 12) for (let xx = x + 5; xx < x + w - 6; xx += 10) if (Math.random() < (camada ? 0.38 : 0.2)) { g.fillStyle = Math.random() < 0.75 ? '#ffd98a' : '#9fc7ff'; g.globalAlpha = 0.5 + Math.random() * 0.5; g.fillRect(xx, yy, 5, 6); g.globalAlpha = 1; }
      x += w + (camada ? 4 : 20);
    }
  }
  plano(escr, 5.2, 2, new THREE.MeshBasicMaterial({ map: cid.t }), 3.6, 1.85, -D / 2 + 0.005);
  malha(escr, caixa(5.4, 0.08, 0.1), M(0x0e0f13), 3.6, 0.82, -D / 2 + 0.04); malha(escr, caixa(5.4, 0.08, 0.1), M(0x0e0f13), 3.6, 2.88, -D / 2 + 0.04);
  for (let i = 0; i <= 4; i++) malha(escr, caixa(0.06, 2.1, 0.08), M(0x0e0f13), 1 + i * 1.3, 1.85, -D / 2 + 0.04);
  // telão do andar (parede do fundo, à esquerda)
  const telao = textura(1024, 512);
  malha(escr, caixa(4.6, 2.4, 0.1), M(0x050507), -2.9, 1.85, -D / 2 + 0.05);
  plano(escr, 4.4, 2.2, new THREE.MeshBasicMaterial({ map: telao.t }), -2.9, 1.85, -D / 2 + 0.105);
  // painel de mercado e logotipo (parede esquerda)
  const painel = textura(512, 640);
  malha(escr, caixa(0.08, 2.1, 1.7), M(0x050507), -W / 2 + 0.04, 1.75, -2.6);
  plano(escr, 1.6, 2, new THREE.MeshBasicMaterial({ map: painel.t }), -W / 2 + 0.085, 1.75, -2.6, Math.PI / 2);
  const logo = textura(256, 256); { const g = logo.g; g.strokeStyle = '#f5c542'; g.lineWidth = 14; g.lineCap = g.lineJoin = 'round'; g.shadowColor = '#f5c542'; g.shadowBlur = 20; g.strokeRect(30, 30, 196, 196); g.beginPath(); g.moveTo(60, 170); g.lineTo(105, 118); g.lineTo(140, 146); g.lineTo(196, 84); g.stroke(); g.beginPath(); g.moveTo(166, 84); g.lineTo(196, 84); g.lineTo(196, 114); g.stroke(); }
  plano(escr, 1.1, 1.1, new THREE.MeshBasicMaterial({ map: logo.t, transparent: true }), -W / 2 + 0.09, 2.1, -0.6, Math.PI / 2);
  estante(escr, -W / 2 + 0.25, 1.5, Math.PI / 2);
  // neon dourado nas bordas
  neon(escr, -W / 2, D / 2, W / 2, D / 2, 0.03); neon(escr, W / 2, D / 2, W / 2, -D / 2, 0.03);
  neon(escr, -W / 2, -D / 2 + 0.02, W / 2, -D / 2 + 0.02, HW); neon(escr, -W / 2 + 0.02, -D / 2, -W / 2 + 0.02, D / 2, HW);
  // decoração: plantas, sofá, mesa de centro, rack de servidores, bebedouro
  planta(escr, -W / 2 + 0.6, D / 2 - 0.6, 1.1); planta(escr, W / 2 - 0.6, -D / 2 + 0.6, 1.2); planta(escr, W / 2 - 0.6, D / 2 - 0.7, 0.9); planta(escr, -W / 2 + 0.6, -D / 2 + 0.6);
  { const s = new THREE.Group(); s.position.set(-W / 2 + 1, 0, 3.6); escr.add(s); const tec = M(0x3d4660, { roughness: 0.95 });
    malha(s, caixa(0.9, 0.42, 2.2), tec, 0, 0.3, 0); malha(s, caixa(0.25, 0.55, 2.2), tec, -0.35, 0.7, 0); for (const z of [-1.1, 1.1]) malha(s, caixa(0.9, 0.55, 0.2), tec, 0, 0.4, z);
    malha(s, caixa(0.7, 0.05, 1.1), M(0x3a2c22), 1.2, 0.42, 0); malha(s, caixa(0.06, 0.4, 0.06), M(0x15161a), 1.2, 0.2, 0);
    malha(s, caixa(0.25, 0.04, 0.3), M(0xd9d4c7), 1.15, 0.46, -0.2); }
  const leds = [];
  { const r = new THREE.Group(); r.position.set(W / 2 - 0.7, 0, -1.2); escr.add(r); malha(r, caixa(0.8, 2.3, 0.9), M(0x0f1015, { roughness: 0.4, metalness: 0.4 }), 0, 1.15, 0);
    for (let i = 0; i < 10; i++) { malha(r, caixa(0.02, 0.16, 0.8), M(0x1d1f27), -0.41, 0.3 + i * 0.2, 0); for (let j = 0; j < 3; j++) { const l = malha(r, caixa(0.01, 0.03, 0.05), new THREE.MeshBasicMaterial({ color: [0x34d399, 0xf5c542, 0x60a5fa][j] }), -0.425, 0.3 + i * 0.2, -0.3 + j * 0.1); leds.push(l); } } }
  { const b = new THREE.Group(); b.position.set(W / 2 - 0.6, 0, 1.6); escr.add(b); malha(b, caixa(0.5, 1.05, 0.5), M(0xe8e9ee), 0, 0.53, 0);
    malha(b, new THREE.CylinderGeometry(0.2, 0.2, 0.5, 16), M(0x7cc4ff, { transparent: true, opacity: 0.55, roughness: 0.1 }), 0, 1.31, 0); }
  // luz quente das luminárias de teto
  for (const [x, z] of [[-2.6, 0], [2.4, 0]]) { const l = new THREE.PointLight(0xffe2b0, 6, 9, 1.4); l.position.set(x, 3, z); escr.add(l); }

  /* ---------- pessoas e mesas do andar ---------- */
  const VAGAS = [[-2.6, -2.1], [2.4, -2.1], [-2.6, 1.8], [2.4, 1.8]];
  const grupoMesas = new THREE.Group(); escr.add(grupoMesas);
  let gente = [];
  const robos = () => api.estado()?.robos || [];
  const rb = id => robos().find(r => r.id === id);
  function montarAndar() {
    grupoMesas.clear(); gente.forEach(p => p.balao.remove()); gente = [];
    const rs = robos().filter(r => r.andar === api.andar());
    rs.forEach((r, i) => {
      const [x, z] = VAGAS[i % VAGAS.length], base = new THREE.Group(); base.position.set(x, 0, z); base.scale.setScalar(1.3); grupoMesas.add(base);
      cadeira(base); const m = mesa(base, new THREE.Color(r.cor).getHex()); const p = pessoa(r.id, new THREE.Color(r.cor).getHex()); base.add(p.g);
      base.traverse(o => { o.userData.id = r.id; });
      // anel de destaque no chão
      const anel = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.66, 40), new THREE.MeshBasicMaterial({ color: r.cor, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      anel.rotation.x = -Math.PI / 2; anel.position.set(0, 0.012, 0.1); base.add(anel);
      const balao = el('button', 'balao esp'); balao.style.setProperty('--c', r.cor); balao.onclick = () => api.escolher(r.id); palco.append(balao);
      gente.push({ id: r.id, base, m, p, anel, balao, fase: i * 1.7, pose: 'digitar', ate: 0, olhar: 0, flash: null, chave: '' });
    });
    atualizar();
  }

  /* ---------- telas ---------- */
  function linha(g, h, x0, y0, w, alt, cor, larg = 3) {
    if (!h || h.length < 2) return; const mn = Math.min(...h), mx = Math.max(...h), r = mx - mn || 1;
    const gr = g.createLinearGradient(0, y0, 0, y0 + alt); gr.addColorStop(0, cor + '55'); gr.addColorStop(1, cor + '00');
    g.beginPath(); h.forEach((p, i) => { const x = x0 + i * w / (h.length - 1), y = y0 + alt - (p - mn) / r * alt; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.lineWidth = larg; g.strokeStyle = cor; g.stroke(); g.lineTo(x0 + w, y0 + alt); g.lineTo(x0, y0 + alt); g.closePath(); g.fillStyle = gr; g.fill();
    return { mn, r };
  }
  function pintarTelao() {
    const S = api.estado(), g = telao.g, a = (S?.andares || []).find(x => x.n === api.andar()), v = a ? a.hoje + a.aberto : 0, mo = a?.moeda || 'BTC', h = S?.velas?.[mo] || [];
    const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#0b0f17'); gr.addColorStop(1, '#05070b'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#f5c542'; g.font = '700 30px Sora,sans-serif'; g.fillText(`ANDAR 0${a?.n || ''} · ${(a?.nome || '').toUpperCase()}`, 36, 56);
    g.fillStyle = '#9aa0b4'; g.font = '500 24px "Inter Tight",sans-serif'; g.fillText('resultado de hoje (fechado + aberto)', 36, 92);
    g.fillStyle = v >= 0 ? '#34d399' : '#fb7185'; g.font = '800 96px Sora,sans-serif'; g.fillText(sgn(v), 36, 190);
    if (h.length > 1) { linha(g, h, 36, 250, 600, 220, h.at(-1) >= h[0] ? '#34d399' : '#fb7185', 4); g.fillStyle = '#9aa0b4'; g.font = '500 22px "Inter Tight"'; g.fillText(`${NM[mo]} ${precoFmt(mo, h.at(-1))} · últimas 4 h`, 36, 494); }
    const rs = robos().filter(r => r.andar === api.andar()).sort((x, y) => y.patrimonio - x.patrimonio);
    g.fillStyle = '#9aa0b4'; g.font = '600 22px "Inter Tight"'; g.fillText('PLACAR DO ANDAR', 680, 250);
    rs.forEach((r, i) => { const y = 292 + i * 52; g.fillStyle = r.cor; g.beginPath(); g.arc(692, y - 8, 9, 0, 7); g.fill(); g.fillStyle = '#eef0f6'; g.font = '600 26px Sora'; g.fillText(r.nome, 712, y); const d = r.patrimonio - (S.inicial || 1000); g.fillStyle = d >= 0 ? '#34d399' : '#fb7185'; g.font = '700 24px Sora'; g.textAlign = 'right'; g.fillText(sgn(d), 990, y); g.textAlign = 'left'; });
    telao.t.needsUpdate = true;
  }
  function pintarPainel() {
    const S = api.estado(), g = painel.g; g.fillStyle = '#06080d'; g.fillRect(0, 0, 512, 640);
    g.fillStyle = '#f5c542'; g.font = '800 40px Sora'; g.fillText('MERCADO', 30, 64);
    ['BTC', 'ETH', 'XAU'].forEach((m, i) => { const y = 120 + i * 172, v = S?.precos?.[m] || 0, hu = S?.humor?.[m] || 0, h = (S?.velas?.[m] || []).slice(-90);
      g.fillStyle = '#9aa0b4'; g.font = '600 26px "Inter Tight"'; g.fillText(m === 'XAU' ? 'Ouro (XAUUSD)' : m === 'BTC' ? 'Bitcoin' : 'Ethereum', 30, y);
      g.fillStyle = '#eef0f6'; g.font = '800 40px Sora'; g.fillText(precoFmt(m, v), 30, y + 46);
      linha(g, h, 30, y + 62, 450, 60, h.at(-1) >= h[0] ? '#34d399' : '#fb7185', 2.5);
      g.fillStyle = hu >= 0 ? '#34d399' : '#fb7185'; g.font = '600 20px "Inter Tight"'; g.textAlign = 'right'; g.fillText(`humor ${hu >= 0 ? '+' : ''}${hu.toFixed(2)}`, 480, y); g.textAlign = 'left'; });
    painel.t.needsUpdate = true;
  }
  function pintarMesa(p) {
    const r = rb(p.id), S = api.estado(); if (!r) return;
    const mo = r.moedaPos || r.genoma?.moeda || 'BTC', h = (S?.velas?.[mo] || []).slice(-120), g = p.m.tela.g;
    g.fillStyle = '#070a10'; g.fillRect(0, 0, 512, 320);
    g.fillStyle = r.cor; g.fillRect(0, 0, 512, 6);
    g.fillStyle = '#eef0f6'; g.font = '700 30px Sora'; g.fillText(`${NM[mo]}`, 20, 48);
    g.fillStyle = '#9aa0b4'; g.font = '500 22px "Inter Tight"'; g.fillText(precoFmt(mo, h.at(-1) || 0), 120, 46);
    if (r.qtd > 0) { g.fillStyle = r.aberto >= 0 ? '#34d399' : '#fb7185'; g.font = '800 30px Sora'; g.textAlign = 'right'; g.fillText(sgn(r.aberto), 494, 48); g.textAlign = 'left'; }
    const L = linha(g, h, 16, 80, 480, 220, h.at(-1) >= h[0] ? '#34d399' : '#fb7185', 3);
    if (L && r.qtd > 0 && r.custo) { const y = 80 + 220 - (r.custo - L.mn) / L.r * 220; g.strokeStyle = '#f5c542'; g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.moveTo(16, y); g.lineTo(496, y); g.stroke(); g.setLineDash([]); g.fillStyle = '#f5c542'; g.font = '600 18px "Inter Tight"'; g.fillText('entrada', 20, y - 6); }
    p.m.tela.t.needsUpdate = true;
    const n = p.m.telaNb.g; n.fillStyle = '#0a0d14'; n.fillRect(0, 0, 256, 160); n.fillStyle = r.cor; n.font = '700 20px Sora'; n.fillText(r.nome, 12, 28); n.fillStyle = '#9aa0b4'; n.font = '14px "Inter Tight"'; T(r.status).match(/.{1,26}/g)?.slice(0, 3).forEach((l, i) => n.fillText(l, 12, 56 + i * 20)); p.m.telaNb.t.needsUpdate = true;
  }

  /* ---------- balões ---------- */
  function pintarBalao(p) {
    const r = rb(p.id); if (!r) return;
    const b = p.balao, agora = Date.now();
    let estado, valor, sub, tag = NM[r.moedaPos || r.genoma?.moeda] || '';
    if (p.flash && agora < p.flash.ate) { estado = p.flash.tipo; valor = p.flash.valor; sub = p.flash.sub; }
    else if (r.qtd > 0) { estado = r.aberto >= 0 ? 'up' : 'dn'; valor = sgn(r.aberto); sub = `${pct(r.abertoPct)} · em aberto`; }
    else if (r.situacao === 'sem sinal') { estado = 'esp'; valor = 'sem sinal'; sub = 'aguardando preço'; }
    else if (r.ultimoResultado && agora - r.ultimoResultado.t < 30 * 60000) { estado = 'esp'; valor = 'aguardando'; sub = `última: ${sgn(r.ultimoResultado.res)}`; }
    else { estado = 'esp'; valor = 'aguardando'; sub = T(r.status).slice(0, 28); }
    const chave = [estado, valor, sub, tag, r.id === api.selecionado()].join('|'); if (chave === p.chave) return; p.chave = chave;
    b.className = 'balao ' + estado + (r.id === api.selecionado() ? ' sel' : '') + (api.vista() !== 'escritorio' ? ' oculto' : '');
    b.textContent = '';
    const n = el('span', 'bn'); n.append(el('i'), r.nome, el('em', '', tag)); b.append(n, el('span', 'bv num', valor), el('span', 'bp', sub));
    b.setAttribute('aria-label', `${r.nome}: ${valor}, ${sub}`);
  }
  function atualizarBaloes() { gente.forEach(pintarBalao); }

  function acao(d) {
    const p = gente.find(x => x.id === d.robo); if (!p || api.vista() !== 'escritorio') return;
    const agora = Date.now();
    p.anel.material.opacity = 0.95; p.anel.scale.setScalar(1);
    if (d.tipo === 'venda') {
      const ganho = d.res >= 0; p.pose = ganho ? 'comemorar' : 'lamentar'; p.ate = agora + 2800;
      p.flash = { tipo: ganho ? 'up' : 'dn', valor: sgn(d.res), sub: `fechou ${NM[d.moeda]} · ${pct(d.pct)}`, ate: agora + 9000 };
      voar(p, (ganho ? '+' : '−') + usd(Math.abs(d.res)), ganho ? 'var(--up)' : 'var(--dn)');
    } else {
      p.pose = 'pensar'; p.ate = agora + 1600;
      p.flash = { tipo: 'flash', valor: `Comprou ${NM[d.moeda]}`, sub: `${usd(d.valor || 0)}${d.chance != null ? ` · chance ${Math.round(d.chance * 100)}%` : ''}`, ate: agora + 6000 };
      voar(p, 'Comprou ' + NM[d.moeda], 'var(--ouro)');
    }
    p.chave = ''; pintarBalao(p); p.balao.classList.remove('pop'); void p.balao.offsetWidth; p.balao.classList.add('pop');
  }
  function voar(p, texto, cor) { const f = el('div', 'voa', texto); f.style.color = cor; palco.append(f); p.voa = f; setTimeout(() => { f.remove(); if (p.voa === f) p.voa = null; }, 3300); }

  /* =================== PRÉDIO =================== */
  const predio = new THREE.Group(); predio.visible = false; sc.add(predio);
  const PW = 12, PD = 6.5, PH = 3.3, NA = 4, lajes = [], telasAndar = [], miniGrupos = [];
  const vidro = new THREE.MeshStandardMaterial({ color: 0x9cc1ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const borda = (g, w, h, d, y) => { const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: OURO })); e.position.y = y; g.add(e); return e; };
  for (let i = 0; i < NA; i++) {
    const g = new THREE.Group(); g.position.y = i * PH; predio.add(g); g.userData.andar = i + 1;
    const lj = malha(g, caixa(PW, 0.22, PD), M(0x2a2830), 0, 0.11, 0); lajes.push(lj); borda(g, PW, 0.22, PD, 0.11);
    malha(g, caixa(PW, PH - 0.22, 0.1), M(0x23252f), 0, PH / 2 + 0.11, -PD / 2); malha(g, caixa(0.1, PH - 0.22, PD), M(0x23252f), -PW / 2, PH / 2 + 0.11, 0);
    plano(g, PW, PH - 0.22, vidro, 0, PH / 2 + 0.11, PD / 2); plano(g, PD, PH - 0.22, vidro, PW / 2, PH / 2 + 0.11, 0, Math.PI / 2);
    for (let x = -PW / 2 + 2; x < PW / 2; x += 2) malha(g, caixa(0.05, PH - 0.22, 0.05), M(0x2d2f3a), x, PH / 2 + 0.11, PD / 2);
    const pf = plano(g, PW - 0.2, PD - 0.2, new THREE.MeshStandardMaterial({ map: piso.t, roughness: 0.6 }), 0, 0.225, 0); pf.rotation.x = -Math.PI / 2; pf.receiveShadow = true;
    const t = textura(256, 128); telasAndar.push(t); plano(g, 2.4, 1.2, new THREE.MeshBasicMaterial({ map: t.t }), PW / 2 - 2.2, 1.6, -PD / 2 + 0.06);
    const l = new THREE.PointLight(0xffe7c0, 5, 10, 1.2); l.position.set(0, PH - 0.4, 0); g.add(l);
    malha(g, caixa(PW - 1, 0.04, 0.25), new THREE.MeshBasicMaterial({ color: 0xfff3d6 }), 0, PH - 0.1, 0).castShadow = false;
    planta(g, -PW / 2 + 0.5, PD / 2 - 0.5, 0.8);
    const mini = new THREE.Group(); g.add(mini); miniGrupos.push(mini);
  }
  { const g = new THREE.Group(); g.position.y = NA * PH; predio.add(g); malha(g, caixa(PW, 0.22, PD), M(0x2a2830), 0, 0.11, 0); borda(g, PW, 0.22, PD, 0.11);
    malha(g, caixa(4.4, 0.25, 2.6), M(0x3fc5f0, { emissive: 0x1a6f8a, emissiveIntensity: 0.6, roughness: 0.1 }), 1.8, 0.3, 0.6);
    for (let i = 0; i < 4; i++) malha(g, caixa(0.5, 0.12, 1.2), M(0xf2f2f2), -4.2 + i * 0.8, 0.3, 1.8);
    [[-3.2, -2], [-1.2, -2.4]].forEach(([x, z]) => { malha(g, caixa(0.05, 1.3, 0.05), M(0xdddddd), x, 0.85, z); malha(g, new THREE.ConeGeometry(0.8, 0.4, 8), M(OURO), x, 1.6, z); });
    for (let x = -PW / 2; x <= PW / 2; x += 1) malha(g, caixa(0.04, 0.5, 0.04), M(0x888888), x, 0.45, PD / 2);
    neon(g, -PW / 2, PD / 2, PW / 2, PD / 2, 0.7);
    malha(g, caixa(0.08, 2.4, 0.08), M(0x999999), PW / 2 - 1, 1.3, -PD / 2 + 1); const lz = malha(g, new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 }), PW / 2 - 1, 2.55, -PD / 2 + 1); leds.push(lz); }
  // cidade em volta
  const jan = textura(128, 256); { const g = jan.g; g.fillStyle = '#0d0f16'; g.fillRect(0, 0, 128, 256); for (let y = 8; y < 256; y += 14) for (let x = 8; x < 128; x += 14) if (Math.random() < 0.35) { g.fillStyle = Math.random() < 0.7 ? '#f5d58a' : '#9fc4ff'; g.fillRect(x, y, 7, 8); } }
  const jm = new THREE.MeshStandardMaterial({ map: jan.t, emissive: 0xffffff, emissiveMap: jan.t, emissiveIntensity: 0.6 });
  for (let i = 0; i < 30; i++) { const w = 2 + Math.random() * 3, h = 4 + Math.random() * 18, a = Math.random() * Math.PI - Math.PI * 0.95, rr = 17 + Math.random() * 12; const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), jm); b.position.set(Math.cos(a) * rr, h / 2 - 0.3, Math.sin(a) * rr); predio.add(b); }
  malha(predio, caixa(90, 0.1, 90), M(0x101118), 0, -0.35, 0);
  let miniChave = '';
  function pintarPredio() {
    const S = api.estado(), A = S?.andares || [];
    A.forEach(a => { const t = telasAndar[a.n - 1]; if (!t) return; const g = t.g, v = a.hoje + a.aberto;
      g.fillStyle = v >= 0 ? '#0d3324' : '#3d1220'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#fff'; g.font = '700 22px Sora'; g.fillText(a.nome, 12, 32);
      g.font = '800 34px Sora'; g.fillStyle = v >= 0 ? '#34d399' : '#fb7185'; g.fillText(sgn(v), 12, 80); g.fillStyle = '#ddd'; g.font = '16px "Inter Tight"'; g.fillText(`${a.operando} operando · ${a.aguardando} aguardando`, 12, 112); t.t.needsUpdate = true; });
    const chave = robos().map(r => r.id + r.andar).join(); if (chave === miniChave) return; miniChave = chave;
    miniGrupos.forEach((mini, i) => { mini.clear(); robos().filter(r => r.andar === i + 1).forEach((r, k) => {
      const b = new THREE.Group(); b.position.set(-PW / 2 + 2 + k * 2.6, 0.22, -0.6); b.scale.setScalar(0.85); mini.add(b);
      cadeira(b); const p = pessoa(r.id, new THREE.Color(r.cor).getHex()); b.add(p.g); const ps = POSES.digitar;
      p.bracos.forEach(x => { x.ombro.rotation.x = ps.ombro; x.cot.rotation.x = ps.cot; x.ombro.rotation.z = x.s * ps.abre; });
      malha(b, caixa(1.4, 0.05, 0.7), M(0x3a2c22), 0, 0.73, 0.62); malha(b, caixa(0.6, 0.38, 0.03), M(0x0b0c10), 0, 1.0, 0.95);
      malha(b, caixa(0.56, 0.34, 0.01), new THREE.MeshBasicMaterial({ color: new THREE.Color(r.cor).multiplyScalar(0.7) }), 0, 1.0, 0.935);
      for (const s of [-1, 1]) malha(b, caixa(0.05, 0.72, 0.6), M(0x1c1d22), s * 0.65, 0.36, 0.62);
    }); });
  }

  /* =================== câmera e interação =================== */
  let az = 0.72, alvoAz = az, elv = 0.58, alvoElv = elv, zoom = 1, alvoZoom = 1;
  const alvo = new THREE.Vector3(0, 0.9, 0.2), alvoT = alvo.clone();
  function tamanho() { const w = palco.clientWidth, h = palco.clientHeight; R.setSize(w, h, false); cam.userData.asp = w / h; }
  new ResizeObserver(tamanho).observe(palco); tamanho();
  function aplicarCam() {
    const asp = cam.userData.asp || 1.6, base = api.vista() === 'predio' ? (asp < 1 ? 15 : 10.5) : (asp < 1 ? 8.4 : 5.6), s = base / zoom;
    cam.left = -s * asp; cam.right = s * asp; cam.top = s; cam.bottom = -s; cam.updateProjectionMatrix();
    const d = 60; cam.position.set(alvo.x + Math.cos(elv) * Math.sin(az) * d, alvo.y + Math.sin(elv) * d, alvo.z + Math.cos(elv) * Math.cos(az) * d); cam.lookAt(alvo);
  }
  let arraste = null;
  palco.addEventListener('pointerdown', e => { if (e.target.closest('button,.lista-andares,.hud,.balao')) return; arraste = { x: e.clientX, y: e.clientY, a: alvoAz, m: 0 }; });
  addEventListener('pointermove', e => { if (!arraste) return; const dx = e.clientX - arraste.x; arraste.m = Math.max(arraste.m, Math.abs(dx) + Math.abs(e.clientY - arraste.y)); alvoAz = Math.max(0.05, Math.min(1.5, arraste.a - dx * 0.006)); });
  addEventListener('pointerup', e => { if (arraste && arraste.m < 6) clique(e); arraste = null; });
  palco.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 4) return; e.preventDefault(); alvoZoom = Math.max(0.6, Math.min(2.8, alvoZoom * (e.deltaY > 0 ? 0.9 : 1.1))); }, { passive: false });
  document.getElementById('zMais').onclick = () => alvoZoom = Math.min(2.8, alvoZoom * 1.2);
  document.getElementById('zMenos').onclick = () => alvoZoom = Math.max(0.6, alvoZoom / 1.2);
  const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
  function clique(e) {
    const r = palco.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(pt, cam);
    if (api.vista() === 'predio') { const h = ray.intersectObjects(predio.children, true)[0]; if (h) { let o = h.object; while (o && o.parent !== predio) o = o.parent; if (o?.userData.andar) api.irAndar(o.userData.andar); } }
    else { const h = ray.intersectObjects(grupoMesas.children, true)[0]; if (h?.object.userData.id) api.escolher(h.object.userData.id); }
  }

  /* =================== animação =================== */
  const v3 = new THREE.Vector3(), quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const lerp = (a, b, k) => a + (b - a) * k;
  function animarPessoa(p, t, agora) {
    const r = rb(p.id), op = r?.situacao === 'operando';
    if (agora > p.ate) p.pose = op || Math.sin(t * 0.13 + p.fase) > -0.6 ? 'digitar' : 'pensar';
    const ps = POSES[p.pose], k = 0.12, dig = p.pose === 'digitar' && !quieto;
    const vel = op ? 15 : 9;
    p.p.bracos.forEach((b, i) => {
      // na pose "pensar", só uma mão vai ao queixo; a outra continua no teclado
      const q = ps.mao && i === 0 ? POSES.digitar : ps;
      const balanco = p.pose === 'comemorar' && !quieto ? Math.sin(t * 9 + i) * 0.15 : 0;
      const tecla = dig || (ps.mao && i === 0 && !quieto) ? Math.sin(t * vel + p.fase + i * 2.1) * 0.09 : 0;
      b.ombro.rotation.x = lerp(b.ombro.rotation.x, q.ombro + balanco, k);
      b.cot.rotation.x = lerp(b.cot.rotation.x, q.cot + tecla, k);
      b.ombro.rotation.z = lerp(b.ombro.rotation.z, b.s * q.abre, k);
    });
    // olha para o monitor de vez em quando
    if (!quieto && Math.random() < 0.004) p.olhar = p.olhar ? 0 : -0.55;
    p.p.cabeca.rotation.y = lerp(p.p.cabeca.rotation.y, p.pose === 'digitar' ? p.olhar + Math.sin(t * 0.7 + p.fase) * 0.08 : 0, 0.06);
    p.p.cabeca.rotation.x = lerp(p.p.cabeca.rotation.x, ps.cabeca, k);
    p.p.tronco.rotation.x = lerp(p.p.tronco.rotation.x, ps.tronco + (p.pose === 'comemorar' && !quieto ? Math.abs(Math.sin(t * 8)) * -0.05 : 0), k);
    p.p.g.position.y = p.pose === 'comemorar' && !quieto ? Math.abs(Math.sin(t * 8)) * 0.04 : lerp(p.p.g.position.y, 0, 0.2);
    if (p.anel.material.opacity > 0) { p.anel.material.opacity = Math.max(0, p.anel.material.opacity - 0.01); p.anel.scale.addScalar(0.015); }
    const sel = p.id === api.selecionado(); if (sel && p.anel.material.opacity < 0.4) { p.anel.material.opacity = 0.4; p.anel.scale.setScalar(1); }
  }
  function quadro(ms) {
    const t = ms / 1000, agora = Date.now();
    az = lerp(az, alvoAz, 0.12); elv = lerp(elv, alvoElv, 0.12); zoom = lerp(zoom, alvoZoom, 0.12); alvo.lerp(alvoT, 0.12); aplicarCam();
    if (api.vista() === 'escritorio') gente.forEach(p => animarPessoa(p, t, agora));
    if (!quieto) leds.forEach((l, i) => { l.visible = Math.sin(t * 3 + i * 1.7) > -0.3; });
    R.render(sc, cam);
    const W2 = palco.clientWidth, H2 = palco.clientHeight;
    if (api.vista() === 'escritorio') gente.forEach(p => {
      p.p.cabeca.getWorldPosition(v3); v3.y += 0.32; v3.project(cam);
      const x = (v3.x * 0.5 + 0.5) * W2, y = (-v3.y * 0.5 + 0.5) * H2;
      p.balao.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      if (p.flash && agora > p.flash.ate) { p.flash = null; p.chave = ''; pintarBalao(p); }
      if (p.voa) p.voa.style.transform = `translate(${x}px,${y - 60}px) translate(-50%,-100%)`;
    });
    requestAnimationFrame(quadro);
  }

  /* =================== API para a página =================== */
  let montado = '';
  function atualizar() {
    const chave = api.andar() + ':' + robos().filter(r => r.andar === api.andar()).map(r => r.id).join();
    if (chave !== montado && robos().length) { montado = chave; return montarAndar(); }
    if (api.vista() === 'escritorio') { pintarTelao(); pintarPainel(); gente.forEach(pintarMesa); atualizarBaloes(); }
    else pintarPredio();
  }
  function vista(v) {
    escr.visible = v === 'escritorio'; predio.visible = v === 'predio';
    gente.forEach(p => { p.chave = ''; p.balao.classList.toggle('oculto', v !== 'escritorio'); });
    alvoT.set(0, v === 'predio' ? 6.6 : 0.9, v === 'predio' ? 0 : 0.2); alvoAz = v === 'predio' ? 0.5 : 0.72; alvoElv = v === 'predio' ? 0.22 : 0.58; alvoZoom = 1;
    sol.shadow.camera.left = sol.shadow.camera.bottom = v === 'predio' ? -16 : -11; sol.shadow.camera.right = sol.shadow.camera.top = v === 'predio' ? 16 : 11; sol.shadow.camera.updateProjectionMatrix();
    sol.position.set(-6, v === 'predio' ? 30 : 14, 9); atualizar();
  }
  function marcar() { gente.forEach(p => { p.chave = ''; pintarBalao(p); }); }
  function andar() { montado = ''; atualizar(); }
  vista('escritorio'); requestAnimationFrame(quadro);
  return { atualizar, atualizarBaloes, acao, marcar, vista, andar };
}
