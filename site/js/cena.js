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
  // Cada andar tem o próprio ambiente: loft industrial (Bitcoin), futurista (Ethereum),
  // clássico de luxo (Ouro) e laboratório high-tech. O cenário é remontado ao trocar de andar.
  const W = 14, D = 10, HW = 3.2, escr = new THREE.Group(); sc.add(escr);
  const amb = new THREE.Group(); escr.add(amb);
  const telao = textura(1024, 512), painel = textura(512, 640);
  let ledsEscr = [];
  const leds = [];
  const ruido = (g, w, h, n, cor, tam = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = cor(); g.fillRect(Math.random() * w, Math.random() * h, tam, tam); } };
  const repetir = (t, rx, ry) => { t.t.wrapS = t.t.wrapT = THREE.RepeatWrapping; t.t.repeat.set(rx, ry); return t; };
  const PISOS = {
    madeira(base = 24) { const t = textura(1024, 1024), g = t.g; g.fillStyle = '#2a201a'; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 1024; y += 64) for (let x = -((y / 64) % 3) * 120; x < 1024; x += 360) {
        g.fillStyle = `hsl(${base},${22 + Math.random() * 8}%,${(22 + Math.random() * 10) * 0.6}%)`; g.fillRect(x + 2, y + 2, 356, 60);
        g.strokeStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 10, y + 12 + k * 12 + Math.random() * 4); g.bezierCurveTo(x + 120, y + 8 + k * 13, x + 240, y + 18 + k * 11, x + 350, y + 10 + k * 12); g.stroke(); } }
      return repetir(t, W / 5, D / 5); },
    concreto() { const t = textura(512, 512), g = t.g; g.fillStyle = '#4a4c52'; g.fillRect(0, 0, 512, 512);
      ruido(g, 512, 512, 9000, () => `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.08})`, 3);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, 512, 512); return repetir(t, W / 3.5, D / 3.5); },
    neon(cor) { const t = textura(512, 512), g = t.g; g.fillStyle = '#0c0d18'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `hsl(240,25%,${7 + Math.random() * 4}%)`; g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122); }
      g.strokeStyle = cor; g.globalAlpha = 0.45; g.lineWidth = 2; for (let i = 0; i <= 512; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); } g.globalAlpha = 1;
      return repetir(t, W / 4, D / 4); },
    marmore() { const t = textura(1024, 1024), g = t.g; g.fillStyle = '#e6dfd2'; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(120,110,95,${0.08 + Math.random() * 0.2})`; g.lineWidth = 0.6 + Math.random() * 2; g.beginPath(); let x = Math.random() * 1024, y = Math.random() * 1024; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (Math.random() - 0.3) * 140; y += (Math.random() - 0.5) * 140; g.lineTo(x, y); } g.stroke(); }
      g.strokeStyle = 'rgba(90,80,60,.35)'; g.lineWidth = 3; for (let i = 0; i <= 1024; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1024); g.moveTo(0, i); g.lineTo(1024, i); g.stroke(); }
      return repetir(t, W / 6, D / 6); },
    branco() { const t = textura(512, 512), g = t.g; g.fillStyle = '#d9dde3'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = `hsl(215,12%,${84 + Math.random() * 5}%)`; g.fillRect(i * 256 + 2, j * 256 + 2, 252, 252); }
      return repetir(t, W / 2.5, D / 2.5); },
  };
  const PAREDES = {
    tijolo() { const t = textura(512, 512), g = t.g; g.fillStyle = '#3b2620'; g.fillRect(0, 0, 512, 512);
      for (let y = 0, l = 0; y < 512; y += 32, l++) for (let x = (l % 2) * -32; x < 512; x += 64) { g.fillStyle = `hsl(${10 + Math.random() * 10},${38 + Math.random() * 15}%,${22 + Math.random() * 10}%)`; g.fillRect(x + 2, y + 2, 60, 28); }
      return repetir(t, W / 3, HW / 3); },
    faixas(cor) { const t = textura(512, 256), g = t.g; g.fillStyle = '#12142a'; g.fillRect(0, 0, 512, 256);
      for (let x = 0; x < 512; x += 64) { g.fillStyle = '#181b36'; g.fillRect(x + 4, 0, 56, 256); } g.fillStyle = cor; g.globalAlpha = 0.5; for (let x = 62; x < 512; x += 128) g.fillRect(x, 0, 3, 256); g.globalAlpha = 1;
      return repetir(t, W / 4, 1); },
    lambri() { const t = textura(512, 512), g = t.g; g.fillStyle = '#1e3328'; g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#3b2618'; g.fillRect(0, 300, 512, 212); g.strokeStyle = '#2a1a10'; g.lineWidth = 6; for (let x = 0; x < 512; x += 128) g.strokeRect(x + 14, 320, 100, 170);
      g.fillStyle = '#b8902f'; g.fillRect(0, 292, 512, 8); g.strokeStyle = 'rgba(184,144,47,.25)'; g.lineWidth = 3; for (let x = 0; x < 512; x += 128) g.strokeRect(x + 14, 30, 100, 240);
      return repetir(t, W / 3, 1); },
    claro() { const t = textura(256, 256), g = t.g; g.fillStyle = '#c9ced6'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#bfc5ce'; g.fillRect(0, 0, 256, 6); return repetir(t, W / 2, 1); },
  };
  const CEUS = { // cores do céu pela janela
    entardecer: ['#2a1630', '#7a3b2a', '#f08a3c'], noite: ['#090a24', '#1d1a4a', '#4b2a6e'], dourado: ['#1c1530', '#6b3f2a', '#e0a050'], dia: ['#0f2a4a', '#2f6e9a', '#8fd0e0'],
  };
  const TEMAS = {
    1: { nome: 'Loft industrial', piso: () => PISOS.concreto(), parede: () => PAREDES.tijolo(), neon: 0xf7931a, tapete: ['#1d1e22', '#f7931a'], luz: 0xffc58a, ceu: 'entardecer', sofa: 0x5a3a24, exp: 1.25, extra: 'industrial' },
    2: { nome: 'Futurista', piso: () => PISOS.neon('#8b8cf8'), parede: () => PAREDES.faixas('#8b8cf8'), neon: 0x8b8cf8, tapete: null, luz: 0xb9b8ff, ceu: 'noite', sofa: 0xe9e9f2, exp: 1.3, extra: 'holograma' },
    3: { nome: 'Clássico de luxo', piso: () => PISOS.marmore(), parede: () => PAREDES.lambri(), neon: 0xf5c542, tapete: ['#5a1420', '#d4af37'], luz: 0xffd99a, ceu: 'dourado', sofa: 0x234a36, exp: 1.05, extra: 'cofre' },
    4: { nome: 'Laboratório', piso: () => PISOS.branco(), parede: () => PAREDES.claro(), neon: 0x34d399, tapete: null, luz: 0xe6f6ff, ceu: 'dia', sofa: 0x37474f, exp: 0.95, extra: 'lab' },
  };
  const pisoPredio = PISOS.madeira();
  const cidade = (ceu) => { const t = textura(1024, 400), g = t.g, gr = g.createLinearGradient(0, 0, 0, 400); CEUS[ceu].forEach((c, i) => gr.addColorStop(i / 2, c)); g.fillStyle = gr; g.fillRect(0, 0, 1024, 400);
    if (ceu !== 'dia') for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`; g.fillRect(Math.random() * 1024, Math.random() * 140, 1.5, 1.5); }
    for (let camada = 0; camada < 2; camada++) for (let x = 0; x < 1024;) {
      const w = 40 + Math.random() * 70, h = 120 + Math.random() * (camada ? 200 : 140), y = 400 - h;
      g.fillStyle = ceu === 'dia' ? (camada ? '#33475c' : '#5a7389') : camada ? '#0d0f1a' : '#171a2c'; g.fillRect(x, y, w, h);
      for (let yy = y + 8; yy < 396; yy += 12) for (let xx = x + 5; xx < x + w - 6; xx += 10) if (Math.random() < (ceu === 'dia' ? 0.12 : camada ? 0.38 : 0.2)) { g.fillStyle = ceu === 'dia' ? '#9fc7e8' : Math.random() < 0.75 ? '#ffd98a' : '#9fc7ff'; g.globalAlpha = 0.5 + Math.random() * 0.5; g.fillRect(xx, yy, 5, 6); g.globalAlpha = 1; }
      x += w + (camada ? 4 : 20);
    } return t; };
  const hex = c => '#' + new THREE.Color(c).getHexString();

  function montarAmbiente(n) {
    const T = TEMAS[n] || TEMAS[1];
    amb.traverse(o => { if (o.material?.map && o.material.map !== telao.t && o.material.map !== painel.t) o.material.map.dispose(); });
    amb.clear(); ledsEscr = [];
    R.toneMappingExposure = T.exp;
    const chao = plano(amb, W, D, new THREE.MeshStandardMaterial({ map: T.piso().t, roughness: n === 2 ? 0.25 : n === 3 ? 0.3 : 0.6, metalness: n === 2 ? 0.3 : 0.05 }), 0, 0.001, 0); chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true;
    malha(amb, caixa(W + 0.2, 0.3, D + 0.2), M(0x16171c), 0, -0.15, 0);
    if (T.tapete) { const tap = textura(256, 256), g = tap.g; g.fillStyle = T.tapete[0]; g.fillRect(0, 0, 256, 256); g.strokeStyle = T.tapete[1]; g.globalAlpha = 0.7; g.lineWidth = 5; g.strokeRect(12, 12, 232, 232); g.lineWidth = 2; g.strokeRect(24, 24, 208, 208); g.globalAlpha = 1;
      const tp = plano(amb, 9.6, 7.6, new THREE.MeshStandardMaterial({ map: tap.t, roughness: 1 }), -0.1, 0.006, 0.2); tp.rotation.x = -Math.PI / 2; tp.receiveShadow = true; }
    // paredes com textura do tema
    const tf = T.parede(), tl = T.parede(); tl.t.repeat.set(D / (W / tf.t.repeat.x), tf.t.repeat.y);
    malha(amb, caixa(W, HW, 0.2), new THREE.MeshStandardMaterial({ map: tf.t, roughness: 0.9 }), 0, HW / 2, -D / 2 - 0.1);
    malha(amb, caixa(0.2, HW, D), new THREE.MeshStandardMaterial({ map: tl.t, roughness: 0.9 }), -W / 2 - 0.1, HW / 2, 0);
    // janela
    plano(amb, 5.2, 2, new THREE.MeshBasicMaterial({ map: cidade(T.ceu).t }), 3.6, 1.85, -D / 2 + 0.005);
    const caix = M(n === 3 ? 0x3b2618 : n === 4 ? 0xe9edf2 : 0x0e0f13);
    malha(amb, caixa(5.4, 0.08, 0.1), caix, 3.6, 0.82, -D / 2 + 0.04); malha(amb, caixa(5.4, 0.08, 0.1), caix, 3.6, 2.88, -D / 2 + 0.04);
    for (let i = 0; i <= 4; i++) malha(amb, caixa(0.06, 2.1, 0.08), caix, 1 + i * 1.3, 1.85, -D / 2 + 0.04);
    // telão do andar e painel de setores
    malha(amb, caixa(4.6, 2.4, 0.1), M(n === 3 ? 0x2a1a10 : 0x050507), -2.9, 1.85, -D / 2 + 0.05);
    plano(amb, 4.4, 2.2, new THREE.MeshBasicMaterial({ map: telao.t }), -2.9, 1.85, -D / 2 + 0.105);
    malha(amb, caixa(0.08, 2.75, 2.3), M(0x050507), -W / 2 + 0.04, 1.65, -2.55);
    plano(amb, 2.16, 2.7, new THREE.MeshBasicMaterial({ map: painel.t }), -W / 2 + 0.085, 1.65, -2.55, Math.PI / 2);
    const logo = textura(256, 256); { const g = logo.g, c = hex(T.neon); g.strokeStyle = c; g.lineWidth = 14; g.lineCap = g.lineJoin = 'round'; g.shadowColor = c; g.shadowBlur = 20; g.strokeRect(30, 30, 196, 196); g.beginPath(); g.moveTo(60, 170); g.lineTo(105, 118); g.lineTo(140, 146); g.lineTo(196, 84); g.stroke(); g.beginPath(); g.moveTo(166, 84); g.lineTo(196, 84); g.lineTo(196, 114); g.stroke(); }
    plano(amb, 1.1, 1.1, new THREE.MeshBasicMaterial({ map: logo.t, transparent: true }), -W / 2 + 0.09, 2.1, -0.6, Math.PI / 2);
    estante(amb, -W / 2 + 0.25, 1.5, Math.PI / 2);
    // neon do tema nas bordas
    neon(amb, -W / 2, D / 2, W / 2, D / 2, 0.03, T.neon); neon(amb, W / 2, D / 2, W / 2, -D / 2, 0.03, T.neon);
    neon(amb, -W / 2, -D / 2 + 0.02, W / 2, -D / 2 + 0.02, HW, T.neon); neon(amb, -W / 2 + 0.02, -D / 2, -W / 2 + 0.02, D / 2, HW, T.neon);
    // plantas, sofá, rack e bebedouro com as cores do tema
    planta(amb, -W / 2 + 0.6, D / 2 - 0.6, 1.1); planta(amb, W / 2 - 0.6, -D / 2 + 0.6, 1.2); planta(amb, W / 2 - 0.6, D / 2 - 0.7, 0.9); planta(amb, -W / 2 + 0.6, -D / 2 + 0.6);
    { const s = new THREE.Group(); s.position.set(-W / 2 + 1, 0, 3.6); amb.add(s); const tec = M(T.sofa, { roughness: n === 1 ? 0.5 : 0.95 });
      malha(s, caixa(0.9, 0.42, 2.2), tec, 0, 0.3, 0); malha(s, caixa(0.25, 0.55, 2.2), tec, -0.35, 0.7, 0); for (const z of [-1.1, 1.1]) malha(s, caixa(0.9, 0.55, 0.2), tec, 0, 0.4, z);
      malha(s, caixa(0.7, 0.05, 1.1), M(n === 4 ? 0xf2f4f7 : 0x3a2c22), 1.2, 0.42, 0); malha(s, caixa(0.06, 0.4, 0.06), M(0x15161a), 1.2, 0.2, 0); malha(s, caixa(0.25, 0.04, 0.3), M(0xd9d4c7), 1.15, 0.46, -0.2); }
    { const r = new THREE.Group(); r.position.set(W / 2 - 0.7, 0, -1.2); amb.add(r); malha(r, caixa(0.8, 2.3, 0.9), M(0x0f1015, { roughness: 0.4, metalness: 0.4 }), 0, 1.15, 0);
      for (let i = 0; i < 10; i++) { malha(r, caixa(0.02, 0.16, 0.8), M(0x1d1f27), -0.41, 0.3 + i * 0.2, 0); for (let j = 0; j < 3; j++) ledsEscr.push(malha(r, caixa(0.01, 0.03, 0.05), new THREE.MeshBasicMaterial({ color: [T.neon, 0xf5c542, 0x60a5fa][j] }), -0.425, 0.3 + i * 0.2, -0.3 + j * 0.1)); } }
    { const b = new THREE.Group(); b.position.set(W / 2 - 0.6, 0, 1.6); amb.add(b); malha(b, caixa(0.5, 1.05, 0.5), M(0xe8e9ee), 0, 0.53, 0); malha(b, new THREE.CylinderGeometry(0.2, 0.2, 0.5, 16), M(0x7cc4ff, { transparent: true, opacity: 0.55, roughness: 0.1 }), 0, 1.31, 0); }
    // detalhes próprios de cada andar
    if (T.extra === 'industrial') { // tubulação no alto das paredes e luminárias pendentes
      const metal = M(0x2b2d33, { metalness: 0.7, roughness: 0.4 });
      for (const y of [2.75, 2.95]) { const t = malha(amb, new THREE.CylinderGeometry(0.06, 0.06, W, 10), metal, 0, y, -D / 2 + 0.25); t.rotation.z = Math.PI / 2; }
      for (const [x, z] of [[-2.6, -2.1], [2.4, -2.1], [-2.6, 1.8], [2.4, 1.8]]) { malha(amb, new THREE.CylinderGeometry(0.008, 0.008, 1.0, 4), metal, x, 2.7, z + 0.7); malha(amb, new THREE.ConeGeometry(0.25, 0.22, 16, 1, true), M(0x1b1c20, { side: THREE.DoubleSide, metalness: 0.6 }), x, 2.15, z + 0.7); malha(amb, new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc070 }), x, 2.05, z + 0.7); }
      const placa = textura(512, 128); { const g = placa.g; g.font = '800 72px Sora,sans-serif'; g.fillStyle = '#f7931a'; g.shadowColor = '#f7931a'; g.shadowBlur = 24; g.fillText('₿ BITCOIN', 40, 92); }
      plano(amb, 2.4, 0.6, new THREE.MeshBasicMaterial({ map: placa.t, transparent: true }), -W / 2 + 0.1, 2.7, 2.2, Math.PI / 2);
    }
    if (T.extra === 'holograma') { // diamante do Ethereum flutuando e faixas de luz no chão
      const d = malha(amb, new THREE.OctahedronGeometry(0.6, 0), new THREE.MeshStandardMaterial({ color: 0x8b8cf8, emissive: 0x5b5cf0, emissiveIntensity: 0.9, transparent: true, opacity: 0.75, metalness: 0.3, roughness: 0.2 }), -W / 2 + 1.6, 1.7, 3.6); d.scale.y = 1.6; d.castShadow = false; d.userData.gira = true;
      malha(amb, new THREE.CylinderGeometry(0.5, 0.6, 0.12, 24), M(0x1a1b2e, { metalness: 0.6 }), -W / 2 + 1.6, 0.06, 3.6);
      for (const z of [-3.6, 3.9]) neon(amb, -W / 2 + 0.4, z, W / 2 - 0.4, z, 0.01, 0x22d3ee);
    }
    if (T.extra === 'cofre') { // pilha de barras de ouro num pedestal e lustre
      const ouro = M(0xd4af37, { metalness: 0.9, roughness: 0.25, emissive: 0x3a2a00, emissiveIntensity: 0.4 });
      const ped = new THREE.Group(); ped.position.set(-W / 2 + 2.6, 0, 3.6); amb.add(ped); malha(ped, caixa(0.8, 0.9, 0.8), M(0x2a1a10, { roughness: 0.4 }), 0, 0.45, 0);
      for (let c = 0; c < 3; c++) for (let i = 0; i < 3 - c; i++) malha(ped, caixa(0.22, 0.08, 0.11), ouro, -0.12 + i * 0.24 + c * 0.12, 0.94 + c * 0.08, 0);
      for (const [x, z] of [[-W / 2 + 2.2, 2.4]]) { malha(amb, new THREE.TorusGeometry(0.5, 0.03, 8, 24), ouro, x, 2.7, z).rotation.x = Math.PI / 2; for (let i = 0; i < 8; i++) malha(amb, new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1c0 }), x + Math.cos(i * 0.785) * 0.5, 2.62, z + Math.sin(i * 0.785) * 0.5); }
    }
    if (T.extra === 'lab') { // quadro branco com fórmulas e bancada
      const q = textura(512, 320); { const g = q.g; g.fillStyle = '#f7f9fb'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#1f6f5a'; g.font = '600 30px "Inter Tight",sans-serif'; ['p = 1/(1+e^-w·x)', 'nota = ret − ½·queda', 'RSI = 100 − 100/(1+RS)', 'walk-forward: A → B → C'].forEach((t, i) => g.fillText(t, 24, 60 + i * 66)); g.strokeStyle = '#34d399'; g.lineWidth = 3; g.beginPath(); g.moveTo(330, 300); for (let x = 330; x < 500; x += 10) g.lineTo(x, 300 - Math.pow((x - 330) / 170, 2) * 120 - Math.random() * 8); g.stroke(); }
      malha(amb, caixa(0.06, 1.3, 2.1), M(0x9aa3ad), -W / 2 + 0.05, 1.8, 2.6); plano(amb, 2, 1.2, new THREE.MeshBasicMaterial({ map: q.t }), -W / 2 + 0.09, 1.8, 2.6, Math.PI / 2);
      const bancada = new THREE.Group(); bancada.position.set(W / 2 - 1.2, 0, 3.3); amb.add(bancada); malha(bancada, caixa(1.2, 0.9, 2), M(0xf2f4f7), 0, 0.45, 0);
      for (let i = 0; i < 3; i++) malha(bancada, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 10), M([0x34d399, 0x60a5fa, 0xf5c542][i], { transparent: true, opacity: 0.7, emissive: [0x34d399, 0x60a5fa, 0xf5c542][i], emissiveIntensity: 0.4 }), -0.2, 1.05, -0.5 + i * 0.5);
    }
    for (const [x, z] of [[-2.6, 0], [2.4, 0]]) { const l = new THREE.PointLight(T.luz, 6, 9, 1.4); l.position.set(x, 3, z); amb.add(l); }
    leds.length = 0; leds.push(...ledsEscr, ...ledsPredio);
    girando = []; amb.traverse(o => { if (o.userData.gira) girando.push(o); });
  }
  let girando = [];
  const ledsPredio = [];

  /* ---------- pessoas e mesas do andar ---------- */
  const VAGAS = [[-2.6, -2.1], [2.4, -2.1], [-2.6, 1.8], [2.4, 1.8]];
  const grupoMesas = new THREE.Group(); escr.add(grupoMesas);
  let gente = [];
  const robos = () => api.estado()?.robos || [];
  const rb = id => robos().find(r => r.id === id);
  let ambAtual = 0;
  function montarAndar() {
    if (ambAtual !== api.andar()) { ambAtual = api.andar(); montarAmbiente(ambAtual); }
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
  // Painel na parede: lucro de cada setor (andar) = fechado hoje + em aberto, e o patrimônio de cada um.
  function pintarPainel() {
    const S = api.estado(), g = painel.g, T = TEMAS[api.andar()] || TEMAS[1], cor = hex(T.neon), ini = S?.inicial || 1000;
    g.fillStyle = '#06080d'; g.fillRect(0, 0, 512, 640);
    g.fillStyle = cor; g.fillRect(0, 0, 512, 6);
    g.fillStyle = cor; g.font = '800 36px Sora'; g.fillText('LUCRO POR SETOR', 26, 58);
    g.fillStyle = '#9aa0b4'; g.font = '500 19px "Inter Tight"'; g.fillText('hoje (fechado + aberto) · total desde o início', 26, 88);
    const as = S?.andares || [], vals = as.map(a => a.hoje + a.aberto), mx = Math.max(1, ...vals.map(Math.abs));
    let soma = 0, somaTot = 0;
    as.forEach((a, i) => {
      const y = 132 + i * 112, v = vals[i], tot = a.patrimonio - ini * a.robos, atual = a.n === api.andar(); soma += v; somaTot += tot;
      if (atual) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(14, y - 30, 484, 102); g.fillStyle = cor; g.fillRect(14, y - 30, 4, 102); }
      g.fillStyle = hex((TEMAS[a.n] || T).neon); g.font = '700 24px Sora'; g.fillText(`${a.n} · ${a.nome}`, 30, y);
      g.fillStyle = '#9aa0b4'; g.font = '500 17px "Inter Tight"'; g.fillText(`${a.operando} operando · ${a.robos} operadores`, 30, y + 26);
      g.textAlign = 'right'; g.fillStyle = v >= 0 ? '#34d399' : '#fb7185'; g.font = '800 30px Sora'; g.fillText(sgn(v), 484, y + 2);
      g.fillStyle = tot >= 0 ? '#34d399aa' : '#fb7185aa'; g.font = '600 17px "Inter Tight"'; g.fillText(`total ${sgn(tot)}`, 484, y + 26); g.textAlign = 'left';
      const w = Math.abs(v) / mx * 226; g.fillStyle = '#1a1d26'; g.fillRect(30, y + 42, 454, 10);
      g.fillStyle = v >= 0 ? '#34d399' : '#fb7185'; g.fillRect(v >= 0 ? 257 : 257 - w, y + 42, w, 10); g.fillStyle = '#4b5060'; g.fillRect(256, y + 38, 2, 18);
    });
    g.fillStyle = '#1a1d26'; g.fillRect(14, 586, 484, 2);
    g.fillStyle = '#eef0f6'; g.font = '700 22px Sora'; g.fillText('PRÉDIO', 30, 622);
    g.textAlign = 'right'; g.fillStyle = soma >= 0 ? '#34d399' : '#fb7185'; g.font = '800 28px Sora'; g.fillText(sgn(soma), 484, 622);
    g.fillStyle = '#9aa0b4'; g.font = '500 16px "Inter Tight"'; g.fillText(`total ${sgn(somaTot)}`, 330, 622); g.textAlign = 'left';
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
    else if (r.atividade === 'analisando') { estado = 'ana'; valor = 'analisando'; sub = T(r.atividadeDet || r.status).slice(0, 40); }
    else { estado = 'esp'; valor = 'aguardando'; sub = T(r.atividadeDet || (r.ultimoResultado && agora - r.ultimoResultado.t < 30 * 60000 ? `última: ${sgn(r.ultimoResultado.res)}` : r.status)).slice(0, 40); }
    const chave = [estado, valor, sub, tag, r.id === api.selecionado()].join('|'); if (chave === p.chave) return; p.chave = chave;
    b.className = 'balao ' + estado + (r.id === api.selecionado() ? ' sel' : '') + (api.vista() !== 'escritorio' ? ' oculto' : '');
    b.textContent = '';
    const n = el('span', 'bn'); n.append(el('i'), r.nome, el('em', '', tag));
    const bv = el('span', 'bv' + (estado === 'ana' ? '' : ' num'), valor); if (estado === 'ana') bv.append(el('b', 'pts'));
    b.append(n, bv, el('span', 'bp', sub));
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
    const pf = plano(g, PW - 0.2, PD - 0.2, new THREE.MeshStandardMaterial({ map: pisoPredio.t, roughness: 0.6 }), 0, 0.225, 0); pf.rotation.x = -Math.PI / 2; pf.receiveShadow = true;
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
    malha(g, caixa(0.08, 2.4, 0.08), M(0x999999), PW / 2 - 1, 1.3, -PD / 2 + 1); const lz = malha(g, new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 }), PW / 2 - 1, 2.55, -PD / 2 + 1); ledsPredio.push(lz); }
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
    const ana = rb(p.id)?.atividade === 'analisando';
    if (!quieto && Math.random() < (ana ? 0.012 : 0.004)) p.olhar = p.olhar ? 0 : -0.55;
    if (!quieto && ana && p.pose === 'digitar' && agora > p.ate && Math.random() < 0.0015) { p.pose = 'pensar'; p.ate = agora + 2500; }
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
    if (!quieto) { leds.forEach((l, i) => { l.visible = Math.sin(t * 3 + i * 1.7) > -0.3; }); girando.forEach(o => { o.rotation.y = t * 0.6; o.position.y = 1.7 + Math.sin(t * 1.4) * 0.08; }); }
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
    sol.position.set(-6, v === 'predio' ? 30 : 14, 9);
    R.toneMappingExposure = v === 'predio' ? 1.25 : (TEMAS[ambAtual] || TEMAS[1]).exp; atualizar();
  }
  function marcar() { gente.forEach(p => { p.chave = ''; pintarBalao(p); }); }
  function andar() { montado = ''; atualizar(); }
  vista('escritorio'); requestAnimationFrame(quadro);
  return { atualizar, atualizarBaloes, acao, marcar, vista, andar };
}
