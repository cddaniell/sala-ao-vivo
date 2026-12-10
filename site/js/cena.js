// Cena 3D: a torre da Sala de Operações à noite. Um andar por sala (ou duas salas lado a lado), fachada de vidro
// aberta para a câmera, núcleo do elevador à esquerda, terraço de descanso no topo e a cidade em volta.
// De baixo para cima: Reunião + Redação · Centro de Pesquisa · Biblioteca + Laboratório · Ouro + BNB · Dogecoin + Solana
// · Ethereum + Bitcoin · Fundador + Sala de Resultados · Terraço (piscina, pôquer, sinuca, pingue-pongue, fliperama, bar).
// Modelos gratuitos (CC0, domínio público), em site/modelos: móveis do Kenney Furniture Kit; carros e árvores dos kits
// Kenney e Quaternius. Robôs, mesas e salas são feitos no código (robô em pessoas.js).
// Balões em HTML acompanham a cabeça de cada robô; a legenda dos andares acompanha a torre.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt/meshopt_decoder.mjs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pessoa, fundirPessoa, POSES, ALTURA_EM_PE, cadeira, mesa, planta, estante, textura, malha, caixa, M } from './pessoas.js';
import { el, T, usd, sgn, pct, NM, precoFmt } from './formato.js';

const OURO = 0xf5c542;
const MODELOS = ['loungeSofa', 'loungeChairRelax', 'tableCoffee', 'cabinetTelevisionDoors', 'pottedPlant', 'bookcaseOpen', 'bookcaseClosedWide',
  'lampRoundFloor', 'speaker', 'kitchenCoffeeMachine', 'kitchenFridgeBuiltIn', 'table', 'radio'];

function ceuNoturno() {
  const t = textura(1024, 1024), g = t.g, gr = g.createLinearGradient(0, 0, 0, 1024);
  gr.addColorStop(0, '#060a24'); gr.addColorStop(0.42, '#1b1d5a'); gr.addColorStop(0.62, '#3b2b78'); gr.addColorStop(0.74, '#6a3f86'); gr.addColorStop(1, '#2a1a3a');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.8})`; const r = Math.random() < 0.08 ? 2 : 1; g.fillRect(Math.random() * 1024, Math.random() * 560, r, r); }
  const serra = (y0, amp, cor, seed) => { g.fillStyle = cor; g.beginPath(); g.moveTo(0, 1024); for (let x = 0; x <= 1024; x += 8) g.lineTo(x, y0 - amp * (0.55 * Math.sin(x / 140 + seed) + 0.3 * Math.sin(x / 57 + seed * 2) + 0.15 * Math.sin(x / 23 + seed * 3))); g.lineTo(1024, 1024); g.fill(); };
  serra(700, 70, '#2a2462', 1); serra(735, 50, '#1d1a4a', 4);
  const br = g.createLinearGradient(0, 700, 0, 1024); br.addColorStop(0, 'rgba(255,170,90,0)'); br.addColorStop(0.5, 'rgba(255,160,80,.22)'); br.addColorStop(1, 'rgba(255,140,60,.35)');
  g.fillStyle = br; g.fillRect(0, 700, 1024, 324);
  for (let i = 0; i < 900; i++) { const y = 760 + Math.random() * 264; g.fillStyle = Math.random() < 0.7 ? `rgba(255,${190 + Math.random() * 50 | 0},120,${0.4 + Math.random() * 0.5})` : 'rgba(170,200,255,.6)'; g.fillRect(Math.random() * 1024, y, 1.6, 1.6); }
  t.t.colorSpace = THREE.SRGBColorSpace; return t.t;
}

export async function criarCena(palco, api) {
  /* =================== renderizador, luz e utilitários =================== */
  const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const fraco = Math.min(innerWidth, innerHeight) < 500 || (navigator.hardwareConcurrency || 8) <= 4;
  R.setPixelRatio(Math.min(devicePixelRatio, fraco ? 1 : 1.5));
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.18;
  R.shadowMap.enabled = !fraco; R.shadowMap.type = fraco ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; // sombras refeitas poucas vezes por segundo
  R.domElement.className = 'cena'; palco.prepend(R.domElement);
  const sc = new THREE.Scene(); sc.background = ceuNoturno(); sc.fog = new THREE.Fog(0x2b2456, 150, 340);
  // Mapa de ambiente (reflexos) a partir do próprio céu noturno: faz o metal, o vidro, o ouro e as telas ganharem brilho,
  // sem textura pesada. Gerado uma vez ao ligar (PMREM); pulado em aparelhos fracos para não pesar.
  if (!fraco) try {
    const pmrem = new THREE.PMREMGenerator(R); pmrem.compileEquirectangularShader();
    const ceu = ceuNoturno(); ceu.mapping = THREE.EquirectangularReflectionMapping;
    sc.environment = pmrem.fromEquirectangular(ceu).texture; sc.environmentIntensity = 0.5;
    ceu.dispose(); pmrem.dispose();
  } catch (e) { console.warn('ambiente (PMREM) indisponível:', e.message); }
  const FOV = 30, cam = new THREE.PerspectiveCamera(FOV, 1.6, 0.5, 1500), TANF = Math.tan(FOV / 2 * Math.PI / 180);
  sc.add(new THREE.HemisphereLight(0xdfe4ff, 0x2e2630, 2.0));
  // luz principal quente vinda da frente (ilumina o interior das salas pela fachada aberta) e luar azul de lado
  const sol = new THREE.DirectionalLight(0xfff0d8, 2.1); sol.position.set(-16, 52, 46); sol.target.position.set(-2, 14, -4); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); Object.assign(sol.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 170 }); sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.03;
  const lua = new THREE.DirectionalLight(0x8aa2ff, 0.55); lua.position.set(40, 30, -10);
  sc.add(sol, sol.target, lua);
  const estaticoRaiz = new THREE.Group(), vivoRaiz = new THREE.Group(), mundo = new THREE.Group(), alvos = new THREE.Group();
  sc.add(estaticoRaiz, vivoRaiz, mundo, alvos);
  const neon = (pai, x1, z1, x2, z2, y, cor = OURO, esp = 0.05) => { const Lg = Math.hypot(x2 - x1, z2 - z1); const o = malha(pai, caixa(Lg, esp, esp), new THREE.MeshBasicMaterial({ color: cor }), (x1 + x2) / 2, y, (z1 + z2) / 2); o.rotation.y = -Math.atan2(z2 - z1, x2 - x1); o.castShadow = false; return o; };
  const plano = (pai, w, h, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; pai.add(m); return m; };
  const chao = (pai, w, d, mat, x, z, y = 0.002) => { const m = plano(pai, w, d, mat, x, y, z); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };
  const hex = c => '#' + new THREE.Color(c).getHexString();
  const corNum = c => new THREE.Color(c).getHex();

  /* =================== modelos gratuitos (Kenney, CC0) =================== */
  const loader = new GLTFLoader(), KEN = {}; loader.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(MODELOS.map(n => loader.loadAsync(`modelos/${n}.glb`).then(g => {
    const o = g.scene, b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -b.min.y, -c.z); const w = new THREE.Group(); w.add(o); KEN[n] = w;
  }).catch(e => console.warn('modelo', n, e))));
  // escala 2 = tamanho certo ao lado das pessoas. "cores" troca a cor de um material do modelo (ex.: tecido do sofá).
  function kenney(pai, nome, x, z, rot = 0, esc = 2, cores = {}) {
    if (!KEN[nome]) return null;
    const m = KEN[nome].clone(true); m.position.set(x, 0, z); m.rotation.y = rot; m.scale.setScalar(esc);
    m.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; const k = cores[o.material.name]; if (k != null) { o.material = o.material.clone(); o.material.color.set(k); } });
    pai.add(m); return m;
  }
  // cidade (carros, árvores, prédios) e o robô animado
  const CID = {}, NOMES_CIDADE = ['sedan', 'suv', 'suv_luxury', 'taxi', 'sedan_sports', 'van', 'tree_oak', 'tree_palm', 'tree_fat', 'bush_large'];
  await Promise.all([
    ...NOMES_CIDADE.map(n => loader.loadAsync(`modelos/cidade/${n}.glb`).then(g => { const o = g.scene, b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()); o.position.set(-c.x, -b.min.y, -c.z); const w = new THREE.Group(); w.add(o); w.userData.tam = b.getSize(new THREE.Vector3()); CID[n] = w; }).catch(e => console.warn('cidade', n, e))),
  ]);
  // altura em metros: carros com ~1,5 m de largura, árvores com a altura pedida
  function cidade3d(pai, nome, x, z, rot = 0, alt = null, larg = null) {
    if (!CID[nome]) return null; const m = CID[nome].clone(true), t = CID[nome].userData.tam;
    m.scale.setScalar(alt ? alt / t.y : larg ? larg / t.x : 1); m.position.set(x, 0, z); m.rotation.y = rot;
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); pai.add(m); return m;
  }

  /* =================== texturas de piso e parede =================== */
  const ruido = (g, w, h, n, cor, tam = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = cor(); g.fillRect(Math.random() * w, Math.random() * h, tam, tam); } };
  const repetir = (t, rx, ry) => { t.t.wrapS = t.t.wrapT = THREE.RepeatWrapping; t.t.repeat.set(rx, ry); return t; };
  const PISOS = {
    madeira(base = 24, luz = 1) { const t = textura(1024, 1024), g = t.g; g.fillStyle = '#2a201a'; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 1024; y += 64) for (let x = -((y / 64) % 3) * 120; x < 1024; x += 360) {
        g.fillStyle = `hsl(${base},${22 + Math.random() * 8}%,${(22 + Math.random() * 10) * 0.6 * luz}%)`; g.fillRect(x + 2, y + 2, 356, 60);
        g.strokeStyle = 'rgba(0,0,0,.22)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 10, y + 12 + k * 12 + Math.random() * 4); g.bezierCurveTo(x + 120, y + 8 + k * 13, x + 240, y + 18 + k * 11, x + 350, y + 10 + k * 12); g.stroke(); } }
      return repetir(t, 1.8, 1.6); },
    concreto() { const t = textura(512, 512), g = t.g; g.fillStyle = '#4a4c52'; g.fillRect(0, 0, 512, 512);
      ruido(g, 512, 512, 9000, () => `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.08})`, 3);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, 512, 512); return repetir(t, 2.6, 2.3); },
    neon(cor, fundo = 240) { const t = textura(512, 512), g = t.g; g.fillStyle = '#0c0d18'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `hsl(${fundo},25%,${7 + Math.random() * 4}%)`; g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122); }
      g.strokeStyle = cor; g.globalAlpha = 0.45; g.lineWidth = 2; for (let i = 0; i <= 512; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); } g.globalAlpha = 1;
      return repetir(t, 2.2, 2); },
    marmore(claro = true) { const t = textura(1024, 1024), g = t.g; g.fillStyle = claro ? '#e6dfd2' : '#1d1b1f'; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 40; i++) { g.strokeStyle = claro ? `rgba(120,110,95,${0.08 + Math.random() * 0.2})` : `rgba(212,175,55,${0.06 + Math.random() * 0.18})`; g.lineWidth = 0.6 + Math.random() * 2; g.beginPath(); let x = Math.random() * 1024, y = Math.random() * 1024; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (Math.random() - 0.3) * 140; y += (Math.random() - 0.5) * 140; g.lineTo(x, y); } g.stroke(); }
      g.strokeStyle = claro ? 'rgba(90,80,60,.35)' : 'rgba(0,0,0,.5)'; g.lineWidth = 3; for (let i = 0; i <= 1024; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1024); g.moveTo(0, i); g.lineTo(1024, i); g.stroke(); }
      return repetir(t, 1.5, 1.3); },
    branco() { const t = textura(512, 512), g = t.g; g.fillStyle = '#d9dde3'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = `hsl(215,12%,${84 + Math.random() * 5}%)`; g.fillRect(i * 256 + 2, j * 256 + 2, 252, 252); }
      return repetir(t, 3.6, 3.2); },
    hexagono(cor) { const t = textura(512, 512), g = t.g; g.fillStyle = '#121214'; g.fillRect(0, 0, 512, 512); g.strokeStyle = cor; g.lineWidth = 3;
      const r = 32, hh = r * Math.sqrt(3);
      for (let y = -hh; y < 512 + hh; y += hh) for (let x = -r * 3, k = 0; x < 512 + r * 3; x += r * 1.5, k++) { const yy = y + (k % 2 ? hh / 2 : 0); g.globalAlpha = 0.18 + Math.random() * 0.25; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r * 0.92, yy + Math.sin(a) * r * 0.92); } g.closePath(); g.stroke(); }
      g.globalAlpha = 1; return repetir(t, 2.4, 2.1); },
    carpete(cor) { const t = textura(256, 256), g = t.g; g.fillStyle = cor; g.fillRect(0, 0, 256, 256); ruido(g, 256, 256, 6000, () => `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`, 2); return repetir(t, 6, 5); },
    corredor() { const t = textura(512, 256), g = t.g; g.fillStyle = '#2c2f37'; g.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { g.fillStyle = `hsl(222,9%,${19 + Math.random() * 4}%)`; g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124); }
      return repetir(t, 22, 1.5); },
  };
  const PAREDES = {
    tijolo() { const t = textura(512, 512), g = t.g; g.fillStyle = '#3b2620'; g.fillRect(0, 0, 512, 512);
      for (let y = 0, l = 0; y < 512; y += 32, l++) for (let x = (l % 2) * -32; x < 512; x += 64) { g.fillStyle = `hsl(${10 + Math.random() * 10},${38 + Math.random() * 15}%,${22 + Math.random() * 10}%)`; g.fillRect(x + 2, y + 2, 60, 28); }
      return repetir(t, 3, 1); },
    faixas(cor, fundo = '#12142a', faixa = '#181b36') { const t = textura(512, 256), g = t.g; g.fillStyle = fundo; g.fillRect(0, 0, 512, 256);
      for (let x = 0; x < 512; x += 64) { g.fillStyle = faixa; g.fillRect(x + 4, 0, 56, 256); } g.fillStyle = cor; g.globalAlpha = 0.5; for (let x = 62; x < 512; x += 128) g.fillRect(x, 0, 3, 256); g.globalAlpha = 1;
      return repetir(t, 2.2, 1); },
    lambri(verde = '#1e3328') { const t = textura(512, 512), g = t.g; g.fillStyle = verde; g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#3b2618'; g.fillRect(0, 300, 512, 212); g.strokeStyle = '#2a1a10'; g.lineWidth = 6; for (let x = 0; x < 512; x += 128) g.strokeRect(x + 14, 320, 100, 170);
      g.fillStyle = '#b8902f'; g.fillRect(0, 292, 512, 8); g.strokeStyle = 'rgba(184,144,47,.25)'; g.lineWidth = 3; for (let x = 0; x < 512; x += 128) g.strokeRect(x + 14, 30, 100, 240);
      return repetir(t, 3, 1); },
    claro(cor = '#c9ced6') { const t = textura(256, 256), g = t.g; g.fillStyle = cor; g.fillRect(0, 0, 256, 256); g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(0, 0, 256, 6); return repetir(t, 4, 1); },
  };
  const CEUS = {}; const cidade = ceu => CEUS[ceu] ||= cidadeNova(ceu);
  const cidadeNova = (ceu) => { const C = { entardecer: ['#2a1630', '#7a3b2a', '#f08a3c'], noite: ['#090a24', '#1d1a4a', '#4b2a6e'], dia: ['#0f2a4a', '#2f6e9a', '#8fd0e0'] }[ceu];
    const t = textura(512, 256), g = t.g, gr = g.createLinearGradient(0, 0, 0, 256); C.forEach((c, i) => gr.addColorStop(i / 2, c)); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    if (ceu !== 'dia') for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`; g.fillRect(Math.random() * 512, Math.random() * 90, 1.5, 1.5); }
    for (let camada = 0; camada < 2; camada++) for (let x = 0; x < 512;) {
      const w = 22 + Math.random() * 40, h = 70 + Math.random() * (camada ? 130 : 90), y = 256 - h;
      g.fillStyle = ceu === 'dia' ? (camada ? '#33475c' : '#5a7389') : camada ? '#0d0f1a' : '#171a2c'; g.fillRect(x, y, w, h);
      for (let yy = y + 6; yy < 252; yy += 9) for (let xx = x + 4; xx < x + w - 4; xx += 7) if (Math.random() < (ceu === 'dia' ? 0.12 : camada ? 0.38 : 0.2)) { g.fillStyle = ceu === 'dia' ? '#9fc7e8' : Math.random() < 0.75 ? '#ffd98a' : '#9fc7ff'; g.globalAlpha = 0.5 + Math.random() * 0.5; g.fillRect(xx, yy, 3, 4); g.globalAlpha = 1; }
      x += w + (camada ? 3 : 12);
    } return t; };

  /* =================== planta: a torre =================== */
  // Cada andar tem 18 m de largura (2 módulos de 9 m) e 8 m de fundo, com uma varanda de 3 m na frente (a fachada
  // de vidro fica na borda da varanda). O núcleo do elevador fica à esquerda e atravessa a torre inteira.
  const RW = 9, RD = 8, CZ = 1.5, X0 = -9, XA = 9, NUC = 3.2, PISO_W = RW * 2, UP = 4.2;
  const ANDARES3D = [
    [['reuniao', 1], [8, 1]], [[9, 2]], [['bib', 1], [4, 1]], [[3, 1], [7, 1]], [[6, 1], [5, 1]], [[2, 1], [1, 1]], [['dan', 1], ['placar', 1]], [['lounge', 2]],
  ];
  const ANDAR = ANDARES3D.map((_, i) => ({ y: i * UP, zc: 0 }));
  const NF = ANDAR.length, TOPO = (NF - 1) * UP, ZMIN = -(CZ + RD), ZMAX = CZ;
  const EST = ANDAR.map(F => { const g = new THREE.Group(); g.position.y = F.y; estaticoRaiz.add(g); return g; });
  const VIV = ANDAR.map(F => { const g = new THREE.Group(); g.position.y = F.y; vivoRaiz.add(g); return g; });
  const ASS = ANDAR.map(() => { const g = new THREE.Group(); sc.add(g); return g; }); // malhas assadas de cada andar (para esconder os andares de cima)
  const rua = new THREE.Group(); sc.add(rua);
  let estatico = EST[0], vivo = VIV[0];
  const naAndar = f => { estatico = EST[f]; vivo = VIV[f]; };
  const A = () => api.estado()?.andares || [];
  const TEMAS = {
    1: { piso: () => PISOS.concreto(), parede: () => PAREDES.tijolo(), ceu: 'entardecer', extra: 'industrial' },
    2: { piso: () => PISOS.neon('#8b8cf8'), parede: () => PAREDES.faixas('#8b8cf8'), ceu: 'noite', extra: 'eth' },
    5: { piso: () => PISOS.neon('#14f195', 275), parede: () => PAREDES.faixas('#14f195', '#120c22', '#1d1236'), ceu: 'noite', extra: 'sol' },
    6: { piso: () => PISOS.madeira(38, 1.25), parede: () => PAREDES.claro('#e9d9a6'), ceu: 'dia', extra: 'doge' },
    7: { piso: () => PISOS.hexagono('#f3ba2f'), parede: () => PAREDES.faixas('#f3ba2f', '#141414', '#1c1c1c'), ceu: 'noite', extra: 'bnb' },
    3: { piso: () => PISOS.marmore(true), parede: () => PAREDES.lambri(), ceu: 'entardecer', extra: 'ouro' },
    4: { piso: () => PISOS.branco(), parede: () => PAREDES.claro(), ceu: 'dia', extra: 'lab' },
    8: { piso: () => PISOS.carpete('#2d3646'), parede: () => PAREDES.claro('#aeb6c4'), ceu: 'dia', extra: 'redacao' },
    9: { piso: () => PISOS.hexagono('#c084fc'), parede: () => PAREDES.faixas('#c084fc', '#15101f', '#1e1630'), ceu: 'noite', extra: 'pesquisa' },
    bib: { piso: () => PISOS.madeira(30, 1.1), parede: () => PAREDES.lambri('#2a1c12'), ceu: 'entardecer', extra: 'biblioteca' },
    reuniao: { piso: () => PISOS.carpete('#232634'), parede: () => PAREDES.lambri('#1b2433'), ceu: 'noite', extra: 'reuniao' },
    placar: { piso: () => PISOS.carpete('#1f2a26'), parede: () => PAREDES.lambri('#16241d'), ceu: 'noite', extra: 'placar' },
    lounge: { piso: () => PISOS.madeira(28, 1.35), parede: () => PAREDES.faixas('#f5c542', '#1d1a16', '#25211b'), ceu: 'noite', extra: 'lounge' },
    dan: { piso: () => PISOS.marmore(false), parede: () => PAREDES.lambri('#1a1420'), ceu: 'noite', extra: 'dan' },
  };
  const INFO = { bib: { nome: 'Biblioteca', simbolo: '❦', cor: '#d8a26a' }, reuniao: { nome: 'Sala de Reunião', simbolo: '▣', cor: '#93c5fd' }, lounge: { nome: 'Terraço · Descanso', simbolo: '☕', cor: '#f5c542' }, dan: { nome: 'Sala do Fundador', simbolo: '♛', cor: '#f5c542' }, placar: { nome: 'Sala de Resultados', simbolo: '▤', cor: '#34d399' } };
  const SALAS = {};
  function def(k, col, w, lado, andar) {
    const F = ANDAR[andar], W = w * RW, cx = X0 + col * RW + W / 2, cz = F.zc + lado * (CZ + RD / 2), zc = F.zc + lado * CZ; // zc: parede de vidro da sala, do lado da varanda
    const dx = k === 'lounge' ? -(W / 2 - 1.4) : W / 2 - 1, s = { k, w, W, andar, y: F.y, cx, cz, lado, x0: cx - W / 2, x1: cx + W / 2, zc, zf: F.zc + lado * (CZ + RD) };
    s.porta = { x: cx + dx, zIn: zc + lado * 0.8, zOut: zc - lado * 0.75 };
    SALAS[k] = s;
  }
  ANDARES3D.forEach((salas, f) => { let col = 0; for (const [k, w] of salas) { def(k, col, w, -1, f); col += w; } });
  const L = (s, x, z) => new THREE.Vector3(s.cx + x, 0, s.cz + z); // posição local da sala → mundo

  /* =================== construção do escritório =================== */
  const paineis = {}, telasDan = {}, girar = [], piscar = [];
  const vidro = new THREE.MeshStandardMaterial({ color: 0xa8c8ff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const metal = M(0x2a2d35, { metalness: 0.6, roughness: 0.35 });
  function divisoria(pai, x1, z1, x2, z2, h = 2.6, cor = null, buracos = []) {
    // parede de vidro com caixilho; "buracos" = trechos [a,b] (distância a partir do início) sem vidro (portas)
    const Lt = Math.hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / Lt, uz = (z2 - z1) / Lt;
    let ini = 0; const trechos = [];
    for (const [a, b] of [...buracos].sort((p, q) => p[0] - q[0])) { if (a > ini) trechos.push([ini, a]); ini = b; }
    if (ini < Lt) trechos.push([ini, Lt]);
    for (const [a, b] of trechos) {
      const ax = x1 + ux * a, az = z1 + uz * a, bx = x1 + ux * b, bz = z1 + uz * b, mx = (ax + bx) / 2, mz = (az + bz) / 2, w = b - a, rot = -Math.atan2(bz - az, bx - ax);
      const v = plano(pai, w, h - 0.15, vidro, mx, 0.15 + (h - 0.15) / 2, mz); v.rotation.y = rot; v.userData.vidro = true;
      malha(pai, caixa(w, 0.15, 0.1), metal, mx, 0.075, mz).rotation.y = rot;
      malha(pai, caixa(w, 0.06, 0.08), metal, mx, h, mz).rotation.y = rot;
      const nps = Math.max(1, Math.ceil(w / 1.8));
      for (let i = 0; i <= nps; i++) { const d = a + w * i / nps; malha(pai, caixa(0.06, h, 0.06), metal, x1 + ux * d, h / 2, z1 + uz * d); }
      if (cor) neon(pai, ax, az, bx, bz, h + 0.04, cor, 0.04);
    }
  }
  function tapete(s, simbolo, cor, w = 6.6, d = 5.4, z = -0.4) {
    const t = textura(1024, 840), g = t.g, c = hex(cor);
    g.fillStyle = 'rgba(10,11,16,.92)'; g.fillRect(0, 0, 1024, 840);
    g.strokeStyle = c; g.globalAlpha = 0.8; g.lineWidth = 14; g.strokeRect(24, 24, 976, 792); g.lineWidth = 4; g.strokeRect(54, 54, 916, 732); g.globalAlpha = 1;
    g.beginPath(); g.arc(512, 420, 230, 0, Math.PI * 2); g.fillStyle = c + '22'; g.fill(); g.lineWidth = 10; g.strokeStyle = c; g.stroke();
    g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${simbolo.length > 1 ? 220 : 300}px Sora, "Segoe UI Symbol", sans-serif`; g.fillText(simbolo, 512, 432);
    chao(estatico, w, d, new THREE.MeshStandardMaterial({ map: t.t, roughness: 1, transparent: true }), s.cx, s.cz + z, 0.008);
  }
  function placaChao(s, texto, cor) { // nome da sala pintado no corredor, na frente da porta
    const t = textura(512, 96), g = t.g;
    g.font = '800 46px Sora, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = cor; g.globalAlpha = 0.85; g.fillText(texto.toUpperCase(), 256, 50);
    chao(estatico, 3.4, 0.64, new THREE.MeshBasicMaterial({ map: t.t, transparent: true, depthWrite: false }), s.porta.x + (s.k === 'lounge' ? 2.1 : -2.1), s.porta.zOut, 0.012);
  }
  function painelParede(s, w = 3.0, h = 1.7) { // painel com o lucro do dia da sala, na parede do fundo, virado para a câmera
    const t = textura(768, 432), x = s.lado === 1 ? -0.9 : 0, z = s.lado === -1 ? -RD / 2 + 0.16 : -RD / 2 + 0.3, p = L(s, x, z);
    malha(vivo, caixa(w + 0.14, h + 0.14, 0.08), M(0x050507), p.x, 1.95, p.z - 0.05);
    plano(vivo, w, h, new THREE.MeshBasicMaterial({ map: t.t, toneMapped: false }), p.x, 1.95, p.z);
    return t;
  }

  const creme = M(0xeee4cf, { roughness: 0.7 }), ouroM = M(0xd4af37, { metalness: 0.85, roughness: 0.3, emissive: 0x3a2a00, emissiveIntensity: 0.35 });
  const ZF = ZMIN - 0.3, ZB = ZMAX + 0.25, PROF = ZB - ZF, ZM = (ZF + ZB) / 2; // laje do andar
  function laje(f) {
    naAndar(f);
    malha(estatico, caixa(PISO_W + 0.5, 0.36, PROF), creme, 0, -0.18, ZM).castShadow = true;
    // frisos dourados na borda da laje (a marca do prédio visto de fora)
    for (const y of [-0.04, -0.33]) { malha(estatico, caixa(PISO_W + 0.56, 0.05, 0.05), ouroM, 0, y, ZB + 0.01); malha(estatico, caixa(0.05, 0.05, PROF + 0.04), ouroM, XA + 0.26, y, ZM); }
    if (f === NF - 1) return;
    // varanda: piso claro, guarda-corpo de vidro com corrimão dourado
    const pv = PISOS.marmore(true); pv.t.repeat.set(5, 0.9);
    chao(estatico, PISO_W, ZMAX - (ZMIN + RD), new THREE.MeshStandardMaterial({ map: pv.t, roughness: 0.35 }), 0, (ZMAX + ZMIN + RD) / 2, 0.004);
    const v = plano(estatico, PISO_W, 1.0, vidro, 0, 0.55, ZMAX + 0.08); v.userData.vidro = true;
    malha(estatico, caixa(PISO_W, 0.05, 0.07), ouroM, 0, 1.06, ZMAX + 0.08);
    for (let x = X0 + 0.02; x <= XA + 0.01; x += 2.25) malha(estatico, caixa(0.04, 1.05, 0.04), metal, x, 0.53, ZMAX + 0.08);
    // lateral direita: pano de vidro do piso ao teto, com montantes
    const vl = plano(estatico, PROF, UP - 0.36, vidro, XA + 0.2, (UP - 0.36) / 2, ZM, Math.PI / 2); vl.userData.vidro = true;
    for (let z = ZF; z <= ZB; z += 2.4) malha(estatico, caixa(0.06, UP - 0.36, 0.06), metal, XA + 0.2, (UP - 0.36) / 2, z);
    // faixas de luz no teto
    for (const z of [ZMIN + 2, ZMIN + 6]) malha(estatico, caixa(PISO_W - 1, 0.04, 0.22), new THREE.MeshBasicMaterial({ color: 0xfff3d6 }), 0, UP - 0.4, z).castShadow = false;
    neon(estatico, X0, 0.02, XA, 0.02, 0.012, 0xd4af37, 0.03);
  }
  // núcleo do elevador: coluna escura à esquerda, de cima a baixo, com janelas acesas e o emblema no alto
  function montarNucleo() {
    naAndar(0); const xn = X0 - NUC / 2 - 0.05, alt = TOPO + 4.2, esc = M(0x1b1e2a, { roughness: 0.55, metalness: 0.2 });
    malha(estatico, caixa(NUC, alt, PROF), esc, xn, alt / 2 - 0.36, ZM);
    malha(estatico, caixa(NUC + 0.3, 0.3, PROF + 0.3), ouroM, xn, alt - 0.2, ZM);
    const jan = textura(128, 512); { const g = jan.g; g.fillStyle = '#0d0f18'; g.fillRect(0, 0, 128, 512); for (let y = 8; y < 512; y += 22) for (let x = 10; x < 128; x += 28) { g.fillStyle = Math.random() < 0.72 ? (Math.random() < 0.8 ? '#ffd58a' : '#9fc7ff') : '#20243a'; g.fillRect(x, y, 18, 12); } }
    jan.t.wrapT = THREE.RepeatWrapping; jan.t.repeat.set(1, NF);
    plano(estatico, NUC - 0.5, alt - 1.2, new THREE.MeshBasicMaterial({ map: jan.t }), xn, alt / 2, ZB + 0.01);
    for (let f = 0; f < NF; f++) { // porta do elevador em cada andar, na face que dá para a varanda
      const y = ANDAR[f].y; malha(estatico, caixa(0.08, 2.5, 1.7), ouroM, X0 + 0.01, y + 1.25, 0);
      malha(estatico, caixa(0.1, 2.3, 1.4), M(0x2a2d36, { metalness: 0.7, roughness: 0.25 }), X0 + 0.03, y + 1.15, 0);
      const t = textura(128, 64), g = t.g; g.fillStyle = '#0b0c10'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#f5c542'; g.font = '800 40px Sora'; g.textAlign = 'center'; g.fillText(String(f + 1).padStart(2, '0'), 64, 46);
      plano(estatico, 0.5, 0.25, new THREE.MeshBasicMaterial({ map: t.t }), X0 + 0.09, y + 2.75, 0, Math.PI / 2);
    }
    // emblema próprio: velas de gráfico num círculo dourado
    const em = textura(512, 512); { const g = em.g; g.fillStyle = '#0b0c12'; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill(); g.lineWidth = 18; g.strokeStyle = '#d4af37'; g.stroke();
      [[150, 300, 120, '#34d399'], [230, 250, 170, '#34d399'], [310, 200, 210, '#fb7185'], [390, 150, 240, '#34d399']].forEach(([x, y, h, c]) => { g.fillStyle = c; g.fillRect(x - 26, y, 52, h * 0.7); g.fillRect(x - 4, y - 30, 8, h * 0.7 + 60); });
      g.fillStyle = '#f5c542'; g.font = '800 54px Sora'; g.textAlign = 'center'; g.fillText('SALA', 256, 120); }
    plano(estatico, NUC - 0.4, NUC - 0.4, new THREE.MeshBasicMaterial({ map: em.t, transparent: true }), xn, alt - 2.0, ZB + 0.03);
  }
  // térreo de fora: jardim, calçada, rua com carros e a cidade em volta
  const carros = [];
  function montarRua() {
    const g = rua, zr = 11.5;
    const grama = textura(256, 256); { const c = grama.g; c.fillStyle = '#1f3a24'; c.fillRect(0, 0, 256, 256); ruido(c, 256, 256, 5000, () => `rgba(${Math.random() < 0.5 ? '90,140,80' : '10,30,15'},${Math.random() * 0.4})`, 2); }
    repetir(grama, 6, 3); const gr = plano(g, 70, 36, new THREE.MeshStandardMaterial({ map: grama.t, roughness: 1 }), -2, -0.4, -6); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true;
    // luzes da cidade no chão até o horizonte
    const lz = textura(1024, 1024); { const c = lz.g; c.fillStyle = '#121022'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 4000; i++) { c.fillStyle = Math.random() < 0.75 ? `rgba(255,${180 + Math.random() * 60 | 0},110,${0.3 + Math.random() * 0.6})` : 'rgba(160,190,255,.6)'; c.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); } c.strokeStyle = 'rgba(255,190,110,.35)'; c.lineWidth = 2; for (let i = 0; i < 1024; i += 64) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 40, 1024); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(1024, i + 30); c.stroke(); } }
    repetir(lz, 3, 3); const ci = plano(g, 1400, 1400, new THREE.MeshBasicMaterial({ map: lz.t }), 0, -0.6, -200); ci.rotation.x = -Math.PI / 2;
    // calçada em volta do prédio
    const cal = PISOS.concreto(); cal.t.repeat.set(12, 3);
    const pc = plano(g, 64, 9.6, new THREE.MeshStandardMaterial({ map: cal.t, color: 0xb8b2a6, roughness: 0.9 }), -2, -0.37, 5.3); pc.rotation.x = -Math.PI / 2; pc.receiveShadow = true;
    malha(g, caixa(64, 0.1, 9.6), M(0x6b6660), -2, -0.43, 5.3);
    // jardim na frente do prédio com palmeiras e arbustos
    const jd = plano(g, 22, 2.4, new THREE.MeshStandardMaterial({ map: grama.t, roughness: 1 }), 0, -0.34, 3.0); jd.rotation.x = -Math.PI / 2;
    malha(g, caixa(22.2, 0.18, 0.15), M(0xd9d2c2), 0, -0.3, 4.25);
    for (const x of [-9.5, -3.5, 3, 9.5]) cidade3d(g, 'tree_palm', x, 3.0, Math.random() * 6, 6.5);
    for (const x of [-6.5, 0, 6.5]) { const b = cidade3d(g, 'bush_large', x, 3.1, Math.random() * 6, 0.9); if (b) b.position.y = -0.35; }
    g.children.slice(-7).forEach(o => { o.position.y = -0.35; });
    for (const [x, z] of [[-20, 2], [-24, -6], [17, -3], [20, -10], [-21, -15], [16, -16]]) { const a = cidade3d(g, Math.random() < 0.5 ? 'tree_oak' : 'tree_fat', x, z, Math.random() * 6, 4.5 + Math.random() * 2); if (a) a.position.y = -0.4; }
    // rua
    const as = textura(512, 128); { const c = as.g; c.fillStyle = '#26262c'; c.fillRect(0, 0, 512, 128); ruido(c, 512, 128, 3000, () => `rgba(255,255,255,${Math.random() * 0.05})`, 2); c.fillStyle = '#e8d27a'; for (let x = 0; x < 512; x += 64) c.fillRect(x, 62, 34, 4); }
    repetir(as, 12, 1); const ru = plano(g, 260, 5.4, new THREE.MeshStandardMaterial({ map: as.t, roughness: 0.85 }), 0, -0.42, zr); ru.rotation.x = -Math.PI / 2; ru.receiveShadow = true;
    const cal2 = plano(g, 260, 3, new THREE.MeshStandardMaterial({ map: cal.t, color: 0x9a958c, roughness: 0.9 }), 0, -0.37, zr + 4.2); cal2.rotation.x = -Math.PI / 2;
    // postes
    for (let x = -26; x <= 24; x += 10) { malha(g, new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8), M(0x22252c, { metalness: 0.6 }), x, 1.7, 9.4); malha(g, caixa(0.8, 0.06, 0.12), M(0x22252c), x, 3.8, 9.7); malha(g, caixa(0.36, 0.06, 0.2), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }), x, 3.76, 9.95).castShadow = false; }
    // carros parados na frente e passando na rua
    const NC = ['sedan', 'suv', 'suv_luxury', 'taxi', 'sedan_sports', 'van'];
    [[-14, 8.9], [-6.5, 8.9], [8, 8.9], [14.5, 8.9]].forEach(([x, z], i) => { const c = cidade3d(g, NC[(i * 2) % 6], x, z, Math.PI / 2, null, 1.8); if (c) c.position.y = -0.42; });
    for (let i = 0; i < 6; i++) { const ida = i % 2 === 0, c = cidade3d(g, NC[(i + 1) % 6], -60 + i * 22, zr + (ida ? 1.25 : -1.25), ida ? Math.PI / 2 : -Math.PI / 2, null, 1.8); if (c) { c.position.y = -0.42; c.traverse(o => { o.userData.vivo = true; o.castShadow = false; }); carros.push({ o: c, v: (ida ? 1 : -1) * (5 + Math.random() * 3) }); } }
    // prédios da cidade em volta (caixas com janelas acesas), mais altos atrás
    const janelas = [0, 1, 2].map(k => { const t = textura(128, 256), c = t.g; c.fillStyle = ['#151729', '#1b1730', '#121a26'][k]; c.fillRect(0, 0, 128, 256);
      for (let y = 6; y < 256; y += 14) for (let x = 6; x < 128; x += 16) if (Math.random() < 0.45) { c.fillStyle = Math.random() < 0.8 ? '#ffd58a' : '#a6c8ff'; c.globalAlpha = 0.5 + Math.random() * 0.5; c.fillRect(x, y, 9, 7); c.globalAlpha = 1; }
      t.t.wrapS = t.t.wrapT = THREE.RepeatWrapping; return t.t; });
    const geo = new THREE.BoxGeometry(1, 1, 1); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const INST = janelas.map(t => { t.repeat.set(2, 5); const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.8, color: 0x8088a8 }), 30); m.count = 0; m.userData.vivo = true; g.add(m); return m; });
    const mat4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), pos = new THREE.Vector3(), esc = new THREE.Vector3();
    for (let i = 0; i < 90; i++) {
      const x = -260 + rnd() * 520, z = -110 - rnd() * 260, d = Math.hypot(x, z);
      const w = 9 + rnd() * 16, h = 10 + rnd() * (d > 220 ? 60 : 32), im = INST[i % 3];
      mat4.compose(pos.set(x, h / 2 - 0.5, z), q0, esc.set(w, h, w * (0.7 + rnd() * 0.6))); im.setMatrixAt(im.count++, mat4);
      if (rnd() < 0.3) { const l = malha(g, new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b3b }), x, h - 0.2, z); l.castShadow = false; }
    }
  }

  function montarEscritorio() {
    for (let f = 0; f < NF; f++) laje(f);
    // telhado do terraço: guarda-corpo de vidro em volta
    naAndar(NF - 1);
    for (const [x1, z1, x2, z2] of [[X0, ZB, XA, ZB], [XA + 0.2, ZB, XA + 0.2, ZF], [X0, ZF, XA + 0.2, ZF]]) {
      const Lg = Math.hypot(x2 - x1, z2 - z1), v = plano(estatico, Lg, 1.05, vidro, (x1 + x2) / 2, 0.55, (z1 + z2) / 2, -Math.atan2(z2 - z1, x2 - x1)); v.userData.vidro = true;
      const c = malha(estatico, caixa(Lg, 0.05, 0.07), ouroM, (x1 + x2) / 2, 1.07, (z1 + z2) / 2); c.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    }
    montarNucleo(); montarRua();
    for (const s of Object.values(SALAS)) {
      naAndar(s.andar);
      const n = s.k, tema = TEMAS[n], info = A().find(a => a.n === n) || INFO[n], cor = corNum(info?.cor || '#f5c542');
      if (n === 'lounge') { decorar(s, tema.extra); continue; }
      const pt = tema.piso(); if (s.w > 1) pt.t.repeat.x *= s.w; chao(estatico, s.W, RD, new THREE.MeshStandardMaterial({ map: pt.t, roughness: n === 2 || n === 5 || n === 7 ? 0.3 : n === 3 || n === 'dan' ? 0.25 : 0.65, metalness: n === 2 || n === 5 ? 0.25 : 0.05 }), s.cx, s.cz);
      neon(estatico, s.x0 + 0.08, s.zf + 0.08, s.x1 - 0.08, s.zf + 0.08, 0.02, cor, 0.035);
      // fundo: parede inteira com a textura do tema, janelas para a cidade e o painel da sala; frente: vidro com a porta
      const pw = tema.parede(); pw.t.repeat.x = s.W / 3;
      malha(estatico, caixa(s.W, UP - 0.36, 0.2), new THREE.MeshStandardMaterial({ map: pw.t, roughness: 0.9 }), s.cx, (UP - 0.36) / 2, s.zf - 0.1);
      for (const jx of s.w === 1 ? [-3.05, 3.05] : [-6.8, -3.0, 3.0, 6.8]) { const j = L(s, jx, -RD / 2 + 0.11); plano(estatico, 2.1, 1.7, new THREE.MeshBasicMaterial({ map: cidade(tema.ceu).t }), j.x, 1.85, j.z);
        for (const y of [0.96, 2.74]) malha(estatico, caixa(2.3, 0.08, 0.1), metal, j.x, y, j.z + 0.02);
        for (const d of [-1.1, 0, 1.1]) malha(estatico, caixa(0.06, 1.8, 0.08), metal, j.x + d, 1.85, j.z + 0.02); }
      neon(estatico, s.x0, s.zf + 0.02, s.x1, s.zf + 0.02, UP - 0.42, cor, 0.04);
      neon(estatico, s.x0, s.zc, s.x1, s.zc, 0.015, cor, 0.05); // frente aberta (corte), só a faixa na cor da sala no chão
      if (s.x0 > X0 + 0.1) divisoria(estatico, s.x0, s.zc, s.x0, s.zf, UP - 0.36, null);
      if (info && n !== 'bib' && n !== 'reuniao' && n !== 'placar') tapete(s, info.simbolo, cor, n === 'dan' ? 5.4 : 6.8 + (s.w - 1) * 3, n === 'dan' ? 4.4 : 5.2, n === 'dan' ? 0.9 : -0.45);
      placaChao(s, info?.nome || '', hex(cor));
      if (n !== 'dan' && n !== 'bib' && n !== 'reuniao' && n !== 'placar') paineis[n] = painelParede(s);
      decorar(s, tema.extra);
    }
    naAndar(0);
    for (const sp of SPOTS) { const y = SALAS[sp.sala].y; sp.p.y = y; (sp.via || []).forEach(v => { v.y = y; }); }
  }

  // decoração própria de cada sala
  function decorar(s, extra) {
    const P = (x, z) => L(s, x, z);
    const vaso = (x, z, esc = 2.6) => { const p = P(x, z); return kenney(estatico, 'pottedPlant', p.x, p.z, Math.random() * 6, esc) || planta(estatico, p.x, p.z, 0.9); };
    const hw = s.W / 2 - 0.55;
    if (extra !== 'lounge' && extra !== 'dan' && extra !== 'placar') { vaso(-hw, s.lado === -1 ? -3.5 : 3.4); vaso(hw, s.lado === -1 ? -3.5 : 3.4, 2.2); }
    if (extra === 'industrial') { // tubulação no alto e luminárias pendentes
      const m = M(0x2b2d33, { metalness: 0.7, roughness: 0.4 });
      for (const y of [2.75, 2.95]) { const p = P(0, -RD / 2 + 0.3); malha(estatico, new THREE.CylinderGeometry(0.06, 0.06, s.W, 10), m, p.x, y, p.z).rotation.z = Math.PI / 2; }
      for (const [x, z] of [[-2.3, -1.4], [2.3, -1.4], [-2.3, 1.8], [2.3, 1.8]]) { const p = P(x, z); malha(estatico, new THREE.CylinderGeometry(0.01, 0.01, 0.8, 4), m, p.x, 2.95, p.z); malha(estatico, new THREE.ConeGeometry(0.25, 0.22, 16, 1, true), M(0x1b1c20, { side: THREE.DoubleSide, metalness: 0.6 }), p.x, 2.45, p.z); malha(estatico, new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc070 }), p.x, 2.36, p.z).castShadow = false; }
      const e = P(-3.9, 0.6); kenney(estatico, 'bookcaseOpen', e.x, e.z, Math.PI / 2, 2.3);
    }
    if (extra === 'eth' || extra === 'bnb' || extra === 'sol') { // holograma girando sobre um pedestal
      const p = P(-3.7, 0.9); malha(estatico, new THREE.CylinderGeometry(0.42, 0.52, 0.14, 24), M(0x1a1b2e, { metalness: 0.6 }), p.x, 0.07, p.z);
      const c = extra === 'eth' ? 0x8b8cf8 : extra === 'bnb' ? 0xf3ba2f : 0x14f195;
      const geo = extra === 'sol' ? new THREE.TorusKnotGeometry(0.3, 0.09, 80, 10) : new THREE.OctahedronGeometry(0.5, 0);
      const d = malha(vivo, geo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.7, transparent: true, opacity: 0.85, metalness: 0.3, roughness: 0.2 }), p.x, 1.45, p.z);
      if (extra !== 'sol') d.scale.y = 1.5; d.castShadow = false; girar.push({ o: d, y: 1.45 });
    }
    if (extra === 'doge') { // foguete "rumo à lua"
      const p = P(-3.7, 0.9), g = new THREE.Group(); g.position.copy(p); vivo.add(g);
      malha(g, new THREE.CylinderGeometry(0.22, 0.26, 1.1, 16), M(0xf2f2f2, { roughness: 0.4 }), 0, 0.85, 0);
      malha(g, new THREE.ConeGeometry(0.22, 0.45, 16), M(0xe1b303, { roughness: 0.4 }), 0, 1.62, 0);
      for (let i = 0; i < 3; i++) { const f = malha(g, caixa(0.04, 0.35, 0.3), M(0xe1b303), Math.sin(i * 2.1) * 0.24, 0.45, Math.cos(i * 2.1) * 0.24); f.rotation.y = i * 2.1; }
      malha(g, new THREE.SphereGeometry(0.09, 12, 8), M(0x60a5fa, { emissive: 0x1d4ed8, emissiveIntensity: 0.6 }), 0, 1.05, 0.22);
      const fogo = malha(g, new THREE.ConeGeometry(0.16, 0.4, 12), new THREE.MeshBasicMaterial({ color: 0xff9f1c }), 0, 0.12, 0); fogo.rotation.x = Math.PI; fogo.castShadow = false; piscar.push(fogo);
      girar.push({ o: g, y: 0, flutua: 0.05 });
    }
    if (extra === 'ouro') { // barras de ouro no pedestal e estante
      const o = M(0xd4af37, { metalness: 0.9, roughness: 0.25, emissive: 0x3a2a00, emissiveIntensity: 0.4 });
      const p = P(-3.7, 0.9); malha(estatico, caixa(0.8, 0.9, 0.8), M(0x2a1a10, { roughness: 0.4 }), p.x, 0.45, p.z);
      for (let c = 0; c < 3; c++) for (let i = 0; i < 3 - c; i++) malha(estatico, caixa(0.22, 0.08, 0.11), o, p.x - 0.24 + i * 0.24 + c * 0.12, 0.94 + c * 0.08, p.z);
      const e = P(4.2, 0.3); estante(estatico, e.x, e.z, -Math.PI / 2);
    }
    if (extra === 'lab') { // quadro branco com fórmulas e bancada
      const q = textura(512, 320); { const g = q.g; g.fillStyle = '#f7f9fb'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#1f6f5a'; g.font = '600 30px "Inter Tight",sans-serif'; ['p = 1/(1+e^-w·x)', 'nota = ret − ½·queda', 'RSI = 100 − 100/(1+RS)', 'walk-forward A→B→C'].forEach((t, i) => g.fillText(t, 24, 60 + i * 66)); }
      const p = P(-4.42, 0.4); malha(estatico, caixa(0.06, 1.3, 2.1), M(0x9aa3ad), p.x, 1.6, p.z); plano(estatico, 2, 1.2, new THREE.MeshBasicMaterial({ map: q.t }), p.x + 0.04, 1.6, p.z, Math.PI / 2);
      const b = P(3.95, 0.3); malha(estatico, caixa(0.8, 0.9, 1.6), M(0xf2f4f7), b.x, 0.45, b.z);
      for (let i = 0; i < 3; i++) malha(estatico, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 10), M([0x34d399, 0x60a5fa, 0xf5c542][i], { transparent: true, opacity: 0.75, emissive: [0x34d399, 0x60a5fa, 0xf5c542][i], emissiveIntensity: 0.4 }), b.x, 1.05, b.z - 0.5 + i * 0.5).userData.vivo = true;
    }
    if (extra === 'redacao') { // estante, rádio e pilhas de jornal
      const e = P(-3.95, 0.4); kenney(estatico, 'bookcaseClosedWide', e.x, e.z, Math.PI / 2, 2.2);
      const r = P(3.85, 0.4); kenney(estatico, 'table', r.x, r.z, Math.PI / 2, 1.5); const ra = kenney(estatico, 'radio', r.x, r.z - 0.3, -Math.PI / 2, 1.6); if (ra) ra.position.y = 0.5;
      for (let i = 0; i < 6; i++) malha(estatico, caixa(0.42, 0.04, 0.3), M(i % 2 ? 0xe8e4d8 : 0xd8d2c2), r.x, 0.52 + i * 0.04, r.z + 0.35).rotation.y = i * 0.15;
    }
    if (extra === 'lounge') montarTerraco(s, P);
    if (extra === 'biblioteca') montarBiblioteca(s, P);
    if (extra === 'pesquisa') montarPesquisa(s, P);
    if (extra === 'reuniao') montarReuniao(s, P);
    if (extra === 'dan') montarSalaDan(s, P);
    if (extra === 'placar') montarPlacar(s, P);
  }

  /* ---------- lounge: TV, sofá, poltrona, sinuca, bebedouro e café ---------- */
  const SPOTS = []; // lugares onde as pessoas ficam no terraço e na biblioteca
  let tvLounge = null, bolaBranca = null;
  let agua = null;
  function montarTerraco(s, P) {
    // deque de madeira no terraço inteiro (inclusive onde seria a varanda)
    const dq = PISOS.madeira(28, 1.35); dq.t.repeat.set(5, 2.6);
    chao(estatico, PISO_W, ZMAX - ZMIN, new THREE.MeshStandardMaterial({ map: dq.t, roughness: 0.7 }), 0, (ZMAX + ZMIN) / 2, 0.004);
    // piscina na frente
    const pis = P(5, 5.5); malha(estatico, caixa(7.4, 0.35, 2.8), M(0xe8e1d4, { roughness: 0.5 }), pis.x, 0.17, pis.z);
    const ag = textura(256, 128); { const g = ag.g; const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#5fd4f0'); gr.addColorStop(1, '#1a8fc0'); g.fillStyle = gr; g.fillRect(0, 0, 256, 128); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; for (let i = 0; i < 40; i++) { g.beginPath(); const x = Math.random() * 256, y = Math.random() * 128; g.moveTo(x, y); g.quadraticCurveTo(x + 10, y - 4, x + 20, y); g.stroke(); } }
    ag.t.wrapS = ag.t.wrapT = THREE.RepeatWrapping; ag.t.repeat.set(2, 1); agua = ag.t;
    chao(vivo, 7.0, 2.4, new THREE.MeshStandardMaterial({ map: ag.t, roughness: 0.1, metalness: 0.1, emissive: 0x0e5a7a, emissiveIntensity: 0.6 }), pis.x, pis.z, 0.36);
    for (const x of [-2, 0.2, 2.4]) { const e = P(5 + x, 2.75); malha(estatico, caixa(0.62, 0.1, 1.5), M(0xf4f1ea, { roughness: 0.5 }), e.x, 0.32, e.z + 0.1); const ec = malha(estatico, caixa(0.62, 0.1, 0.62), M(0xf4f1ea, { roughness: 0.5 }), e.x, 0.5, e.z - 0.72); ec.rotation.x = 0.6; for (const sx of [-0.26, 0.26]) for (const sz of [-0.5, 0.7]) malha(estatico, caixa(0.05, 0.27, 0.05), metal, e.x + sx, 0.14, e.z + sz); }
    for (const x of [1.2, 8.8]) { const q = P(x, 5.5); cidade3d(estatico, 'tree_palm', q.x, q.z, Math.random() * 6, 3.6); }
    // bar ao fundo à direita: balcão, prateleira de garrafas e banquetas
    const bar = P(5.2, -3.2); malha(estatico, caixa(5.4, 1.05, 0.7), M(0x5a3a22, { roughness: 0.45 }), bar.x, 0.53, bar.z + 0.9); malha(estatico, caixa(5.6, 0.06, 0.85), M(0xd9d2c2, { roughness: 0.3 }), bar.x, 1.08, bar.z + 0.9);
    malha(estatico, caixa(5.6, 2.6, 0.3), M(0x2a1d14), bar.x, 1.3, bar.z - 0.6);
    const CG = [0x2f7d4a, 0x8a2b2b, 0xd9a441, 0x5b8e7d, 0x9fc7ff, 0xc8553d];
    for (const y of [1.3, 1.9, 2.5]) { malha(estatico, caixa(5.2, 0.04, 0.3), M(0x8a6a40), bar.x, y, bar.z - 0.35); for (let i = 0; i < 16; i++) malha(estatico, new THREE.CylinderGeometry(0.04, 0.05, 0.32, 8), M(CG[(i + y * 10) % 6 | 0], { roughness: 0.2, transparent: true, opacity: 0.85 }), bar.x - 2.4 + i * 0.32, y + 0.18, bar.z - 0.35); }
    malha(estatico, caixa(5.4, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xff9ad5 }), bar.x, 2.75, bar.z - 0.44).castShadow = false;
    for (let i = 0; i < 5; i++) { const b = P(3.2 + i, -1.6); malha(estatico, new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14), M(0xd94f30), b.x, 0.75, b.z); malha(estatico, new THREE.CylinderGeometry(0.03, 0.12, 0.74, 8), metal, b.x, 0.37, b.z); }
    // fliperamas ao fundo à esquerda
    const CF = ['#c084fc', '#34d399', '#f97316'];
    CF.forEach((c, i) => { const q = P(-6.6 + i * 1.15, -3.4), g = new THREE.Group(); g.position.copy(q); estatico.add(g);
      malha(g, caixa(0.95, 1.9, 0.8), M(0x15151c, { roughness: 0.4 }), 0, 0.95, 0); malha(g, caixa(0.97, 0.12, 0.82), M(corNum(c), { emissive: corNum(c), emissiveIntensity: 0.6 }), 0, 1.86, 0);
      const t = textura(128, 128), gg = t.g; gg.fillStyle = '#05060c'; gg.fillRect(0, 0, 128, 128); gg.fillStyle = c; for (let k = 0; k < 14; k++) gg.fillRect(Math.random() * 110, Math.random() * 110, 10, 10); gg.fillStyle = '#fff'; gg.fillRect(56, 100, 16, 16);
      const tl = plano(g, 0.72, 0.6, new THREE.MeshBasicMaterial({ map: t.t }), 0, 1.4, 0.41); tl.rotation.x = -0.15; malha(g, caixa(0.9, 0.08, 0.35), M(0x22232c), 0, 0.98, 0.5); });
    // telão de notícias (o jornal da sala) em pé, virado para o sofá
    const tv = P(-1.5, -3.3); malha(estatico, caixa(0.2, 1.1, 0.2), metal, tv.x, 0.55, tv.z); malha(vivo, caixa(3.6, 2.1, 0.12), M(0x060608, { roughness: 0.3 }), tv.x, 2.1, tv.z);
    tvLounge = textura(1024, 576); plano(vivo, 3.4, 1.92, new THREE.MeshBasicMaterial({ map: tvLounge.t, toneMapped: false }), tv.x, 2.1, tv.z + 0.065);
    const so = P(-1.5, -0.6); kenney(estatico, 'loungeSofa', so.x, so.z, Math.PI, 2.7, { carpet: 0x2b4a6b });
    const mc = P(-1.5, -1.7); kenney(estatico, 'tableCoffee', mc.x, mc.z, 0, 2.0);
    // mesa de pôquer redonda com cadeiras
    const pk = P(-5.6, 0.6); malha(estatico, new THREE.CylinderGeometry(1.0, 1.0, 0.1, 32), M(0x3b2618, { roughness: 0.5 }), pk.x, 0.78, pk.z); malha(estatico, new THREE.CylinderGeometry(0.88, 0.88, 0.02, 32), M(0x1f6b45, { roughness: 0.95 }), pk.x, 0.84, pk.z); malha(estatico, new THREE.CylinderGeometry(0.12, 0.3, 0.76, 12), M(0x1c1d22), pk.x, 0.38, pk.z);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, c = cadeira(estatico); c.position.set(pk.x + Math.sin(a) * 1.45, 0, pk.z + Math.cos(a) * 1.45); c.rotation.y = a + Math.PI; c.scale.setScalar(1.1);
      for (let k = 0; k < 3; k++) malha(estatico, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10), M([0xd62828, 0x1d4ed8, 0xf5f5f5][k]), pk.x + Math.sin(a) * 0.6, 0.86 + k * 0.02, pk.z + Math.cos(a) * 0.6); }
    // sinuca
    const st = P(2.6, 0.4), sn = new THREE.Group(); sn.position.copy(st); estatico.add(sn);
    const madeira = M(0x4a2a17, { roughness: 0.5 }), feltro = M(0x1d4f8a, { roughness: 0.95 });
    malha(sn, caixa(2.6, 0.12, 1.5), madeira, 0, 0.76, 0); malha(sn, caixa(2.36, 0.04, 1.26), feltro, 0, 0.83, 0);
    for (const [x, z, w, d] of [[0, 0.68, 2.6, 0.14], [0, -0.68, 2.6, 0.14], [1.24, 0, 0.14, 1.5], [-1.24, 0, 0.14, 1.5]]) malha(sn, caixa(w, 0.1, d), madeira, x, 0.88, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) malha(sn, caixa(0.16, 0.72, 0.16), madeira, sx * 1.1, 0.36, sz * 0.6);
    const bolas = [0xf5c542, 0x1d4ed8, 0xd62828, 0x6a1b9a, 0xf77f00, 0x2a9d8f, 0x7a1c1c, 0x111111];
    [[0.55, 0], [0.66, 0.06], [0.66, -0.06], [0.77, 0.12], [0.77, 0], [0.77, -0.12], [0.88, 0.06], [0.88, -0.06]].forEach(([x, z], i) => malha(estatico, new THREE.SphereGeometry(0.05, 14, 10), M(bolas[i], { roughness: 0.2 }), st.x + x, 0.9, st.z + z));
    bolaBranca = malha(vivo, new THREE.SphereGeometry(0.05, 14, 10), M(0xffffff, { roughness: 0.2 }), st.x - 0.6, 0.9, st.z);
    // pingue-pongue
    const pp = P(6.6, 0.4); malha(estatico, caixa(2.4, 0.06, 1.35), M(0x1d5f8a, { roughness: 0.6 }), pp.x, 0.76, pp.z); malha(estatico, caixa(0.03, 0.15, 1.4), M(0xf4f1ea), pp.x, 0.86, pp.z); malha(estatico, caixa(2.4, 0.005, 0.02), M(0xffffff), pp.x, 0.795, pp.z);
    for (const sx of [-1, 1]) malha(estatico, caixa(0.1, 0.72, 1.1), M(0x1c1d22), pp.x + sx * 0.9, 0.37, pp.z);
    // pérgola com cordão de luzes e espreguiçadeiras
    for (const x of [-8.2, -3.2]) for (const z of [-2.6, 2.6]) { const q = P(x, z); malha(estatico, caixa(0.18, 3, 0.18), M(0x3b2618), q.x, 1.5, q.z); }
    for (let k = 0; k < 7; k++) { const q = P(-8.2 + k * 0.83, 0); malha(estatico, caixa(0.1, 0.14, 5.4), M(0x4a2f1c), q.x, 3.0, q.z); }
    const fios = [[P(-8.8, 4.0), P(8.8, 4.0)], [P(-8.8, -2.0), P(8.8, -2.0)]];
    for (const [a, b] of fios) { for (const q of [a, b]) malha(estatico, new THREE.CylinderGeometry(0.04, 0.05, 3.2, 6), metal, q.x, 1.6, q.z);
      for (let i = 0; i <= 24; i++) { const t = i / 24, x = a.x + (b.x - a.x) * t, y = 3.1 - Math.sin(t * Math.PI) * 0.5, l = malha(estatico, new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffd98a : 0xff9ad5 }), x, y, a.z); l.castShadow = false; } }
    for (const q of [P(-8.4, -3.6), P(8.4, -1.0), P(-8.4, 3.2)]) vasoL(q);
    // lugares do terraço
    const viaF = [P(-6.8, 3.0)], viaT = [P(-6.8, 3.0), P(-6.8, -1.6)];
    const add = (x, z, rot, pose, o = {}) => SPOTS.push({ sala: 'lounge', p: P(x, z), rot, pose, ...o });
    add(-2.1, -0.65, Math.PI, 'sofa', { sentado: true, via: viaT }); add(-0.9, -0.65, Math.PI, 'sofa', { sentado: true, via: viaT });
    add(-1.5, -0.65, Math.PI, 'sofa', { sentado: true, via: viaT });
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; add(-5.6 + Math.sin(a) * 1.45, 0.6 + Math.cos(a) * 1.45, a + Math.PI, 'poquer', { sentado: true, via: viaF }); }
    add(1.0, 0.4, Math.PI / 2, 'sinuca', { via: viaF }); add(4.2, 1.2, -Math.PI / 2 - 0.4, 'tv', { via: viaF });
    add(5.0, 0.4, Math.PI / 2, 'pingue', { via: viaF }); add(8.2, 0.4, -Math.PI / 2, 'pingue', { via: viaF });
    for (let i = 0; i < 3; i++) add(-6.6 + i * 1.15, -2.6, Math.PI, 'fliper', { via: viaT });
    for (let i = 0; i < 4; i++) add(3.2 + i, -1.15, Math.PI, 'beber', { via: viaT, objeto: 'copo' });
    for (const x of [-2, 0.2, 2.4]) add(5 + x, 2.6, Math.PI, 'deitar', { sentado: true, y: -0.05, via: viaF });
    add(-3.0, 2.2, 0.6, 'dancar', { via: viaF }); add(-1.6, 2.8, -0.4, 'dancar', { via: viaF }); add(0.2, 2.0, 0.2, 'dancar', { via: viaF });
  }
  const vasoL = p => kenney(estatico, 'pottedPlant', p.x, p.z, Math.random() * 6, 2.6) || planta(estatico, p.x, p.z, 0.9);

  /* ---------- sala de resultados: telão com a linha do dia de cada sala ---------- */
  let telaPlacar = null;
  function montarPlacar(s, P) {
    const t = textura(1024, 576), p = P(0, -RD / 2 + 0.16); telaPlacar = t;
    malha(vivo, caixa(5.4, 3.0, 0.08), M(0x050507), p.x, 1.95, p.z - 0.04);
    plano(vivo, 5.2, 2.9, new THREE.MeshBasicMaterial({ map: t.t, toneMapped: false }), p.x, 1.95, p.z + 0.01);
    for (const x of [-1.6, 1.6]) { const q = P(x, 1.2); kenney(estatico, 'loungeSofa', q.x, q.z, Math.PI, 2.5, { carpet: 0x1f4a3a }); }
    const mc = P(0, 0); kenney(estatico, 'tableCoffee', mc.x, mc.z, 0, 2.0);
    vasoL(P(-4.0, -3.4)); vasoL(P(4.0, -3.4));
  }
  function pintarPlacar() {
    const t = telaPlacar, S = api.estado(); if (!t || !S) return; const g = t.g;
    g.fillStyle = '#05080b'; g.fillRect(0, 0, 1024, 576); g.fillStyle = '#34d399'; g.fillRect(0, 0, 1024, 8);
    g.fillStyle = '#eef0f6'; g.font = '800 40px Sora'; g.fillText('LINHA DO DIA · POR SALA', 28, 62);
    const salas = A().filter(a => !a.noticias && !a.pesquisa), tot = salas.reduce((s, a) => s + a.hoje + a.aberto, 0);
    g.textAlign = 'right'; g.fillStyle = tot >= 0 ? verde : verm; g.font = '800 40px Sora'; g.fillText(sgn(tot), 996, 62); g.textAlign = 'left';
    salas.slice(0, 8).forEach((a, i) => { const y = 120 + i * 56, v = a.hoje + a.aberto;
      g.fillStyle = '#10151c'; g.fillRect(28, y - 34, 968, 48); g.fillStyle = a.cor; g.fillRect(28, y - 34, 8, 48);
      g.fillStyle = '#eef0f6'; g.font = '700 26px Sora'; g.fillText(`${a.simbolo}  ${a.nome.replace('Sala ', '').replace(/^(do|da) /, '')}`, 52, y);
      g.fillStyle = cinza; g.font = '500 22px "Inter Tight"'; g.fillText(`fechado ${sgn(a.hoje)} · aberto ${sgn(a.aberto)} · ${a.operando} operando`, 380, y);
      g.textAlign = 'right'; g.fillStyle = v >= 0 ? verde : verm; g.font = '800 28px Sora'; g.fillText(sgn(v), 984, y); g.textAlign = 'left'; });
    t.t.needsUpdate = true;
  }

  /* ---------- sala de reunião: mesa comprida e telão com as ideias aprovadas e a meta ---------- */
  let telaReuniao = null;
  function montarReuniao(s, P) {
    telaReuniao = painelParede(s, 3.4, 1.9);
    const c = P(0.2, 0.6), g = new THREE.Group(); g.position.copy(c); estatico.add(g);
    malha(g, caixa(1.7, 0.07, 5.0), M(0x3b2a1e, { roughness: 0.35 }), 0, 0.76, 0);
    for (const z of [-2, 2]) malha(g, caixa(0.9, 0.72, 0.12), M(0x1c1d22, { metalness: 0.5 }), 0, 0.36, z);
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) { const ch = cadeira(estatico); ch.position.set(c.x + sx * 1.15, 0, c.z - 1.8 + i * 1.2); ch.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2; ch.scale.setScalar(1.15); }
    for (let i = 0; i < 4; i++) malha(estatico, caixa(0.3, 0.02, 0.22), M(0xf4f1e8), c.x + (i % 2 ? 0.45 : -0.45), 0.81, c.z - 1.8 + i * 1.2);
  }
  function pintarReuniao() {
    const t = telaReuniao, S = api.estado(); if (!t || !S) return; const g = t.g, pq = S.pesquisa, m = S.meta || {};
    g.fillStyle = '#070a12'; g.fillRect(0, 0, 768, 432); g.fillStyle = '#93c5fd'; g.fillRect(0, 0, 768, 8);
    g.fillStyle = '#eef0f6'; g.font = '800 34px Sora'; g.fillText('REUNIÃO · META 90% DE ACERTO', 24, 56);
    const v = m.geral; g.fillStyle = v != null && v >= 0.9 ? verde : '#fbbf24'; g.font = '800 70px Sora'; g.fillText(v == null ? '—' : Math.round(v * 100) + '%', 24, 140);
    g.fillStyle = cinza; g.font = '500 22px "Inter Tight"'; g.fillText(`acerto real · ${m.operacoes || 0} operações · ${pq?.aprovadas || 0} ideias aprovadas`, 200, 128);
    g.fillStyle = '#1c2130'; g.fillRect(24, 160, 720, 14); g.fillStyle = verde; g.fillRect(24, 160, 720 * Math.min(1, v || 0), 14); g.fillStyle = '#f5c542'; g.fillRect(24 + 720 * 0.9, 154, 4, 26);
    (pq?.ideias || []).slice(0, 5).forEach((x, i) => { const y = 222 + i * 42; g.fillStyle = x.acerto >= 0.9 ? verde : '#93c5fd'; g.font = '700 22px Sora'; g.fillText(Math.round(x.acerto * 100) + '%', 24, y); g.fillStyle = '#d6dae6'; g.font = '500 21px "Inter Tight"'; g.fillText(T(x.titulo).slice(0, 56), 100, y); });
    t.t.needsUpdate = true;
  }

  /* ---------- biblioteca: estantes, mesas de leitura e poltronas (os pesquisadores vêm ler) ---------- */
  function montarBiblioteca(s, P) {
    for (const x of [-2.9, 0, 2.9]) { const e = P(x, -3.55); kenney(estatico, 'bookcaseClosedWide', e.x, e.z, 0, 2.5); }
    for (const z of [-1.2, 1.4]) { const e = P(-4.05, z); kenney(estatico, 'bookcaseOpen', e.x, e.z, Math.PI / 2, 2.5); }
    const tap = textura(256, 256); { const g = tap.g; g.fillStyle = '#5a2e1e'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#d8a26a'; g.globalAlpha = 0.7; g.lineWidth = 8; g.strokeRect(16, 16, 224, 224); g.lineWidth = 2; g.strokeRect(34, 34, 188, 188); g.globalAlpha = 1; }
    const tp = P(-0.3, 0); chao(estatico, 6, 3.6, new THREE.MeshStandardMaterial({ map: tap.t, roughness: 1 }), tp.x, tp.z, 0.007);
    const cadeiraEm = (x, z, rot) => { const c = cadeira(estatico); const q = P(x, z); c.position.copy(q); c.rotation.y = rot; c.scale.setScalar(1.15); };
    for (const tx of [-2.0, 1.2]) {
      const t = P(tx, 0); const mesaL = new THREE.Group(); mesaL.position.copy(t); estatico.add(mesaL);
      malha(mesaL, caixa(2.0, 0.06, 1.1), M(0x5b3a22, { roughness: 0.5 }), 0, 0.76, 0);
      for (const sx of [-0.9, 0.9]) for (const sz of [-0.45, 0.45]) malha(mesaL, caixa(0.07, 0.74, 0.07), M(0x3d2615), sx, 0.37, sz);
      for (const lx of [-0.5, 0.5]) { malha(mesaL, new THREE.CylinderGeometry(0.02, 0.06, 0.32, 8), M(0x2b4a3a), lx, 0.95, 0); malha(mesaL, new THREE.CylinderGeometry(0.06, 0.14, 0.14, 12), M(0x1f6b45, { emissive: 0x0f3a24, emissiveIntensity: 0.6 }), lx, 1.12, 0); }
      for (let i = 0; i < 3; i++) malha(mesaL, caixa(0.3, 0.06, 0.22), M([0x8a2b2b, 0x24497a, 0xc9a24a][i]), -0.2 + i * 0.25, 0.82, 0.25).rotation.y = i * 0.3;
      cadeiraEm(tx - 0.5, 0.9, Math.PI); cadeiraEm(tx + 0.5, 0.9, Math.PI); cadeiraEm(tx, -0.9, 0);
    }
    const po = P(-3.1, 2.8); kenney(estatico, 'loungeChairRelax', po.x, po.z, Math.PI - 0.6, 2.3, { carpet: 0x6b2b1e });
    const po2 = P(0.9, 3.1); kenney(estatico, 'loungeChairRelax', po2.x, po2.z, Math.PI + 0.3, 2.3, { carpet: 0x2b4a6b });
    const lp = P(-4.0, 3.6); kenney(estatico, 'lampRoundFloor', lp.x, lp.z, 0, 2.4);
    const gl = P(3.6, -2.4); malha(estatico, new THREE.CylinderGeometry(0.03, 0.12, 0.9, 10), M(0x3a2a1a), gl.x, 0.45, gl.z);
    const glb = malha(vivo, new THREE.SphereGeometry(0.28, 20, 14), M(0x2f6e9a, { roughness: 0.5, emissive: 0x0b2a40, emissiveIntensity: 0.4 }), gl.x, 1.1, gl.z); girar.push({ o: glb, y: 1.1, lento: true });
    vasoL(P(-4.0, -3.4)); vasoL(P(4.0, 3.6));
    const via = [P(2.6, 2.2)], viaN = [P(2.6, 2.2), P(3.2, -1.6)];
    const add = (x, z, rot, pose, o = {}) => SPOTS.push({ sala: 'bib', p: P(x, z), rot, pose, objeto: 'papel', ...o });
    add(-2.5, 0.9, Math.PI, 'ler', { sentado: true, via }); add(1.7, 0.9, Math.PI, 'ler', { sentado: true, via });
    add(0.7, 0.9, Math.PI, 'ler', { sentado: true, via }); add(-1.5, 0.9, Math.PI, 'ler', { sentado: true, via });
    add(-2.0, -0.9, 0, 'ler', { sentado: true, via: viaN }); add(1.2, -0.9, 0, 'ler', { sentado: true, via: viaN });
    add(-2.9, -2.8, Math.PI, 'ler', { via: viaN }); add(0, -2.8, Math.PI, 'ler', { via: viaN }); add(2.6, -2.8, Math.PI, 'ler', { via: viaN });
    add(-3.0, 2.7, Math.PI - 0.6, 'ler', { sentado: true, y: -0.2, via }); add(0.9, 3.0, Math.PI + 0.3, 'ler', { sentado: true, y: -0.2, via });
  }

  /* ---------- centro de pesquisa: quadro de ideias ao vivo e servidores ---------- */
  let quadroPesq = null;
  function montarPesquisa(s, P) {
    quadroPesq = textura(1024, 400);
    const p = P(-s.W / 2 + 0.08, 0); malha(estatico, caixa(0.06, 1.25, 3.1), M(0x9aa3ad), p.x, 2.05, p.z);
    plano(vivo, 3, 1.17, new THREE.MeshBasicMaterial({ map: quadroPesq.t, toneMapped: false }), p.x + 0.04, 2.05, p.z, Math.PI / 2);
    for (const z of [-3.5]) for (const x of [-7.9, -7.0, 7.4]) { // racks de servidor com luzes piscando
      const r = P(x, z); malha(estatico, caixa(0.8, 2.0, 0.7), M(0x14161c, { roughness: 0.4, metalness: 0.4 }), r.x, 1.0, r.z);
      for (let i = 0; i < 6; i++) { const l = malha(vivo, caixa(0.05, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: i % 3 ? 0x34d399 : 0xc084fc }), r.x - 0.25 + (i % 3) * 0.12, 0.5 + Math.floor(i / 3) * 0.6 + i * 0.07, r.z + 0.36); piscar.push(l); }
    }
    vasoL(P(4.0, 3.6));
  }
  function pintarQuadroPesq() {
    const t = quadroPesq, pq = api.estado()?.pesquisa; if (!t || !pq) return; const g = t.g;
    g.fillStyle = '#f7f6fb'; g.fillRect(0, 0, 1024, 400); g.fillStyle = '#6d28d9'; g.font = '800 34px Sora'; g.fillText('QUADRO DE IDEIAS', 24, 46);
    g.fillStyle = '#4b5563'; g.font = '600 22px "Inter Tight"'; g.textAlign = 'right'; g.fillText(`${pq.testes} testes · ${pq.aprovadas} aprovadas · ${pq.reprovadas} reprovadas`, 1000, 44); g.textAlign = 'left';
    pq.pessoas.forEach((x, i) => { const h = x.ativas[0], y = 88 + i * 38; g.fillStyle = x.cor; g.font = '700 21px Sora'; g.fillText(x.nome, 24, y);
      g.fillStyle = '#1f2937'; g.font = '500 20px "Inter Tight"'; g.fillText(h ? `${h.rodada}/${h.max} · ${T(h.titulo).slice(0, 52)}` : '...', 160, y);
      if (h) { g.fillStyle = h.acerto >= 0.9 ? '#059669' : h.acerto >= 0.6 ? '#2563eb' : '#b45309'; g.font = '700 20px Sora'; g.textAlign = 'right'; g.fillText(`${Math.round(h.acerto * 100)}%`, 1000, y); g.textAlign = 'left'; } });
    t.t.needsUpdate = true;
  }

  /* ---------- sala do fundador: painel de todas as salas na parede ---------- */
  function montarSalaDan(s, P) {
    const w = 1.6, h = 0.9;
    A().forEach((a, i) => {
      const col = i % 5, lin = Math.floor(i / 5), x = s.cx - 3.4 + col * 1.7, y = 2.62 - lin * 1.02, t = textura(512, 288);
      malha(vivo, caixa(w + 0.08, h + 0.08, 0.06), M(0x050507), x, y + 0.2, s.zf + 0.06);
      plano(vivo, w, h, new THREE.MeshBasicMaterial({ map: t.t, toneMapped: false }), x, y + 0.2, s.zf + 0.1); telasDan[a.n] = t;
    });
    neon(estatico, s.x0 + 0.06, s.zc, s.x0 + 0.06, s.zf, 0.02, OURO, 0.035);
    const e1 = P(4.0, 1.6); kenney(estatico, 'bookcaseClosedWide', e1.x, e1.z, -Math.PI / 2, 2.4);
    const e2 = P(4.1, -0.5); kenney(estatico, 'bookcaseOpen', e2.x, e2.z, -Math.PI / 2, 2.5);
    vasoL(P(-3.9, -3.4)); vasoL(P(3.9, 3.4));
    const lp = P(-3.9, -0.8); kenney(estatico, 'lampRoundFloor', lp.x, lp.z, 0, 2.6);
    const so = P(-3.6, 2.4); kenney(estatico, 'loungeSofa', so.x, so.z, Math.PI / 2, 2.3, { carpet: 0x5a1420 });
    const gp = P(2.9, -3.0); malha(estatico, new THREE.CylinderGeometry(0.03, 0.12, 0.9, 10), M(0x3a2a1a), gp.x, 0.45, gp.z);
    const glb = malha(vivo, new THREE.SphereGeometry(0.28, 20, 14), M(0x2f6e9a, { roughness: 0.5, emissive: 0x0b2a40, emissiveIntensity: 0.4 }), gp.x, 1.1, gp.z); girar.push({ o: glb, y: 1.1, lento: true });
    const pl = textura(512, 128); { const g = pl.g; g.fillStyle = '#0b0a07'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#d4af37'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 116); g.fillStyle = '#f5c542'; g.textAlign = 'center'; g.font = '800 54px Sora'; g.fillText('DAN · FUNDADOR', 256, 84); }
    const pp = P(0, 1.64); const placa = plano(estatico, 1.4, 0.35, new THREE.MeshBasicMaterial({ map: pl.t }), pp.x, 1.2, pp.z); placa.rotation.x = -0.3;
  }

  /* =================== mesas e pessoas =================== */
  const VAGAS = [[-2.3, -2.3], [2.3, -2.3], [-2.3, 0.95], [2.3, 0.95]];
  const VAGAS6 = [[-2.3, -2.6], [2.3, -2.6], [-2.3, -0.2], [2.3, -0.2], [-2.3, 2.2], [2.3, 2.2]]; // salas com 5 ou 6 pessoas
  const VAGAS8 = [[-6.3, -2.3], [-2.5, -2.3], [2.5, -2.3], [6.3, -2.3], [-6.3, 0.95], [-2.5, 0.95], [2.5, 0.95], [6.3, 0.95]]; // centro de pesquisa (sala dupla)
  const gente = new Map(); // id → pessoa na cena
  let detalheLigado = false; // detalhe fino das pessoas (olhos, dedos, relógio...) só com a câmera perto
  const robos = () => api.estado()?.robos || [];
  const reps = () => api.estado()?.reporteres || [];
  const pesqs = () => api.estado()?.pesquisa?.pessoas || [];
  const rb = id => robos().find(r => r.id === id) || reps().find(r => r.id === id) || pesqs().find(r => r.id === id) || (id === 'dan' ? api.estado()?.fundador : null);
  // monitor virado para a câmera com o realizado do dia, e plaquinha de madeira na frente da mesa
  function monitorFrente(dg) {
    const t = textura(384, 224), g = new THREE.Group(); g.position.set(0.5, 0.755, 0.9); g.rotation.y = -0.25; dg.add(g);
    malha(g, caixa(0.16, 0.015, 0.12), M(0x1c1d22), 0, 0, 0); malha(g, caixa(0.03, 0.2, 0.03), M(0x1c1d22), 0, 0.1, -0.02);
    malha(g, caixa(0.56, 0.34, 0.03), M(0x0b0c10, { roughness: 0.3 }), 0, 0.36, -0.02);
    const tl = plano(g, 0.52, 0.3, new THREE.MeshBasicMaterial({ map: t.t, toneMapped: false }), 0, 0.36, 0.0); tl.userData.vivo = true;
    return t;
  }
  function plaquinha(dg, r) {
    const t = textura(512, 96), g = t.g; g.fillStyle = '#7a5230'; g.fillRect(0, 0, 512, 96); g.strokeStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, 8 + i * 10); g.bezierCurveTo(170, 4 + i * 11, 340, 14 + i * 9, 512, 8 + i * 10); g.stroke(); }
    g.fillStyle = '#fff4dc'; g.textAlign = 'center'; g.font = '800 34px Sora'; g.fillText(T(r.nome).toUpperCase(), 256, 42);
    g.font = '600 21px "Inter Tight"'; g.fillStyle = '#f5deb0'; g.fillText([r.estrategia || r.genoma?.estrategia || r.cargo, NM[r.genoma?.moeda] || r.genoma?.moeda].filter(Boolean).map(T).join(' · ').slice(0, 40), 256, 76);
    malha(dg, caixa(0.86, 0.17, 0.02), M(0x4a2f1c), 0, 0.5, 1.0); plano(dg, 0.82, 0.15, new THREE.MeshBasicMaterial({ map: t.t }), 0, 0.5, 1.012);
  }

  function criarPosto(id, cor, genero, s, vaga, o = {}) {
    const esc = o.esc || 1.2, base = L(s, vaga[0], vaga[1]);
    const dg = new THREE.Group(); dg.position.copy(base); dg.scale.setScalar(esc); EST[s.andar].add(dg);
    const robo = o.tipo === 'robo' || !o.tipo; cadeira(dg); const m = mesa(dg, corNum(cor), { semLuminaria: robo });
    m.g.traverse(x => { if (x.isMesh && x.material.map) x.userData.vivo = true; });
    if (robo) { m.frente = monitorFrente(dg); const r = rb(id); if (r) plaquinha(dg, r); }
    if (o.jornal) for (let i = 0; i < 4; i++) malha(dg, caixa(0.3, 0.02, 0.22), M(0xece7da), -0.25, 0.77 + i * 0.022, 0.5).rotation.y = i * 0.2;
    const alvo = new THREE.Mesh(caixa(0.9, 1.7, 0.9), new THREE.MeshBasicMaterial({ visible: false })); alvo.position.set(base.x, s.y + 0.8, base.z + 0.5); alvo.userData.id = id; alvos.add(alvo);
    const corpo = fundirPessoa(pessoa(id, corNum(cor), { genero, fundador: o.fundador, terno: o.terno }));
    base.y = s.y; // daqui em diante, posição no mundo (com a altura do andar)
    for (const m of corpo.g.userData.detalhes || []) m.visible = detalheLigado;
    const h = new THREE.Group(); h.add(corpo.g); h.scale.setScalar(esc); h.position.copy(base); mundo.add(h); h.userData.andar = s.andar;
    corpo.g.traverse(x => { x.userData.id = id; });
    const balao = el('button', 'balao esp'); balao.style.setProperty('--c', cor); balao.onclick = () => api.selecionado() === id ? api.limpar?.() : api.escolher(id); palco.append(balao);
    const p = { descanso: Date.now() + Math.random() * 60e3, id, s, h, corpo, m, balao, assento: base.clone(), esc, estado: 'mesa', andando: false, caminho: [], i: 0, fase: Math.random() * 6, pose: 'digitar', ate: 0, olhar: 0, flash: null, chave: '', rot: 0, spot: -1, objeto: null, tipo: o.tipo || 'robo' };
    gente.set(id, p); return p;
  }
  let montado = false;
  function montarGente() {
    for (const n of [1, 2, 5, 6, 7, 3, 4]) {
      const da = robos().filter(r => r.andar === n), muitos = da.length > 4;
      da.forEach((r, i) => criarPosto(r.id, r.cor, r.genero, SALAS[n], muitos ? VAGAS6[i % 6] : VAGAS[i % 4], muitos ? { esc: 1.05 } : {}));
    }
    reps().forEach((r, i) => criarPosto(r.id, r.cor, r.genero, SALAS[8], VAGAS[i % 4], { jornal: true, tipo: 'rep' }));
    pesqs().forEach((r, i) => criarPosto(r.id, r.cor, r.genero, SALAS[9], VAGAS8[i % 8], { esc: 1.1, tipo: 'pesq' }));
    const d = api.estado()?.fundador; if (d) criarPosto('dan', d.cor || '#f5c542', 'm', SALAS.dan, [0, 0.2], { esc: 1.4, fundador: true, terno: 0x101014, tipo: 'dan' });
  }

  // Junta as malhas paradas que usam o mesmo material numa só (muito menos chamadas de desenho).
  function assar(grupo, f) {
    grupo.updateMatrixWorld(true);
    const porMat = new Map(), remover = [];
    grupo.traverse(o => {
      if (!o.isMesh || o.userData.vivo || o.userData.vidro || Array.isArray(o.material) || (o.material.transparent && !o.material.map)) return;
      const keep = o.material.map ? ['position', 'normal', 'uv'] : ['position', 'normal'];
      if (!keep.every(a => o.geometry.attributes[a])) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const a of Object.keys(g.attributes)) if (!keep.includes(a)) g.deleteAttribute(a);
      g.morphAttributes = {}; g.applyMatrix4(o.matrixWorld);
      const k = o.material.uuid + (o.castShadow ? 's' : '');
      (porMat.get(k) || porMat.set(k, { mat: o.material, sombra: o.castShadow, geos: [] }).get(k)).geos.push(g); remover.push(o);
    });
    for (const o of remover) o.parent.remove(o);
    for (const { mat, sombra, geos } of porMat.values()) {
      const g = mergeGeometries(geos, false); if (!g) continue;
      const m = new THREE.Mesh(g, mat); m.castShadow = sombra; m.receiveShadow = true; m.matrixAutoUpdate = false; (f == null ? sc : ASS[f]).add(m);
    }
  }

  /* =================== caminhos =================== */
  // De um lugar dentro da sala até o corredor: anda pelo corredor do meio, entre as mesas, e sai pela porta.
  function saida(s, P, tipo, spot) {
    const pts = [P.clone()];
    const y = s.y;
    if (tipo === 'mesa') { const ax = s.cx + (P.x < s.cx ? -0.4 : 0.4); pts.push(new THREE.Vector3(ax, y, P.z - 0.4), new THREE.Vector3(ax, y, s.porta.zIn)); }
    else if (tipo === 'spot' && s.k === 'lounge') { if (spot?.via) pts.push(...[...spot.via].reverse()); pts.push(new THREE.Vector3(s.porta.x, y, s.porta.zOut)); return pts; }
    else if (tipo === 'centro') pts.push(new THREE.Vector3(s.cx + 0.4, y, s.porta.zIn));
    else if (spot?.via) pts.push(...[...spot.via].reverse());
    pts.push(new THREE.Vector3(s.porta.x, y, s.porta.zIn), new THREE.Vector3(s.porta.x, y, s.porta.zOut));
    return pts;
  }
  // de um andar para o outro: pela varanda até o elevador (no núcleo à esquerda), sobe ou desce lá dentro e sai no outro andar
  function elevador(de, para) {
    const xa = X0 + 0.7, xn = X0 - NUC / 2, y0 = ANDAR[de].y, y1 = ANDAR[para].y;
    return [new THREE.Vector3(xa, y0, 0), new THREE.Vector3(xn, y0, 0), new THREE.Vector3(xn, y1, 0), new THREE.Vector3(xa, y1, 0)];
  }
  function rota(a, b) {
    if (a.s === b.s) return [a.P.clone(), b.P.clone()];
    const meio = a.s.andar === b.s.andar ? [] : elevador(a.s.andar, b.s.andar);
    return [...saida(a.s, a.P, a.tipo, a.spot), ...meio, ...saida(b.s, b.P, b.tipo, b.spot).reverse()];
  }
  const centroSala = s => new THREE.Vector3(s.cx + 0.4, s.y, s.cz - s.lado * 0.4);
  function ondeEsta(p) {
    if (p.estado === 'lounge' || p.estado === 'bib') return { s: SALAS[p.estado], P: SPOTS[p.spot].p, tipo: 'spot', spot: SPOTS[p.spot] };
    if (p.estado.startsWith('entrega')) { const s = SALAS[+p.estado.split(':')[1]]; return { s, P: centroSala(s), tipo: 'centro' }; }
    return { s: p.s, P: p.assento, tipo: 'mesa' };
  }
  function querEstar(p) {
    const r = rb(p.id); if (!r) return 'mesa';
    if (p.tipo === 'robo') return r.atividade === 'noticias' && !(r.qtd > 0) && SPOTS.some(x => x.sala === 'lounge') ? 'lounge' : 'mesa';
    if (p.tipo === 'rep' || p.tipo === 'pesq') { if (r.entrega && r.entrega.t !== p.entregue && SALAS[r.entrega.sala]) return 'entrega:' + r.entrega.sala;
      if (p.tipo === 'pesq' && r.atividade === 'lendo' && SPOTS.some(x => x.sala === 'bib')) return 'bib'; }
    return 'mesa';
  }
  function liberarSpot(p) { if (p.spot >= 0 && SPOTS[p.spot]?.dono === p.id) SPOTS[p.spot].dono = null; }
  function partir(p, destino) {
    const de = ondeEsta(p); let para;
    if (destino === 'lounge' || destino === 'bib') {
      const livres = SPOTS.map((x, i) => i).filter(i => SPOTS[i].sala === destino && !SPOTS[i].dono), todos = SPOTS.map((x, i) => i).filter(i => SPOTS[i].sala === destino);
      const i = livres.length ? livres[destino === 'bib' ? Math.floor(Math.random() * livres.length) : 0] : todos[Math.floor(Math.random() * todos.length)];
      SPOTS[i].dono = p.id; p.spot = i; para = { s: SALAS[destino], P: SPOTS[i].p, tipo: 'spot', spot: SPOTS[i] };
    } else if (destino.startsWith('entrega')) { const s = SALAS[+destino.split(':')[1]]; para = { s, P: centroSala(s), tipo: 'centro' }; }
    else para = { s: p.s, P: p.assento, tipo: 'mesa' };
    if (p.estado === 'lounge' || p.estado === 'bib') liberarSpot(p);
    p.caminho = rota(de, para); p.i = 1; p.andando = true; p.destino = destino;
    p.objeto = (p.tipo === 'rep' || p.tipo === 'pesq') && destino.startsWith('entrega') ? 'papel' : null;
  }
  function chegar(p) {
    p.andando = false; p.estado = p.destino;
    if (p.estado === 'lounge' || p.estado === 'bib') { const sp = SPOTS[p.spot]; p.objeto = sp.objeto || null; p.pose = sp.pose; p.ate = 0; }
    else if (p.estado.startsWith('entrega')) { p.pose = 'entregar'; p.ate = Date.now() + 4500; p.objeto = 'papel'; }
    else { p.pose = 'digitar'; p.objeto = null; p.ate = 0; }
  }

  /* =================== telas e painéis =================== */
  function linha(g, h, x0, y0, w, alt, cor, larg = 3) {
    if (!h || h.length < 2) return; const mn = Math.min(...h), mx = Math.max(...h), r = mx - mn || 1;
    const gr = g.createLinearGradient(0, y0, 0, y0 + alt); gr.addColorStop(0, cor + '55'); gr.addColorStop(1, cor + '00');
    g.beginPath(); h.forEach((p, i) => { const x = x0 + i * w / (h.length - 1), y = y0 + alt - (p - mn) / r * alt; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.lineWidth = larg; g.strokeStyle = cor; g.stroke(); g.lineTo(x0 + w, y0 + alt); g.lineTo(x0, y0 + alt); g.closePath(); g.fillStyle = gr; g.fill();
    return { mn, r };
  }
  const verde = '#34d399', verm = '#fb7185', cinza = '#9aa0b4';
  function simbolo(g, x, y, r, simb, cor) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = cor + '26'; g.fill(); g.lineWidth = r * 0.09; g.strokeStyle = cor; g.stroke(); g.fillStyle = cor; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${simb.length > 1 ? r * 0.85 : r * 1.15}px Sora, "Segoe UI Symbol", sans-serif`; g.fillText(simb, x, y + r * 0.06); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; }
  function pintarPainel(n) {
    const t = paineis[n], a = A().find(x => x.n === n); if (!t || !a) return; const S = api.estado(), g = t.g;
    g.fillStyle = '#07090e'; g.fillRect(0, 0, 768, 432); g.fillStyle = a.cor; g.fillRect(0, 0, 768, 8);
    simbolo(g, 92, 104, 62, a.simbolo, a.cor);
    g.fillStyle = '#eef0f6'; g.font = '800 40px Sora'; g.fillText(a.nome.toUpperCase().replace(' DE NOTÍCIAS', ''), 180, 90);
    if (a.pesquisa) {
      const pq = S?.pesquisa; g.fillStyle = cinza; g.font = '500 24px "Inter Tight"'; g.fillText(`${pq?.testes || 0} testes · ${pq?.aprovadas || 0} ideias aprovadas`, 180, 130);
      (pq?.ideias || []).slice(0, 5).forEach((x, i) => { const y = 200 + i * 46; g.fillStyle = x.acerto >= 0.9 ? verde : '#93c5fd'; g.font = '700 22px Sora'; g.fillText(Math.round(x.acerto * 100) + '%', 30, y); g.fillStyle = '#d6dae6'; g.font = '500 22px "Inter Tight"'; g.fillText(T(x.titulo).slice(0, 52), 110, y); });
      if (!pq?.ideias?.length) { g.fillStyle = '#d6dae6'; g.font = '500 24px "Inter Tight"'; g.fillText('Testando as primeiras ideias...', 30, 220); }
      t.t.needsUpdate = true; return;
    }
    if (a.noticias) {
      g.fillStyle = cinza; g.font = '500 24px "Inter Tight"'; g.fillText(`${reps().reduce((s, r) => s + r.enviadas, 0)} notícias levadas às salas`, 180, 130);
      (S?.noticias || []).slice(-5).reverse().forEach((x, i) => { const y = 200 + i * 46, v = +x.nota || 0; g.fillStyle = v > 0.1 ? verde : v < -0.1 ? verm : cinza; g.font = '700 22px Sora'; g.fillText((v > 0 ? '+' : '') + v.toFixed(1), 30, y); g.fillStyle = '#d6dae6'; g.font = '500 22px "Inter Tight"'; g.fillText(T(x.resumo || x.titulo).slice(0, 54), 100, y); });
      t.t.needsUpdate = true; return;
    }
    const v = a.hoje + a.aberto;
    g.fillStyle = cinza; g.font = '500 22px "Inter Tight"'; g.fillText('lucro / prejuízo do dia (fechado + aberto)', 180, 128);
    g.fillStyle = v >= 0 ? verde : verm; g.font = '800 92px Sora'; g.fillText(sgn(v), 30, 262);
    g.fillStyle = cinza; g.font = '600 22px "Inter Tight"'; g.fillText(`fechado ${sgn(a.hoje)} · aberto ${sgn(a.aberto)} · ${a.operando} operando`, 30, 304);
    const h = a.moeda ? (S?.velas?.[a.moeda] || []).slice(-180) : [];
    if (h.length > 1) { linha(g, h, 30, 330, 708, 78, h.at(-1) >= h[0] ? verde : verm, 3); g.fillStyle = '#d6dae6'; g.font = '600 20px "Inter Tight"'; g.textAlign = 'right'; g.fillText(`${NM[a.moeda] || a.moeda} ${precoFmt(a.moeda, h.at(-1))}`, 738, 324); g.textAlign = 'left'; }
    t.t.needsUpdate = true;
  }
  let tvIdx = 0, tvT = 0;
  function pintarTV() {
    const t = tvLounge; if (!t) return; const S = api.estado(), g = t.g, W = t.c.width, H = t.c.height, ns = (S?.noticias || []).slice(-8).reverse();
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0b1d3a'); gr.addColorStop(1, '#050a14'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d62828'; g.fillRect(0, 0, W * 0.4, H * 0.12); g.fillStyle = '#fff'; g.font = `800 ${H * 0.07}px Sora`; g.fillText('JORNAL DA SALA', W * 0.02, H * 0.085);
    g.fillStyle = '#f5c542'; g.font = `700 ${H * 0.05}px Sora`; g.textAlign = 'right'; g.fillText('● AO VIVO', W * 0.98, H * 0.085); g.textAlign = 'left';
    const pz = S?.pausaNoticia;
    if (pz?.ativa && !pz.liberada) { g.fillStyle = '#f59e0b'; g.fillRect(W * 0.42, 0, W * 0.58, H * 0.12); g.fillStyle = '#16120a'; g.font = `800 ${H * 0.045}px Sora`; g.textAlign = 'right'; g.fillText(`PAUSA POR NOTÍCIA ATÉ ${pz.ateHora}`, W * 0.98, H * 0.08); g.textAlign = 'left'; }
    const n = ns[tvIdx % Math.max(1, ns.length)];
    if (n) { const v = +n.nota || 0; g.fillStyle = v > 0.1 ? verde : v < -0.1 ? verm : '#cbd5e1'; g.font = `800 ${H * 0.06}px Sora`; g.fillText(v > 0.1 ? '▲ NOTÍCIA POSITIVA' : v < -0.1 ? '▼ NOTÍCIA NEGATIVA' : '● NOTÍCIA NEUTRA', W * 0.03, H * 0.26);
      g.fillStyle = '#fff'; g.font = `700 ${H * 0.075}px "Inter Tight"`; const pal = T(n.resumo || n.titulo).split(' '); let ln = '', y = H * 0.4;
      for (const w of pal) { if (g.measureText(ln + w).width > W * 0.94) { g.fillText(ln, W * 0.03, y); ln = ''; y += H * 0.095; if (y > H * 0.7) break; } ln += w + ' '; } if (y <= H * 0.7) g.fillText(ln, W * 0.03, y);
      g.fillStyle = '#93c5fd'; g.font = `500 ${H * 0.045}px "Inter Tight"`; g.fillText(`${T(n.fonte)} · ${(n.temas || []).map(x => NM[x] || 'economia').join(', ')}`, W * 0.03, H * 0.8); }
    else { g.fillStyle = '#cbd5e1'; g.font = `600 ${H * 0.07}px "Inter Tight"`; g.fillText('Aguardando as primeiras notícias...', W * 0.03, H * 0.45); }
    g.fillStyle = '#0a0a0a'; g.fillRect(0, H * 0.86, W, H * 0.14); const ms = [...(S?.moedas || ['BTC', 'ETH', 'XAU']), 'MACRO'];
    ms.forEach((m, i) => { const v = +(S?.humor?.[m]) || 0, x = W * 0.02 + i * W * 0.14; g.fillStyle = '#e5e7eb'; g.font = `700 ${H * 0.045}px Sora`; g.fillText(m === 'MACRO' ? 'ECON' : (NM[m] || m).toUpperCase(), x, H * 0.945); g.fillStyle = v > 0.05 ? verde : v < -0.05 ? verm : cinza; g.fillText((v > 0 ? '+' : '') + v.toFixed(2), x + W * 0.065, H * 0.945); });
    t.t.needsUpdate = true;
  }
  function pintarDan() {
    const S = api.estado(); if (!S) return;
    for (const a of A()) {
      const t = telasDan[a.n]; if (!t) continue; const g = t.g;
      g.fillStyle = '#06080d'; g.fillRect(0, 0, 512, 288); g.fillStyle = a.cor; g.fillRect(0, 0, 512, 6);
      simbolo(g, 56, 62, 38, a.simbolo, a.cor);
      g.fillStyle = '#eef0f6'; g.font = '700 30px Sora'; g.fillText(a.nome.replace('Sala ', '').replace(' de Notícias', '').toUpperCase(), 108, 72);
      if (a.pesquisa) { const pq = S.pesquisa; g.fillStyle = cinza; g.font = '600 24px "Inter Tight"'; g.fillText(`${pq?.testes || 0} testes`, 24, 160); g.fillText(`${pq?.aprovadas || 0} ideias aprovadas`, 24, 200); t.t.needsUpdate = true; continue; }
      if (a.noticias) { g.fillStyle = cinza; g.font = '600 24px "Inter Tight"'; g.fillText(`${reps().reduce((s, r) => s + r.enviadas, 0)} notícias entregues`, 24, 160); g.fillText(`${reps().length} repórteres`, 24, 200); t.t.needsUpdate = true; continue; }
      const v = a.hoje + a.aberto; g.fillStyle = v >= 0 ? verde : verm; g.font = '800 64px Sora'; g.fillText(sgn(v), 24, 170);
      g.fillStyle = cinza; g.font = '600 20px "Inter Tight"'; g.fillText(`hoje · ${a.operando} operando · ${a.robos} pessoas`, 24, 204);
      const h = a.moeda ? (S.velas?.[a.moeda] || []).slice(-120) : []; if (h.length > 1) linha(g, h, 24, 220, 464, 56, h.at(-1) >= h[0] ? verde : verm, 2.5);
      t.t.needsUpdate = true;
    }
  }
  function pintarMesa(p) {
    const r = rb(p.id), S = api.estado(); if (!r || !p.m) return;
    const g = p.m.tela.g; g.fillStyle = '#070a10'; g.fillRect(0, 0, 512, 320); g.fillStyle = r.cor || '#f5c542'; g.fillRect(0, 0, 512, 6);
    if (p.tipo === 'rep') { // repórter: manchetes dos mercados que cobre
      g.fillStyle = '#eef0f6'; g.font = '700 28px Sora'; g.fillText('NOTÍCIAS · ' + r.temas.map(x => NM[x] || 'ECON').join(' '), 16, 46);
      (S?.noticias || []).filter(n => (n.temas || []).some(x => r.temas.includes(x))).slice(-5).reverse().forEach((n, i) => { const v = +n.nota || 0; g.fillStyle = v > 0.1 ? verde : v < -0.1 ? verm : cinza; g.fillRect(16, 74 + i * 48, 8, 34); g.fillStyle = '#d6dae6'; g.font = '500 21px "Inter Tight"'; g.fillText(T(n.titulo).slice(0, 40), 34, 98 + i * 48); });
    } else if (p.tipo === 'pesq') { // pesquisador: as ideias que está testando agora
      g.fillStyle = '#eef0f6'; g.font = '700 26px Sora'; g.fillText(`TESTES · ${r.testes}   ✔ ${r.aprovadas}   ✖ ${r.reprovadas}`, 16, 44);
      (r.ativas || []).forEach((h, i) => { const y = 92 + i * 108; g.fillStyle = '#d6dae6'; g.font = '600 21px "Inter Tight"'; g.fillText(T(h.titulo).slice(0, 40), 16, y);
        g.fillStyle = '#1c2130'; g.fillRect(16, y + 14, 480, 16); g.fillStyle = r.cor; g.fillRect(16, y + 14, 480 * h.rodada / h.max, 16);
        g.fillStyle = cinza; g.font = '500 19px "Inter Tight"'; g.fillText(`acerto ${Math.round(h.inicio * 100)}% → ${Math.round(h.acerto * 100)}% · nota ${(h.nota * 100).toFixed(2)}%`, 16, y + 56); });
    } else if (p.tipo === 'dan') {
      const v = (r.hoje || 0) + (r.aberto || 0); g.fillStyle = '#f5c542'; g.font = '700 28px Sora'; g.fillText('EMPRESA · HOJE', 16, 48);
      g.fillStyle = v >= 0 ? verde : verm; g.font = '800 64px Sora'; g.fillText(sgn(v), 16, 140); g.fillStyle = cinza; g.font = '600 22px "Inter Tight"'; g.fillText(`patrimônio ${usd(r.patrimonio || 0, 0)} · ${r.equipe || 0} pessoas`, 16, 184);
      A().filter(a => !a.noticias && !a.pesquisa).forEach((a, i) => { const vv = a.hoje + a.aberto; g.fillStyle = a.cor; g.font = '700 20px Sora'; g.fillText(a.simbolo, 16 + (i % 4) * 124, 232 + Math.floor(i / 4) * 40); g.fillStyle = vv >= 0 ? verde : verm; g.font = '600 18px "Inter Tight"'; g.fillText(sgn(vv).replace('US$ ', ''), 46 + (i % 4) * 124, 232 + Math.floor(i / 4) * 40); });
    } else {
      const mo = r.moedaPos || r.genoma?.moeda || 'BTC', h = (S?.velas?.[mo] || []).slice(-120);
      g.fillStyle = '#eef0f6'; g.font = '700 30px Sora'; g.fillText(`${NM[mo] || mo}`, 20, 48);
      g.fillStyle = cinza; g.font = '500 22px "Inter Tight"'; g.fillText(precoFmt(mo, h.at(-1) || 0), 130, 46);
      if (r.qtd > 0) { g.fillStyle = r.aberto >= 0 ? verde : verm; g.font = '800 30px Sora'; g.textAlign = 'right'; g.fillText(sgn(r.aberto), 494, 48); g.textAlign = 'left'; }
      const Lh = linha(g, h, 16, 80, 480, 220, h.at(-1) >= h[0] ? verde : verm, 3);
      if (Lh && r.qtd > 0 && r.custo) { const y = 80 + 220 - (r.custo - Lh.mn) / Lh.r * 220; g.strokeStyle = '#f5c542'; g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.moveTo(16, y); g.lineTo(496, y); g.stroke(); g.setLineDash([]); }
    }
    p.m.tela.t.needsUpdate = true;
    if (p.m.frente) { const f = p.m.frente.g, dia = r.resultados?.dia ?? r.plHoje ?? r.hoje ?? 0;
      f.fillStyle = '#070a10'; f.fillRect(0, 0, 384, 224); f.fillStyle = r.cor || '#f5c542'; f.fillRect(0, 0, 384, 6);
      f.fillStyle = cinza; f.font = '600 22px "Inter Tight"'; f.fillText('Realizado do dia', 16, 40);
      f.fillStyle = dia >= 0 ? verde : verm; f.font = '800 54px Sora'; f.fillText(sgn(dia), 16, 108);
      f.fillStyle = r.qtd > 0 ? (r.aberto >= 0 ? verde : verm) : cinza; f.font = '600 22px "Inter Tight"'; f.fillText(r.qtd > 0 ? `em aberto ${sgn(r.aberto)}` : 'sem posição aberta', 16, 150);
      f.fillStyle = '#d6dae6'; f.font = '600 20px "Inter Tight"'; f.fillText(T(r.status || r.situacao || '').slice(0, 30), 16, 196);
      p.m.frente.t.needsUpdate = true; }
    const nb = p.m.telaNb.g; nb.fillStyle = '#0a0d14'; nb.fillRect(0, 0, 256, 160); nb.fillStyle = r.cor || '#f5c542'; nb.font = '700 20px Sora'; nb.fillText(r.nome, 12, 28); nb.fillStyle = cinza; nb.font = '14px "Inter Tight"'; T(r.atividadeDet || r.status || r.cargo).match(/.{1,26}/g)?.slice(0, 3).forEach((l, i) => nb.fillText(l, 12, 56 + i * 20)); p.m.telaNb.t.needsUpdate = true;
  }

  /* =================== balões =================== */
  const ABREV = { Diretor: 'DIR', Diretora: 'DIR', Gerente: 'GER', 'Analista Sênior': 'SR', Analista: 'AN', 'Estagiário': 'EST', 'Estagiária': 'EST', 'Repórter': 'REP', 'Editor-chefe': 'ED', 'Editora-chefe': 'ED', Pesquisador: 'PESQ', Pesquisadora: 'PESQ', 'Pesquisador-chefe': 'CHEFE', 'Pesquisadora-chefe': 'CHEFE', Fundador: 'FUNDADOR' };
  function pintarBalao(p) {
    const r = rb(p.id); if (!r) return;
    const b = p.balao, agora = Date.now(), sel = p.id === api.selecionado();
    let estado, valor, sub;
    if (p.flash && agora < p.flash.ate) { estado = p.flash.tipo; valor = p.flash.valor; sub = p.flash.sub; }
    else if (p.tipo === 'dan') { const v = (r.hoje || 0) + (r.aberto || 0); estado = v >= 0 ? 'up' : 'dn'; valor = sgn(v); sub = `empresa hoje · ${r.equipe} pessoas`; }
    else if (p.tipo === 'pesq') { const h = r.ativas?.[0]; estado = r.atividade === 'entregando' ? 'ent' : r.atividade === 'lendo' ? 'tv' : 'pq';
      valor = r.atividade === 'entregando' ? 'ideia aprovada!' : r.atividade === 'lendo' ? 'lendo estudos' : h ? `teste ${h.rodada}/${h.max} · ${Math.round(h.acerto * 100)}%` : 'testando'; sub = r.atividadeDet || ''; }
    else if (p.tipo === 'rep') { estado = r.atividade === 'entregando' ? 'ent' : 'tv'; valor = r.atividade === 'entregando' ? 'levando notícia' : 'lendo notícias'; sub = r.atividadeDet || ''; }
    else if (r.qtd > 0) { estado = r.aberto >= 0 ? 'up' : 'dn'; valor = sgn(r.aberto); sub = `${pct(r.abertoPct)} · ${NM[r.moedaPos] || ''} em aberto`; }
    else if (r.situacao === 'sem sinal') { estado = 'esp'; valor = 'sem sinal'; sub = 'aguardando preço'; }
    else if (r.atividade === 'analisando') { estado = 'ana'; valor = 'analisando'; sub = r.atividadeDet || ''; }
    else if (r.atividade === 'noticias') { const pz = String(r.atividadeDet || '').startsWith('pausado pela notícia'); estado = 'tv'; valor = pz ? 'pausado pela notícia' : 'vendo notícias'; sub = pz ? String(r.atividadeDet).replace(/^pausado pela notícia: /, '') : r.atividadeDet || ''; }
    else { estado = 'esp'; valor = 'aguardando'; sub = r.atividadeDet || ''; }
    const esc = p.tipo === 'robo' ? ({ titular: 'tit', provisorio: 'prov', reserva: 'res', laboratorio: 'lab' }[r.etapa] || (r.etapa ? 'fora' : r.titular != null ? (r.titular ? 'tit' : 'res') : '')) : '';
    const chave = [estado, valor, sub, sel, r.cargo, esc].join('|'); if (chave === p.chave) return; p.chave = chave;
    b.className = 'balao ' + estado + (sel ? ' sel' : '') + (p.tipo === 'dan' ? ' dan' : '');
    b.textContent = '';
    const n = el('span', 'bn'); n.append(el('i'), r.nome); if (r.cargo) n.append(el('em', '', ABREV[r.cargo] || r.cargo)); if (esc) { const e = el('em', 'esc ' + esc, { tit: '★', prov: '☆ provisório', res: 'reserva', lab: 'lab', fora: 'fora' }[esc]); e.title = { tit: 'Titular: opera com o dinheiro simulado da conta', prov: 'Provisório: ninguém passou no rigor; está entre os melhores do treino e opera com o dinheiro simulado da conta', res: 'Reserva: backtest aprovado, treina sem dinheiro até provar ao vivo', lab: 'Laboratório: regra ainda sem backtest aprovado no rigor', fora: 'Fora da escalação: observação, pausado ou desativado' }[esc]; n.append(e); }
    const bv = el('span', 'bv' + (estado === 'up' || estado === 'dn' || estado === 'flash' ? ' num' : ''), valor); if (estado === 'ana' || estado === 'tv' || estado === 'ent' || estado === 'pq') bv.append(el('b', 'pts'));
    b.append(n, bv, el('span', 'bp', T(sub).slice(0, 60)));
    b.title = `${r.nome}${r.cargo ? ' · ' + r.cargo : ''}: ${valor}${sub ? ' · ' + sub : ''}`;
    b.setAttribute('aria-label', b.title);
  }
  function atualizarBaloes() { gente.forEach(pintarBalao); }
  function acao(d) {
    const p = gente.get(d.robo); if (!p) return;
    const agora = Date.now();
    if (d.tipo === 'venda') {
      const ganho = d.res >= 0; if (!p.andando && p.estado === 'mesa') { p.pose = ganho ? 'comemorar' : 'lamentar'; p.ate = agora + 2800; }
      p.flash = { tipo: ganho ? 'up' : 'dn', valor: sgn(d.res), sub: `fechou ${NM[d.moeda] || d.moeda} · ${pct(d.pct)}`, ate: agora + 9000 };
      voar(p, (ganho ? '+' : '−') + usd(Math.abs(d.res)), ganho ? 'var(--up)' : 'var(--dn)');
    } else {
      if (!p.andando && p.estado === 'mesa') { p.pose = 'pensar'; p.ate = agora + 1600; }
      p.flash = { tipo: 'flash', valor: `Comprou ${NM[d.moeda] || d.moeda}`, sub: `${usd(d.valor || 0)}${d.chance != null ? ` · chance ${Math.round(d.chance * 100)}%` : ''}`, ate: agora + 6000 };
      voar(p, 'Comprou ' + (NM[d.moeda] || d.moeda), 'var(--ouro)');
    }
    p.chave = ''; pintarBalao(p); p.balao.classList.remove('pop'); void p.balao.offsetWidth; p.balao.classList.add('pop');
  }
  function voar(p, texto, cor) { const f = el('div', 'voa', texto); f.style.color = cor; palco.append(f); p.voa = f; setTimeout(() => { f.remove(); if (p.voa === f) p.voa = null; }, 3300); }

  /* =================== câmera e interação =================== */
  let az = 0.45, alvoAz = az, elv = 0.22, alvoElv = elv, zoom = 1, alvoZoom = 1, escala = 14, alvoEscala = 14, focoAtual = 0, corte = NF, andarFoco = null; // corte: andares a partir deste ficam escondidos
  const alvo = new THREE.Vector3(0, 0, 0.5), alvoT = alvo.clone(), v3 = new THREE.Vector3();
  // metade da altura da câmera para caber uma caixa (o prédio todo ou uma sala)
  function ajuste(x0, x1, z0, z1, a = alvoAz, e = alvoElv, y0 = 0, y1 = 2.6) {
    const asp = cam.userData.asp || 1.6, c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), o = new THREE.Object3D();
    o.position.set(c.x + Math.cos(e) * Math.sin(a) * 60, c.y + Math.sin(e) * 60, c.z + Math.cos(e) * Math.cos(a) * 60); o.lookAt(c); o.updateMatrixWorld();
    const inv = o.matrixWorld.clone().invert(); let hx = 0, hy = 0;
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [y0, y1]) { v3.set(x, y, z).applyMatrix4(inv); hx = Math.max(hx, Math.abs(v3.x)); hy = Math.max(hy, Math.abs(v3.y)); }
    return { c, s: Math.max(hy, hx / asp) * 1.03 };
  }
  const GRUPOS = { a0: [0, 1, 2], a1: [3, 4, 5, 6] }; // atalhos: andares de baixo (pesquisa e notícias) e de cima (operadores)
  function enquadrar(foco, ja) {
    focoAtual = foco; const s = foco ? SALAS[foco] : null, gr = GRUPOS[foco]; andarFoco = s ? s.andar : null;
    let f;
    if (s) { alvoElv = 0.5; f = ajuste(s.x0, s.x1, s.zf, ZMAX, alvoAz, alvoElv, s.y, s.y + 2.8); corte = s.andar + 1; alvoT.copy(f.c); alvoT.y = s.y + 1.0; }
    else if (gr) { alvoElv = 0.36; const a = gr[0], b = gr.at(-1); f = ajuste(X0 - NUC, XA, ZMIN, ZMAX, alvoAz, alvoElv, ANDAR[a].y - 0.4, ANDAR[b].y + UP); corte = b + 1; alvoT.copy(f.c); }
    else { alvoElv = 0.22; f = ajuste(X0 - NUC, XA, ZMIN, ZMAX + 6, alvoAz, alvoElv, -0.5, TOPO + 4.5); corte = NF; alvoT.copy(f.c);
      const asp = cam.userData.asp || 1.6; f.s *= asp > 1 ? 1.12 : 1.02; alvoT.x += asp > 1 ? f.s * asp * 0.12 * Math.cos(alvoAz) : 0; alvoT.z -= asp > 1 ? f.s * asp * 0.12 * Math.sin(alvoAz) : 0; }
    alvoEscala = f.s; alvoZoom = 1; mostrarAndares();
    if (ja) { alvo.copy(alvoT); escala = alvoEscala; zoom = 1; elv = alvoElv; }
  }
  function mostrarAndares() {
    for (let f = 0; f < NF; f++) { const v = f < corte; EST[f].visible = VIV[f].visible = ASS[f].visible = v; }
    legendaEl?.classList.toggle('fora', !!focoAtual && !GRUPOS[focoAtual]);
  }
  let girouMao = false;
  function tamanho() { const w = palco.clientWidth, h = palco.clientHeight; R.setSize(w, h, false); cam.userData.asp = w / h;
    if (!girouMao) { alvoAz = az = 0.45; }
    enquadrar(focoAtual, true); }
  function aplicarCam() {
    const asp = cam.userData.asp || 1.6, s = escala / zoom;
    const d = s / TANF; cam.aspect = asp; cam.near = Math.max(0.5, d * 0.05); cam.far = d + 900; cam.updateProjectionMatrix();
    sc.fog.near = d + 60; sc.fog.far = d + 420; cam.position.set(alvo.x + Math.cos(elv) * Math.sin(az) * d, alvo.y + Math.sin(elv) * d, alvo.z + Math.cos(elv) * Math.cos(az) * d); cam.lookAt(alvo);
    const pxu = palco.clientHeight / (2 * s); // pixels por metro na tela
    palco.style.setProperty('--zb', Math.max(0.72, Math.min(1.05, pxu / 45)).toFixed(3));
    palco.classList.toggle('longe', pxu < 40); palco.classList.toggle('muitolonge', pxu < 20);
    const perto = pxu > 70;
    if (perto !== detalheLigado) { detalheLigado = perto; gente.forEach(p => { for (const m of p.corpo.g.userData.detalhes || []) m.visible = perto; }); }
    palco.classList.toggle('perto', perto);
  }
  new ResizeObserver(tamanho).observe(palco);
  // arrastar = mover a vista; Shift (ou botão direito) + arrastar = girar; roda ou pinça = zoom
  const toques = new Map(); let arraste = null, pinca = 0;
  palco.addEventListener('contextmenu', e => e.preventDefault());
  palco.addEventListener('pointerdown', e => {
    if (e.target.closest('button,.hud,.balao,.andarTag,.dias,.zoom,.lado')) return;
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.size === 2) { const [a, b] = [...toques.values()]; pinca = Math.hypot(a.x - b.x, a.y - b.y); arraste = null; return; }
    arraste = { x: e.clientX, y: e.clientY, m: 0, girar: e.shiftKey || e.button === 2, a: alvoAz, t: alvoT.clone() };
  });
  addEventListener('pointermove', e => {
    if (!toques.has(e.pointerId)) return; toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.size === 2 && pinca) { const [a, b] = [...toques.values()], d = Math.hypot(a.x - b.x, a.y - b.y); alvoZoom = Math.max(0.7, Math.min(9, alvoZoom * d / pinca)); pinca = d; return; }
    if (!arraste) return;
    const dx = e.clientX - arraste.x, dy = e.clientY - arraste.y; arraste.m = Math.max(arraste.m, Math.abs(dx) + Math.abs(dy));
    if (arraste.girar) { girouMao = true; alvoAz = Math.max(-0.6, Math.min(1.3, arraste.a - dx * 0.006)); return; }
    const k = 2 * (escala / zoom) / palco.clientHeight, fr = new THREE.Vector3(Math.sin(az), 0, Math.cos(az)), dir = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    alvoT.copy(arraste.t).addScaledVector(dir, -dx * k).addScaledVector(fr, -dy * k / Math.sin(elv));
    alvoT.x = Math.max(X0 - 6, Math.min(XA + 6, alvoT.x)); alvoT.z = Math.max(ZMIN - 4, Math.min(ZMAX + 8, alvoT.z));
    alvoT.y = Math.max(-1, Math.min(TOPO + 4, arraste.t.y + dy * k * Math.cos(elv) * 0.9));
  });
  const soltar = e => { if (arraste && arraste.m < 6 && toques.size === 1) clique(e); toques.delete(e.pointerId); if (toques.size < 2) pinca = 0; if (!toques.size) arraste = null; };
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  palco.addEventListener('wheel', e => { e.preventDefault(); alvoZoom = Math.max(0.7, Math.min(9, alvoZoom * (e.deltaY > 0 ? 0.88 : 1.13))); }, { passive: false });
  document.getElementById('zMais').onclick = () => alvoZoom = Math.min(9, alvoZoom * 1.25);
  document.getElementById('zMenos').onclick = () => alvoZoom = Math.max(0.7, alvoZoom / 1.25);
  const zg = document.getElementById('zGirar'); if (zg) zg.onclick = () => { girouMao = true; alvoAz = alvoAz > 1.0 ? -0.3 : alvoAz + 0.35; };
  const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
  function clique(e) {
    const r = palco.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(pt, cam);
    const h = ray.intersectObjects([...mundo.children.filter(o => o.visible), ...alvos.children.filter(a => a.position.y < corte * UP)], true)[0];
    if (h?.object.userData.id) { const id = h.object.userData.id; return api.selecionado() === id ? api.limpar?.() : api.escolher(id); }
    if (api.selecionado()) { api.limpar?.(); return; } // tocou fora de uma pessoa: tira a seleção
    const s = salaSob(); if (s && focoAtual !== s.k) api.focar(s.k);
  }
  // caixas invisíveis das salas para tocar e passar o mouse; contorno ciano e etiqueta na sala sob o mouse
  const CAIXAS = new THREE.Group(); sc.add(CAIXAS); let caixasProntas = false;
  function salaSob() {
    if (!caixasProntas) { for (const s of Object.values(SALAS)) { const b = new THREE.Mesh(caixa(s.W, UP - 0.4, ZMAX - s.zf), new THREE.MeshBasicMaterial({ visible: false })); b.position.set(s.cx, s.y + (UP - 0.4) / 2, (s.zf + ZMAX) / 2); b.userData.sala = s.k; CAIXAS.add(b); } caixasProntas = true; }
    const hs = ray.intersectObjects(CAIXAS.children.filter(b => SALAS[b.userData.sala].andar < corte), false);
    return hs.length ? SALAS[hs[0].object.userData.sala] : null;
  }
  const contorno = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x22e3ff, transparent: true, opacity: 0.95, depthTest: false }));
  contorno.visible = false; contorno.renderOrder = 10; sc.add(contorno);
  const dica = el('div', 'dicaSala'); palco.append(dica); let salaHover = null;
  palco.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || arraste?.m > 6) return; if (e.target.closest('button,.hud,.balao,.legendaTorre')) { contorno.visible = false; dica.classList.remove('on'); return; }
    const r = palco.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(pt, cam);
    const s = salaSob(); salaHover = s;
    if (!s) { contorno.visible = false; dica.classList.remove('on'); palco.style.cursor = ''; return; }
    contorno.visible = true; contorno.scale.set(s.W, UP - 0.4, ZMAX - s.zf); contorno.position.set(s.cx, s.y + (UP - 0.4) / 2, (s.zf + ZMAX) / 2); palco.style.cursor = 'pointer';
    const nome = nomeSala(s.k), a = A().find(x => String(x.n) === String(s.k)), v = a && !a.noticias && !a.pesquisa ? a.hoje + a.aberto : null;
    const q = gente.size ? [...gente.values()].filter(p => p.s === s).length : 0;
    dica.innerHTML = ''; dica.append(el('b', '', `${String(s.andar + 1).padStart(2, '0')} · ${nome}`), el('span', '', `${q ? q + (q > 1 ? ' na sala' : ' na sala') : s.k === 'lounge' ? 'descanso e notícias' : ''}${v != null ? ' · hoje ' + sgn(v) : ''}`));
    dica.style.transform = `translate(${e.clientX - r.left + 14}px,${e.clientY - r.top + 14}px)`; dica.classList.add('on');
  });
  palco.addEventListener('pointerleave', () => { contorno.visible = false; dica.classList.remove('on'); });
  const nomeSala = k => (A().find(a => String(a.n) === String(k)) || INFO[k])?.nome || '';
  // legenda dos andares à direita, com linhas até cada andar (só na visão geral)
  let legendaEl = null; const LEG = [];
  function legenda() {
    legendaEl = el('div', 'legendaTorre'); const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.classList.add('legLinhas'); palco.append(svg, legendaEl); legendaEl.svg = svg;
    for (let f = NF - 1; f >= 0; f--) {
      const b = el('button', 'legAndar'); const ks = ANDARES3D[f].map(([k]) => String(k));
      b.append(el('b', '', String(f + 1).padStart(2, '0')), el('span', '', ks.map(nomeSala).join(' · ')));
      b.onclick = () => api.focar(ANDARES3D[f].length === 1 || f === NF - 1 ? ks[0] : ks.find(k => SALAS[k] && A().some(a => String(a.n) === k)) || ks[0]);
      const ln = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); svg.append(ln); LEG.push({ f, b, ln, ks }); legendaEl.append(b);
    }
    mostrarAndares();
  }
  function pintarLegenda() { for (const L2 of LEG) L2.b.querySelector('span').textContent = L2.ks.map(nomeSala).join(' · '); }
  function linhasLegenda() {
    if (!legendaEl || legendaEl.classList.contains('fora') || palco.clientWidth < 760) { if (legendaEl?.svg) legendaEl.svg.style.display = 'none'; return; }
    const pr = palco.getBoundingClientRect(); legendaEl.svg.style.display = ''; legendaEl.svg.setAttribute('viewBox', `0 0 ${pr.width} ${pr.height}`);
    for (const { f, b, ln } of LEG) { v3.set(XA + 0.3, ANDAR[f].y + 1.6, ZMAX); v3.project(cam); const x = (v3.x * 0.5 + 0.5) * pr.width, y = (-v3.y * 0.5 + 0.5) * pr.height, br = b.getBoundingClientRect(), bx = br.left - pr.left, by = br.top - pr.top + br.height / 2;
      ln.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${(bx - 18).toFixed(1)},${by.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`); }
  }

  /* =================== animação =================== */
  const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const lerp = (a, b, k) => a + (b - a) * k;
  const lerpAng = (a, b, k) => { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; };
  const VEL = 1.7;
  // Ninguém sai em bando: no máximo 3 andando no prédio, uma saída a cada ~4 s, e cada sala mantém a maior parte
  // da equipe na mesa (sai no máximo 1 a cada 3; sala de 1 ou 2 pessoas nunca fica vazia).
  let ultimaSaida = 0, andandoN = 0;
  function podeSair(p, agora) {
    if (agora < (p.descanso || 0) || agora - ultimaSaida < 4000 || andandoN >= 3) return false;
    const eq = [...gente.values()].filter(x => x.s === p.s && x.tipo === p.tipo), fora = eq.filter(x => x.estado !== 'mesa' || x.andando).length;
    return fora < Math.max(1, Math.floor(eq.length / 3)) && eq.length - fora > 1;
  }
  function animarPessoa(p, t, dt, agora) {
    const r = rb(p.id), c = p.corpo, k = 0.14;
    const noElev = p.h.position.x < X0 - 0.2; p.h.visible = !noElev && Math.round(p.h.position.y / UP) < corte;
    if (!p.andando && montado) { // decide para onde ir
      let quer = querEstar(p);
      if (p.estado.startsWith('entrega')) { if (agora < p.ate) quer = p.estado; else { p.entregue = r?.entrega?.t; quer = 'mesa'; } }
      // rodízio: quem foi ao terraço/biblioteca volta depois de um tempo, para outro colega poder ir
      if ((p.estado === 'lounge' || p.estado === 'bib') && agora > (p.volta || 0)) quer = 'mesa';
      if (quer !== p.estado) {
        const daMesa = p.estado === 'mesa';
        if (!daMesa) { partir(p, quer); p.descanso = agora + 90e3 + Math.random() * 120e3; }
        else if (podeSair(p, agora)) { partir(p, quer); ultimaSaida = agora; p.volta = agora + 40e3 + Math.random() * 50e3; }
      }
    }
    let andando = false;
    if (p.andando) {
      const alvoP = p.caminho[p.i];
      if (!alvoP) chegar(p);
      else {
        const dx = alvoP.x - p.h.position.x, dy = alvoP.y - p.h.position.y, dz = alvoP.z - p.h.position.z, dist = Math.hypot(dx, dy, dz), passo = VEL * (Math.abs(dy) > 0.5 ? 4 : 1) * dt;
        if (dist <= passo) { p.h.position.copy(alvoP); p.i++; if (p.i >= p.caminho.length) chegar(p); }
        else { p.h.position.x += dx / dist * passo; p.h.position.y += dy / dist * passo; p.h.position.z += dz / dist * passo; if (Math.hypot(dx, dz) > 0.05) p.rot = Math.atan2(dx, dz); }
        andando = p.andando;
      }
    }
    let sentado = true, alturaY = 0, pose = p.pose;
    if (andando) { sentado = false; pose = p.objeto === 'papel' ? 'carregar' : 'andar'; }
    else if (p.estado === 'lounge' || p.estado === 'bib') { const sp = SPOTS[p.spot]; sentado = !!sp.sentado; alturaY = sp.y || 0; p.rot = sp.rot;
      if (sp.alterna && agora > p.ate) { p.pose = p.pose === sp.pose ? sp.alterna : sp.pose; p.ate = agora + 2500 + Math.random() * 3500; }
      pose = sp.alterna ? p.pose : sp.pose; }
    else if (p.estado.startsWith('entrega')) { sentado = false; pose = 'entregar'; p.rot = 0; }
    else { p.rot = 0; if (agora > p.ate) p.pose = r?.situacao === 'operando' || Math.sin(t * 0.13 + p.fase) > -0.6 ? 'digitar' : 'pensar';
      if (r?.atividade === 'analisando' && p.pose === 'digitar' && agora > p.ate && Math.random() < 0.0015) { p.pose = 'pensar'; p.ate = agora + 2500; }
      pose = p.pose; }
    p.h.rotation.y = lerpAng(p.h.rotation.y, p.rot, andando ? 0.25 : 0.12);
    const fase = t * 7.5 + p.fase;
    c.pernas.forEach((pe, i) => {
      let q = -Math.PI / 2, j = Math.PI / 2;
      if (!sentado) { q = 0; j = 0; if (andando && !quieto) { q = Math.sin(fase + i * Math.PI) * 0.5; j = Math.max(0, -Math.sin(fase + i * Math.PI + 0.6)) * 0.8; } }
      pe.quadril.rotation.x = lerp(pe.quadril.rotation.x, q, andando ? 0.5 : 0.15); pe.joelho.rotation.x = lerp(pe.joelho.rotation.x, j, andando ? 0.5 : 0.15);
    });
    const altura = sentado ? alturaY / p.esc : ALTURA_EM_PE + (andando && !quieto ? Math.abs(Math.sin(fase)) * 0.02 : 0) + (pose === 'dancar' && !quieto ? Math.abs(Math.sin(t * 6 + p.fase)) * 0.06 : 0);
    c.g.position.y = lerp(c.g.position.y, altura, 0.18);
    const ps = POSES[pose] || POSES.digitar, dig = pose === 'digitar' && !quieto, vel = r?.situacao === 'operando' ? 15 : 9;
    c.bracos.forEach((b, i) => {
      const q = ps.mao && i === 1 ? (ps.resto || POSES.digitar) : ps;
      let ombro = q.ombro, cot = q.cot;
      if (andando && pose === 'andar' && !quieto) ombro += Math.sin(fase + (i ? 0 : Math.PI)) * 0.45;
      if (pose === 'carregar' && i === 1 && andando && !quieto) ombro += Math.sin(fase) * 0.4;
      if (pose === 'sinuca' && i === 0 && !quieto) cot += Math.max(0, Math.sin(t * 2.2 + p.fase)) * 0.5;
      if (pose === 'dancar' && !quieto) { ombro += Math.sin(t * 6 + p.fase + i * Math.PI) * 0.9; cot += Math.sin(t * 6 + p.fase) * 0.4; }
      if (pose === 'pingue' && i === 0 && !quieto) { ombro += Math.sin(t * 5 + p.fase) * 0.6; cot += Math.cos(t * 5 + p.fase) * 0.3; }
      if (pose === 'fliper' && !quieto) cot += Math.sin(t * 14 + i * 2 + p.fase) * 0.08;
      if (pose === 'poquer' && i === 0 && !quieto) ombro += Math.max(0, Math.sin(t * 0.8 + p.fase)) * 0.4;
      const tecla = dig ? Math.sin(t * vel + p.fase + i * 2.1) * 0.09 : 0;
      b.ombro.rotation.x = lerp(b.ombro.rotation.x, ombro, andando ? 0.3 : k); b.cot.rotation.x = lerp(b.cot.rotation.x, cot + tecla, k);
      b.ombro.rotation.z = lerp(b.ombro.rotation.z, b.s * (q.abre ?? ps.abre), k);
    });
    if (!quieto && Math.random() < 0.004) p.olhar = p.olhar ? 0 : -0.55;
    c.cabeca.rotation.y = lerp(c.cabeca.rotation.y, pose === 'digitar' ? p.olhar + Math.sin(t * 0.7 + p.fase) * 0.08 : 0, 0.06);
    c.cabeca.rotation.x = lerp(c.cabeca.rotation.x, ps.cabeca, k);
    c.tronco.rotation.x = lerp(c.tronco.rotation.x, ps.tronco + (pose === 'comemorar' && !quieto ? Math.abs(Math.sin(t * 8)) * -0.05 : 0), k);
    for (const nome in c.objetos) c.objetos[nome].visible = p.objeto === nome;
  }

  let ultimoT = 0, nQuadro = 0, naTela = true;
  new IntersectionObserver(es => { naTela = es[0].isIntersecting; }).observe(palco);
  const QUADRO_MS = fraco ? 1000 / 24 : 1000 / 30; // até 30 quadros por segundo (24 em aparelho fraco)
  function quadro(ms) {
    requestAnimationFrame(quadro);
    if (!naTela || document.hidden || ms - ultimoT * 1000 < QUADRO_MS - 2) return; // fora da tela: não desenha nada
    const t = ms / 1000, dt = Math.min(0.1, Math.max(0, t - ultimoT) || 0.033), agora = Date.now(); ultimoT = t; nQuadro++;
    andandoN = 0; gente.forEach(p => { if (p.andando) andandoN++; });
    if (nQuadro % 8 === 1) R.shadowMap.needsUpdate = true;
    az = lerp(az, alvoAz, 0.12); elv = lerp(elv, alvoElv, 0.12); zoom = lerp(zoom, alvoZoom, 0.14); escala = lerp(escala, alvoEscala, 0.12); alvo.lerp(alvoT, 0.14); aplicarCam();
    gente.forEach(p => animarPessoa(p, t, dt, agora));
    if (!quieto) { for (const g of girar) { g.o.rotation.y = t * (g.lento ? 0.25 : 0.6); if (!g.lento) g.o.position.y = g.y + Math.sin(t * 1.4) * (g.flutua ?? 0.08); } piscar.forEach(f => { f.scale.y = 0.8 + Math.random() * 0.4; }); }
    if (bolaBranca && !quieto) { const jog = [...gente.values()].some(p => p.estado === 'lounge' && !p.andando && SPOTS[p.spot]?.pose === 'sinuca'); const ph = (t * 0.45) % 1;
      bolaBranca.position.x = SALAS.lounge.cx + 2.6 - 0.6 + (jog ? (ph < 0.3 ? Math.sin(ph / 0.3 * Math.PI / 2) * 0.9 : ph < 0.7 ? 0.9 : 0.9 * (1 - (ph - 0.7) / 0.3)) : 0); }
    if (tvLounge && t - tvT > 8) { tvT = t; tvIdx++; pintarTV(); }
    if (!quieto) { if (agua) { agua.offset.x = (agua.offset.x + dt * 0.03) % 1; agua.offset.y = (agua.offset.y + dt * 0.02) % 1; }
      for (const c of carros) { c.o.position.x += c.v * dt; if (c.o.position.x > 70) c.o.position.x = -70; if (c.o.position.x < -70) c.o.position.x = 70; } }
    R.render(sc, cam); if (nQuadro % 6 === 0) linhasLegenda();
    const longe = palco.classList.contains('muitolonge'); if (longe && nQuadro % 5) return; // balões invisíveis de longe: atualiza menos
    const W2 = palco.clientWidth, H2 = palco.clientHeight;
    gente.forEach(p => {
      p.corpo.cabeca.getWorldPosition(v3); v3.y += 0.28 * p.esc; v3.project(cam);
      const x = (v3.x * 0.5 + 0.5) * W2, y = (-v3.y * 0.5 + 0.5) * H2, fora = x < -60 || x > W2 + 60 || y < -40 || y > H2 + 60;
      p.balao.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%) scale(var(--zb,1))`;
      p.balao.style.visibility = fora || !p.h.visible || (andarFoco != null && Math.round(p.h.position.y / UP) !== andarFoco) ? 'hidden' : '';
      if (p.flash && agora > p.flash.ate) { p.flash = null; p.chave = ''; pintarBalao(p); }
      if (p.voa) p.voa.style.transform = `translate(${x}px,${y - 50}px) translate(-50%,-100%)`;
    });
  }

  /* =================== API para a página =================== */
  function atualizar() {
    if (!api.estado()) return;
    if (!montado) { montarEscritorio(); montarGente(); EST.forEach((g, f) => assar(g, f)); assar(rua); montado = true; ultimaSaida = Date.now() + 6000; enquadrar(focoAtual, true); legenda(); }
    // telas só dos andares à vista; de longe as mesas são redesenhadas a cada 30 s (cada tela redesenhada é enviada de novo à placa de vídeo)
    const agora = Date.now(), geral = agora - ultimasTelas > 30000, ve = f => f < corte && (andarFoco == null ? geral : f === andarFoco);
    for (const n of Object.keys(paineis)) if (ve(SALAS[n].andar)) pintarPainel(+n);
    if (ve(SALAS.dan.andar)) { pintarDan(); pintarPlacar(); } if (ve(SALAS[9].andar)) pintarQuadroPesq(); if (ve(SALAS.reuniao.andar)) pintarReuniao();
    gente.forEach(p => { if (ve(p.s.andar)) pintarMesa(p); }); if (geral) ultimasTelas = agora;
    atualizarBaloes(); pintarLegenda();
    if (!tvT) pintarTV();
  }
  function marcar() { gente.forEach(p => { p.chave = ''; pintarBalao(p); }); }
  let ultimasTelas = 0;
  function focar(k) { enquadrar(k || 0); if (montado) { ultimasTelas = 0; atualizar(); } }
  if (/[?&]diag\b/.test(location.search)) window.__cena = { R, cena: sc, gente: () => [...gente.values()].map(p => ({ id: p.id, sala: p.s.k, estado: p.estado, andando: p.andando })) }; // diagnóstico (só com ?diag)
  tamanho(); requestAnimationFrame(quadro);
  return { atualizar, atualizarBaloes, acao, marcar, focar, andarDe: k => SALAS[k]?.andar, nomes: () => Object.fromEntries(Object.entries(SALAS).map(([k]) => [k, (A().find(a => String(a.n) === k) || INFO[k])?.nome])) };
}
