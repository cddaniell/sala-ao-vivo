// Sala de Operações 3D do robô NOVO (cripto, testnet).
// Reaproveita o visual aconchegante da cena antiga (céu noturno quente, móveis Kenney CC0,
// pessoas de pessoas.js), mas preenche SÓ com dados reais vindos de /data: patrimônio,
// retorno, trades, acerto e as posições abertas. Nada de números inventados.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/vendor/meshopt/meshopt_decoder.mjs';
import { pessoa, fundirPessoa, POSES, ALTURA_EM_PE, cadeira, mesa, planta, estante, textura, malha, caixa, M } from '/js/pessoas.js';

const OURO = 0xf5c542;
const lerp = (a, b, k) => a + (b - a) * k;
const fmt = n => (n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function ceuNoturno() {
  const t = textura(1024, 1024), g = t.g, gr = g.createLinearGradient(0, 0, 0, 1024);
  gr.addColorStop(0, '#060a24'); gr.addColorStop(0.42, '#1b1d5a'); gr.addColorStop(0.62, '#3b2b78');
  gr.addColorStop(0.74, '#6a3f86'); gr.addColorStop(1, '#2a1a3a');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.8})`; const r = Math.random() < 0.08 ? 2 : 1; g.fillRect(Math.random() * 1024, Math.random() * 560, r, r); }
  const serra = (y0, amp, cor, seed) => { g.fillStyle = cor; g.beginPath(); g.moveTo(0, 1024); for (let x = 0; x <= 1024; x += 8) g.lineTo(x, y0 - amp * (0.55 * Math.sin(x / 140 + seed) + 0.3 * Math.sin(x / 57 + seed * 2) + 0.15 * Math.sin(x / 23 + seed * 3))); g.lineTo(1024, 1024); g.fill(); };
  serra(700, 70, '#2a2462', 1); serra(735, 50, '#1d1a4a', 4);
  const br = g.createLinearGradient(0, 700, 0, 1024); br.addColorStop(0, 'rgba(255,170,90,0)'); br.addColorStop(0.5, 'rgba(255,160,80,.22)'); br.addColorStop(1, 'rgba(255,140,60,.35)');
  g.fillStyle = br; g.fillRect(0, 700, 1024, 324);
  for (let i = 0; i < 900; i++) { const y = 760 + Math.random() * 264; g.fillStyle = Math.random() < 0.7 ? `rgba(255,${190 + Math.random() * 50 | 0},120,${0.4 + Math.random() * 0.5})` : 'rgba(170,200,255,.6)'; g.fillRect(Math.random() * 1024, y, 1.6, 1.6); }
  t.t.colorSpace = THREE.SRGBColorSpace; return t.t;
}

// desenha a telinha de um posto: par + entrada/stop/alvo, ou "aguardando sinal"
function desenhaTela(tx, pos, titulo) {
  const g = tx.g, w = tx.c.width, h = tx.c.height;
  g.fillStyle = '#0b0f16'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(240,185,11,.9)'; g.fillRect(0, 0, w, 6);
  g.textBaseline = 'top'; g.fillStyle = '#f0b90b'; g.font = `bold ${Math.round(h * 0.16)}px monospace`;
  g.fillText(titulo || (pos ? pos.sym : 'AGUARDANDO'), 16, 18);
  g.font = `${Math.round(h * 0.1)}px monospace`;
  if (pos) {
    g.fillStyle = '#eaecef';
    g.fillText('entrada ' + pos.entry, 16, 18 + h * 0.22);
    g.fillStyle = '#ea3943'; g.fillText('stop    ' + pos.stop, 16, 18 + h * 0.36);
    g.fillStyle = '#16c784'; g.fillText('alvo    ' + pos.tp, 16, 18 + h * 0.50);
    g.fillStyle = '#9aa3ad'; g.fillText(pos.strategy || '', 16, 18 + h * 0.66);
    // "candles" decorativos (visual, não é cotação real)
    for (let i = 0; i < 14; i++) { const bh = 10 + ((i * 37) % 40); g.fillStyle = (i % 3 === 0) ? '#ea3943' : '#16c784'; g.fillRect(w - 20 - i * 14, h - 18 - bh, 8, bh); }
  } else {
    g.fillStyle = '#5c6672'; g.fillText('sem posição', 16, 18 + h * 0.26);
    g.fillStyle = '#39414d'; g.font = `${Math.round(h * 0.085)}px monospace`;
    g.fillText('o robô está observando', 16, 18 + h * 0.40);
    g.fillText('o mercado...', 16, 18 + h * 0.52);
  }
  tx.t.needsUpdate = true;
}

export async function criarSala(palco) {
  const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const fraco = Math.min(innerWidth, innerHeight) < 500 || (navigator.hardwareConcurrency || 8) <= 4;
  R.setPixelRatio(Math.min(devicePixelRatio, fraco ? 1 : 1.5));
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15;
  R.shadowMap.enabled = !fraco; R.shadowMap.type = THREE.PCFSoftShadowMap;
  palco.prepend(R.domElement);

  const sc = new THREE.Scene(); sc.background = ceuNoturno(); sc.fog = new THREE.Fog(0x241f4a, 26, 70);
  if (!fraco) try {
    const pmrem = new THREE.PMREMGenerator(R); pmrem.compileEquirectangularShader();
    const ceu = ceuNoturno(); ceu.mapping = THREE.EquirectangularReflectionMapping;
    sc.environment = pmrem.fromEquirectangular(ceu).texture; sc.environmentIntensity = 0.45; ceu.dispose(); pmrem.dispose();
  } catch (e) { /* ambiente opcional */ }

  const cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.3, 2000);
  sc.add(new THREE.HemisphereLight(0xdfe4ff, 0x2a2430, 1.7));
  const sol = new THREE.DirectionalLight(0xfff0d8, 2.0); sol.position.set(-10, 24, 20); sol.target.position.set(0, 2, -3);
  sol.castShadow = !fraco; if (!fraco) { sol.shadow.mapSize.set(1536, 1536); Object.assign(sol.shadow.camera, { left: -16, right: 16, top: 16, bottom: -10, near: 1, far: 70 }); sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.03; }
  const lua = new THREE.DirectionalLight(0x8aa2ff, 0.5); lua.position.set(16, 14, -8);
  sc.add(sol, sol.target, lua);
  // luzes quentes de teto (aconchego)
  for (const x of [-5, 0, 5]) { const pl = new THREE.PointLight(0xffcf87, 18, 16, 2); pl.position.set(x, 5.2, -2); sc.add(pl); }

  const sala = new THREE.Group(); sc.add(sala);

  /* ---------- piso, paredes, teto ---------- */
  const piso = (() => { const tx = textura(512, 512), g = tx.g; g.fillStyle = '#3a2c22'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2400; i++) { g.fillStyle = `rgba(${90 + Math.random() * 40 | 0},${60 + Math.random() * 30 | 0},${40 + Math.random() * 25 | 0},.5)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 512; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
    tx.t.wrapS = tx.t.wrapT = THREE.RepeatWrapping; tx.t.repeat.set(6, 4); return tx.t; })();
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(18, 24), new THREE.MeshStandardMaterial({ map: piso, roughness: 0.85 }));
  chao.rotation.x = -Math.PI / 2; chao.position.set(0, 0, 0); chao.receiveShadow = true; sala.add(chao);
  const matParede = new THREE.MeshStandardMaterial({ color: 0x20242e, roughness: 0.9 });
  const fundo = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.5), matParede); fundo.position.set(0, 3.25, -7.5); fundo.receiveShadow = true; sala.add(fundo);
  for (const s of [-1, 1]) { const par = new THREE.Mesh(new THREE.PlaneGeometry(11, 6.5), matParede); par.position.set(s * 9, 3.25, -2); par.rotation.y = -s * Math.PI / 2; sala.add(par); }
  const teto = new THREE.Mesh(new THREE.PlaneGeometry(18, 11), new THREE.MeshStandardMaterial({ color: 0x15171e, roughness: 1 })); teto.rotation.x = Math.PI / 2; teto.position.set(0, 6.4, -2); sala.add(teto);
  // janela de vidro no fundo (vê o céu): moldura dourada + vidro translúcido
  const vidro = new THREE.Mesh(new THREE.PlaneGeometry(15, 4.6), new THREE.MeshPhysicalMaterial({ color: 0x0a1430, roughness: 0.1, metalness: 0, transmission: fraco ? 0 : 0.6, transparent: true, opacity: fraco ? 0.5 : 1 }));
  vidro.position.set(0, 3.3, -7.46); sala.add(vidro);
  const neonMat = new THREE.MeshBasicMaterial({ color: OURO });
  for (const y of [1.0, 5.6]) sala.add(new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.06, 0.06), neonMat)).position.set(0, y, -7.44);
  // tiras de neon no chão (borda da sala)
  const faixa = (w, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.05), neonMat); m.position.set(x, 0.03, z); sala.add(m); return m; };
  faixa(17.6, 0, 3.3); for (const s of [-1, 1]) { const m = faixa(11, s * 8.8, -2); m.rotation.y = Math.PI / 2; }

  /* ---------- móveis Kenney (CC0) p/ aconchego ---------- */
  const loader = new GLTFLoader(), KEN = {}; loader.setMeshoptDecoder(MeshoptDecoder);
  const MODELOS = ['loungeSofa', 'tableCoffee', 'pottedPlant', 'bookcaseOpen', 'lampRoundFloor', 'kitchenCoffeeMachine', 'loungeChairRelax'];
  await Promise.all(MODELOS.map(n => loader.loadAsync(`/modelos/${n}.glb`).then(gl => {
    const o = gl.scene, b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -b.min.y, -c.z); const w = new THREE.Group(); w.add(o); KEN[n] = w;
  }).catch(() => { })));
  function kenney(nome, x, z, rot = 0, esc = 2) {
    if (!KEN[nome]) return null; const m = KEN[nome].clone(true); m.position.set(x, 0, z); m.rotation.y = rot; m.scale.setScalar(esc);
    m.traverse(o => { if (o.isMesh) { o.castShadow = !fraco; o.receiveShadow = true; } }); sala.add(m); return m;
  }
  // canto de descanso (esquerda, ao fundo)
  kenney('loungeSofa', -6.1, -4.6, Math.PI / 2 + 0.2, 2.1);
  kenney('tableCoffee', -4.9, -3.9, 0, 2);
  kenney('loungeChairRelax', -6.6, -2.8, Math.PI / 2 - 0.5, 2);
  kenney('lampRoundFloor', -7.1, -5.4, 0, 2.2);
  kenney('bookcaseOpen', -7.2, -6.6, 0, 2.2) || estante(sala, -7.2, -6.6, 0);
  kenney('kitchenCoffeeMachine', 6.6, -6.4, -0.4, 2);
  planta(sala, 7.2, -4.4, 1.2); planta(sala, -2.6, 2.4, 1.1);

  /* ---------- telão real (patrimônio/retorno/trades/acerto) ---------- */
  const telao = textura(1024, 400);
  const telaMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.42), new THREE.MeshBasicMaterial({ map: telao.t }));
  telaMesh.position.set(0, 3.5, -7.4); sala.add(telaMesh);
  const molduraT = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.72, 0.08), new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.4, metalness: 0.4 }));
  molduraT.position.set(0, 3.5, -7.43); sala.add(molduraT);
  function desenhaTelao(d) {
    const g = telao.g, w = 1024, h = 400; g.fillStyle = '#0b0f16'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(240,185,11,.95)'; g.fillRect(0, 0, w, 10);
    g.textBaseline = 'top'; g.fillStyle = '#848e9c'; g.font = 'bold 34px sans-serif'; g.fillText('SALA AO VIVO · ROBÔ (DEMO/TESTNET)', 36, 30);
    g.fillStyle = '#eaecef'; g.font = 'bold 120px sans-serif'; g.fillText('US$ ' + fmt(d ? d.equity : 0), 32, 90);
    const r = d ? d.retorno_pct : 0; g.fillStyle = r >= 0 ? '#16c784' : '#ea3943'; g.font = 'bold 60px sans-serif';
    g.fillText((r >= 0 ? '+' : '') + r.toFixed(2) + '%', 36, 228);
    g.fillStyle = '#9aa3ad'; g.font = '34px sans-serif';
    g.fillText('Trades ' + (d ? d.trades : 0) + '   ·   Acerto ' + Math.round(d ? d.acerto_pct : 0) + '%   ·   Abertas ' + (d ? Object.keys(d.abertas || {}).length : 0), 40, 312);
    telao.t.needsUpdate = true;
  }
  desenhaTelao(null);

  /* ---------- postos de operação (mesa + operador + telinha flutuante) ---------- */
  const CORES = [0xf0b90b, 0x3fb4ff, 0x16c784, 0xe8734a, 0xa77bff, 0xff5d8f];
  const N = 6, postos = [];
  const bill = []; // telinhas flutuantes (billboard)
  const xs = [-6, -3.6, -1.2, 1.2, 3.6, 6];
  for (let i = 0; i < N; i++) {
    const x = xs[i], z = -3.4, cor = CORES[i];
    const base = new THREE.Group(); base.position.set(x, 0, z); sala.add(base);
    cadeira(base);
    const md = mesa(base, cor);
    desenhaTela(md.tela, null, 'POSTO ' + (i + 1));
    desenhaTela(md.telaNb, null, 'POSTO ' + (i + 1));
    // operador (anônimo; decoração — nenhum dado falso é atribuído a ele)
    const corpo = pessoa('posto-' + i, cor, { genero: i % 3 === 0 ? 'f' : 'm' });
    fundirPessoa(corpo); corpo.g.position.set(x, 0, z); corpo.g.scale.setScalar(1); sala.add(corpo.g);
    // telinha flutuante legível, sempre virada à câmera
    const tx = textura(512, 256);
    const flut = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshBasicMaterial({ map: tx.t, transparent: true }));
    flut.position.set(x, 2.5, z + 0.2); sala.add(flut); bill.push(flut);
    desenhaTela(tx, null, 'POSTO ' + (i + 1));
    postos.push({ base, corpo, telaMesa: md.tela, telaNb: md.telaNb, flut: tx, cor, pose: 'pensar', ate: 0, fase: Math.random() * 6, ativo: false, sym: null });
  }
  // dois operadores no sofá (ambiente)
  const lounge = [];
  for (const [lx, lz] of [[-5.9, -4.4], [-6.5, -2.9]]) {
    const corpo = pessoa('lounge-' + lx, OURO, {}); fundirPessoa(corpo);
    corpo.g.position.set(lx, 0.35, lz); corpo.g.rotation.y = Math.PI / 2; sala.add(corpo.g);
    lounge.push({ corpo, pose: 'sofa', fase: Math.random() * 6 });
  }

  /* ---------- câmera em órbita (própria, sem addon) ---------- */
  const alvo = new THREE.Vector3(0, 1.5, -3.4);
  let raio = 11.5, theta = 0.35, phi = 1.32, aTheta = 0.35, aPhi = 1.32, aRaio = 11.5, auto = true, ultimoToque = 0;
  function aplicaCam() {
    theta = lerp(theta, aTheta, 0.12); phi = lerp(phi, aPhi, 0.12); raio = lerp(raio, aRaio, 0.12);
    cam.position.set(alvo.x + raio * Math.sin(phi) * Math.sin(theta), alvo.y + raio * Math.cos(phi), alvo.z + raio * Math.sin(phi) * Math.cos(theta));
    cam.lookAt(alvo);
  }
  const dom = R.domElement; let arrast = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  dom.addEventListener('pointerdown', e => { arrast = { x: e.clientX, y: e.clientY }; auto = false; ultimoToque = performance.now(); dom.setPointerCapture(e.pointerId); });
  dom.addEventListener('pointermove', e => { if (!arrast) return; aTheta -= (e.clientX - arrast.x) * 0.006; aPhi = clamp(aPhi - (e.clientY - arrast.y) * 0.005, 0.8, 1.47); arrast = { x: e.clientX, y: e.clientY }; });
  dom.addEventListener('pointerup', () => { arrast = null; });
  dom.addEventListener('wheel', e => { e.preventDefault(); aRaio = clamp(aRaio + Math.sign(e.deltaY) * 1.1, 6.5, 22); auto = false; ultimoToque = performance.now(); }, { passive: false });
  let pinca = 0;
  dom.addEventListener('touchmove', e => { if (e.touches.length === 2) { const dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY, d = Math.hypot(dx, dy); if (pinca) aRaio = clamp(aRaio + (pinca - d) * 0.03, 6.5, 22); pinca = d; auto = false; ultimoToque = performance.now(); } }, { passive: true });
  dom.addEventListener('touchend', () => { pinca = 0; });

  /* ---------- dados reais ---------- */
  const $ = id => document.getElementById(id);
  let anterior = { trades: 0, realizado: 0 }, primeiro = true;
  function aplicaPose(corpo, pose, t, fase, digita) {
    const ps = POSES[pose] || POSES.digitar;
    corpo.tronco && (corpo.tronco.rotation.x = lerp(corpo.tronco.rotation.x, 0.1 + (ps.tronco || 0), 0.1));
    corpo.cabeca && (corpo.cabeca.rotation.x = lerp(corpo.cabeca.rotation.x, (ps.cabeca || 0), 0.1));
    corpo.bracos.forEach((b, i) => {
      const q = ps.mao && i === 1 ? (ps.resto || POSES.digitar) : ps;
      let cot = q.cot; if (digita) cot += Math.sin(t * 13 + fase + i) * 0.14;
      b.ombro.rotation.x = lerp(b.ombro.rotation.x, q.ombro, 0.14);
      b.ombro.rotation.z = lerp(b.ombro.rotation.z, b.s * (q.abre || 0), 0.14);
      b.cot.rotation.x = lerp(b.cot.rotation.x, cot, 0.18);
    });
  }
  async function puxa() {
    let d; try { d = await (await fetch('/data', { cache: 'no-store' })).json(); } catch { return; }
    desenhaTelao(d);
    const abertas = d.abertas || {}, syms = Object.keys(abertas);
    // HUD
    $('eq').textContent = 'US$ ' + fmt(d.equity);
    const r = d.retorno_pct || 0; const re = $('ret'); re.textContent = (r >= 0 ? '+' : '') + r.toFixed(2) + '%'; re.style.color = r >= 0 ? '#16c784' : '#ea3943';
    $('rz').textContent = (d.realizado >= 0 ? '+' : '') + fmt(d.realizado); $('tr').textContent = d.trades || 0;
    $('ac').textContent = Math.round(d.acerto_pct || 0) + '%'; $('ab').textContent = syms.length;
    $('lista').innerHTML = syms.length ? syms.map(s => `<li><b>${s}</b><span>${abertas[s].strategy || ''}</span></li>`).join('') : '<li class="vazio">nenhuma posição aberta agora</li>';
    // postos: acende os que têm posição real
    postos.forEach((p, i) => {
      const sym = syms[i] || null;
      const pos = sym ? { sym, entry: abertas[sym].entry, stop: abertas[sym].stop, tp: abertas[sym].tp, strategy: abertas[sym].strategy } : null;
      if (sym !== p.sym) { desenhaTela(p.telaMesa, pos, sym ? null : 'POSTO ' + (i + 1)); desenhaTela(p.telaNb, pos, sym ? null : 'POSTO ' + (i + 1)); desenhaTela(p.flut, pos, sym ? null : 'POSTO ' + (i + 1)); p.sym = sym; }
      p.ativo = !!sym;
    });
    // trade fechou? realizado subiu = ganho (comemora), caiu = perda (lamenta). Sinal REAL.
    if (!primeiro && (d.trades || 0) > anterior.trades) {
      const ganho = (d.realizado || 0) >= anterior.realizado;
      const ativos = postos.filter(p => p.ativo); const alvo2 = (ativos[0] || postos[0]);
      alvo2.pose = ganho ? 'comemorar' : 'lamentar'; alvo2.ate = performance.now() + 2600;
    }
    anterior = { trades: d.trades || 0, realizado: d.realizado || 0 }; primeiro = false;
  }
  puxa(); setInterval(puxa, 12000);

  /* ---------- loop ---------- */
  addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); R.setSize(innerWidth, innerHeight); });
  R.setSize(innerWidth, innerHeight);
  let t = 0, nShadow = 0;
  function loop() {
    t += 0.016;
    if (!arrast && !auto && performance.now() - ultimoToque > 9000) auto = true;
    if (auto) aTheta += 0.0016;
    aplicaCam();
    for (const f of bill) f.quaternion.copy(cam.quaternion);
    const agora = performance.now();
    postos.forEach(p => {
      if (agora > p.ate) p.pose = p.ativo ? 'digitar' : (Math.sin(t * 0.17 + p.fase) > 0.3 ? 'pensar' : 'digitar');
      aplicaPose(p.corpo, p.pose, t, p.fase, p.pose === 'digitar');
      p.corpo.cabeca && (p.corpo.cabeca.rotation.y = lerp(p.corpo.cabeca.rotation.y, Math.sin(t * 0.3 + p.fase) * 0.2, 0.05));
    });
    lounge.forEach(l => aplicaPose(l.corpo, 'sofa', t, l.fase, false));
    if (!fraco && R.shadowMap.enabled) { if ((nShadow++ % 20) === 0) R.shadowMap.needsUpdate = true; }
    R.render(sc, cam);
    requestAnimationFrame(loop);
  }
  loop();
  return { ok: true };
}
