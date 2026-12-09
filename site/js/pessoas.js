// Pessoas de terno e móveis do escritório, feitos com formas simples (estilo low-poly).
// Cada operador ganha aparência própria (pele, cabelo, terno) a partir do nome, e a gravata na cor dele.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const mats = new Map();
export function M(cor, o = {}) {
  const k = cor + JSON.stringify(o);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.7, metalness: 0.05, ...o }));
  return mats.get(k);
}
const geos = new Map();
const G = (k, f) => geos.get(k) || geos.set(k, f()).get(k);
export const caixa = (w, h, d) => G(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const capsula = (r, l) => G(`c${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));
const esfera = (r, ...a) => G(`s${r},${a}`, () => new THREE.SphereGeometry(r, 18, 14, ...a));
const cilindro = (a, b, h, s = 14, hs = 1, aberto = false) => G(`y${a},${b},${h},${s},${aberto}`, () => new THREE.CylinderGeometry(a, b, h, s, hs, aberto));

export function malha(pai, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; pai.add(m); return m;
}

/* ---------- aparência ---------- */
const PELES = [0xf1c7a5, 0xe0ac86, 0xc68a5f, 0x9c6644, 0x6f4a32, 0xf6d5bd];
const CABELOS = [0x1d1612, 0x3b2a20, 0x6b4a2f, 0xa77b48, 0xd8b97a, 0x8a8a8a, 0x2a1d17];
const TERNOS = [0x1f2a44, 0x2b2f38, 0x1b1d22, 0x3a3f4b, 0x24364f, 0x403a33, 0x2d2a3e];
const CAMISAS = [0xf4f6fb, 0xdfe9f7, 0xf7efe6, 0xe8f2ec];
const CABELO_M = ['curto', 'lateral', 'curto', 'careca', 'lateral', 'topete'];
const CABELO_F = ['longo', 'coque', 'rabo', 'chanel', 'longo', 'rabo'];
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export function aparencia(id, genero = 'm') {
  const h = hash(id), p = (a, k) => a[(h >>> k) % a.length], f = genero === 'f';
  return { pele: p(PELES, 1), cabelo: p(CABELOS, 5), terno: p(TERNOS, 9), camisa: p(CAMISAS, 13), estilo: p(f ? CABELO_F : CABELO_M, 17), oculos: (h >>> 21) % 4 === 0, barba: !f && (h >>> 23) % 4 === 0, f };
}

/* ---------- pessoa ---------- */
// Origem: chão, no centro da cadeira. A pessoa olha para +z. Pernas articuladas (quadril e joelho):
// sentada, a coxa fica na horizontal; em pé, o corpo sobe ALTURA_EM_PE e as pernas ficam retas.
export const COXA = 0.36, CANELA = 0.55, ALTURA_EM_PE = COXA;
export function pessoa(id, corGravata, o = {}) {
  const ap = aparencia(id, o.genero), g = new THREE.Group();
  if (o.terno) ap.terno = o.terno;
  const terno = M(ap.terno, { roughness: 0.85 }), pele = M(ap.pele, { roughness: 0.6 }), calca = M(ap.terno, { roughness: 0.9 });
  const sapato = M(o.sapato || 0x15120f, { roughness: 0.4 });
  const pernas = [-1, 1].map(s => {
    const quadril = new THREE.Group(); quadril.position.set(s * 0.1, 0.55, 0); quadril.rotation.x = -Math.PI / 2; g.add(quadril);
    malha(quadril, capsula(0.075, 0.24), calca, 0, -COXA / 2, 0);
    const joelho = new THREE.Group(); joelho.position.y = -COXA; joelho.rotation.x = Math.PI / 2; quadril.add(joelho);
    malha(joelho, capsula(0.065, 0.36), calca, 0, -0.25, 0);
    malha(joelho, caixa(0.11, 0.07, 0.24), sapato, 0, -CANELA + 0.035, 0.06);
    return { quadril, joelho, s };
  });
  // tronco: paletó, camisa e gravata
  const tronco = new THREE.Group(); tronco.position.set(0, 0.6, 0); g.add(tronco);
  const pal = malha(tronco, capsula(0.17, 0.3), terno, 0, 0.3, 0); pal.scale.set(1.25, 1, 0.78);
  malha(tronco, caixa(0.13, 0.2, 0.02), M(ap.camisa), 0, 0.44, 0.128).rotation.x = -0.12;
  malha(tronco, caixa(0.045, 0.2, 0.025), M(corGravata, { roughness: 0.5 }), 0, 0.4, 0.138).rotation.x = -0.12;
  malha(tronco, caixa(0.06, 0.04, 0.03), M(corGravata, { roughness: 0.5 }), 0, 0.515, 0.13);
  for (const s of [-1, 1]) { const l = malha(tronco, caixa(0.06, 0.22, 0.02), terno, s * 0.075, 0.43, 0.125); l.rotation.set(-0.12, 0, s * 0.35); } // lapelas
  tronco.rotation.x = 0.1;
  // cabeça
  malha(tronco, cilindro(0.05, 0.055, 0.08), pele, 0, 0.58, 0);
  const cabeca = new THREE.Group(); cabeca.position.set(0, 0.7, 0.01); tronco.add(cabeca);
  const rosto = malha(cabeca, esfera(0.12), pele); rosto.scale.set(0.95, 1.1, 1);
  for (const s of [-1, 1]) {
    malha(cabeca, esfera(0.016), M(0x14100e), s * 0.042, 0.02, 0.108);
    malha(cabeca, esfera(0.025), pele, s * 0.118, 0, 0); // orelhas
  }
  malha(cabeca, caixa(0.05, 0.012, 0.01), M(0x8c4a3c), 0, -0.05, 0.112); // boca
  const cab = M(ap.cabelo, { roughness: 0.9 });
  if (ap.estilo !== 'careca') { const c = malha(cabeca, esfera(0.128, 0, Math.PI * 2, 0, Math.PI * 0.5), cab, 0, 0.012, -0.008); c.rotation.x = -0.25; c.scale.set(1, 1.15, 1.05); }
  if (ap.estilo === 'lateral') malha(cabeca, caixa(0.2, 0.04, 0.06), cab, 0.02, 0.1, 0.07).rotation.z = -0.2;
  if (ap.estilo === 'coque') malha(cabeca, esfera(0.055), cab, 0, 0.12, -0.1);
  if (ap.estilo === 'longo') { malha(cabeca, caixa(0.25, 0.3, 0.09), cab, 0, -0.09, -0.08); for (const s of [-1, 1]) malha(cabeca, caixa(0.04, 0.24, 0.1), cab, s * 0.115, -0.07, -0.02); }
  if (ap.estilo === 'rabo') { const r = malha(cabeca, capsula(0.04, 0.16), cab, 0, -0.04, -0.15); r.rotation.x = 0.35; }
  if (ap.estilo === 'chanel') { const c = malha(cabeca, esfera(0.135, 0, Math.PI * 2, 0, Math.PI * 0.62), cab, 0, 0.0, -0.01); c.scale.set(1.05, 1.05, 1.05); }
  if (ap.estilo === 'topete') malha(cabeca, caixa(0.14, 0.06, 0.1), cab, 0, 0.13, 0.05).rotation.x = -0.3;
  if (ap.f) for (const s of [-1, 1]) malha(cabeca, esfera(0.012), M(0xf5c542, { metalness: 0.9, roughness: 0.2 }), s * 0.122, -0.035, 0.01); // brincos
  if (ap.barba) { const b = malha(cabeca, esfera(0.105, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), cab, 0, -0.01, 0.01); b.scale.set(1, 1.1, 1.05); }
  if (ap.oculos) { const o = M(0x0d0d10, { metalness: 0.6, roughness: 0.3 }); for (const s of [-1, 1]) malha(cabeca, caixa(0.06, 0.035, 0.006), o, s * 0.045, 0.022, 0.12); malha(cabeca, caixa(0.03, 0.008, 0.006), o, 0, 0.03, 0.12); }
  // braços: ombro → cotovelo → mão (articulados para digitar e comemorar)
  const bracos = [-1, 1].map(s => {
    const ombro = new THREE.Group(); ombro.position.set(s * 0.215, 0.5, 0); tronco.add(ombro);
    malha(ombro, esfera(0.07), terno);
    malha(ombro, capsula(0.058, 0.2), terno, 0, -0.14, 0);
    const cot = new THREE.Group(); cot.position.set(0, -0.28, 0); ombro.add(cot);
    malha(cot, capsula(0.05, 0.18), terno, 0, -0.12, 0);
    malha(cot, cilindro(0.052, 0.052, 0.03), M(ap.camisa), 0, -0.235, 0);
    const mao = malha(cot, esfera(0.045), pele, 0, -0.27, 0); mao.scale.set(1, 1.1, 0.8);
    return { ombro, cot, s };
  });
  // objetos na mão direita: papel (repórter), copo (bebedouro/café) e taco (sinuca)
  const mao = bracos[0].cot, objetos = {
    papel: malha(mao, caixa(0.2, 0.01, 0.26), M(0xf4f1e8, { roughness: 0.9 }), 0, -0.3, 0.08),
    copo: malha(mao, cilindro(0.035, 0.028, 0.09), M(0xf3f1ea), 0, -0.3, 0.05),
    taco: malha(mao, cilindro(0.012, 0.02, 1.5), M(0xc8a165, { roughness: 0.5 }), 0, -0.3, 0.45),
  };
  objetos.taco.rotation.x = Math.PI / 2; objetos.papel.rotation.x = 0.4;
  for (const k in objetos) { objetos[k].visible = false; objetos[k].castShadow = false; }
  // detalhe fino (só aparece quando a câmera chega perto: a cena liga/desliga pelo zoom, para não pesar na visão geral)
  const dets = [];
  const d = (pai, geo, mat, x, y, z) => { const m = malha(pai, geo, mat, x, y, z); m.castShadow = false; dets.push(m); return m; };
  const branco = M(0xf7f7f2, { roughness: 0.3 }), iris = M(ap.f ? 0x3d6b4a : 0x4a3424, { roughness: 0.25 }), brilho = M(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
  for (const s of [-1, 1]) {
    d(cabeca, esfera(0.021), branco, s * 0.042, 0.02, 0.1).scale.set(1.15, 0.8, 0.6);         // branco do olho
    d(cabeca, esfera(0.011), iris, s * 0.042, 0.02, 0.117);                                     // íris
    d(cabeca, esfera(0.004), brilho, s * 0.038, 0.026, 0.127);                                  // brilho no olho
    const sob = d(cabeca, caixa(0.04, 0.009, 0.012), M(ap.cabelo, { roughness: 0.9 }), s * 0.044, 0.05, 0.112); sob.rotation.z = s * -0.12; // sobrancelha
    d(tronco, esfera(0.01), M(0x1a1a1e, { metalness: 0.4, roughness: 0.4 }), 0, s > 0 ? 0.36 : 0.26, 0.142); // botões do paletó
  }
  const nariz = d(cabeca, cilindro(0.004, 0.02, 0.05, 8), pele, 0, -0.005, 0.12); nariz.rotation.x = Math.PI / 2 - 0.35;
  for (const s of [-1, 1]) { const gola = d(tronco, caixa(0.06, 0.035, 0.012), M(ap.camisa), s * 0.035, 0.55, 0.122); gola.rotation.set(-0.3, 0, s * 0.6); } // colarinho
  d(tronco, caixa(0.05, 0.02, 0.012), M(corGravata, { roughness: 0.4 }), -0.13, 0.42, 0.125);   // lenço no bolso, na cor do operador
  const cinto = d(g, cilindro(0.2, 0.2, 0.035, 20, 1, true), M(0x15120f, { roughness: 0.35 }), 0, 0.62, 0); cinto.scale.set(1.05, 1, 0.75);
  d(g, caixa(0.04, 0.028, 0.01), M(0xc9b27a, { metalness: 0.9, roughness: 0.25 }), 0, 0.62, 0.15); // fivela
  // relógio no pulso esquerdo e dedos nas duas mãos
  d(bracos[1].cot, cilindro(0.054, 0.054, 0.018, 16), M(0x2a2a30, { metalness: 0.7, roughness: 0.3 }), 0, -0.215, 0);
  d(bracos[1].cot, cilindro(0.016, 0.016, 0.006, 16), M(0xd9e4f0, { metalness: 0.5, roughness: 0.15, emissive: 0x223344 }), 0.045, -0.215, 0).rotation.z = Math.PI / 2;
  for (const b of bracos) for (let k = 0; k < 4; k++) d(b.cot, capsula(0.0095, 0.035), pele, (k - 1.5) * 0.019, -0.315, 0.012);
  for (const pr of pernas) d(pr.joelho, caixa(0.115, 0.015, 0.25), M(0x3a2a1c, { roughness: 0.8 }), 0, -CANELA, 0.06); // sola
  g.userData.detalhes = dets; for (const m of dets) m.visible = false;
  if (o.fundador) { // Dan: abotoaduras e gravata dourada, broche
    malha(tronco, esfera(0.022), M(0xf5c542, { metalness: 0.9, roughness: 0.2, emissive: 0x3a2a00 }), -0.11, 0.48, 0.12);
  }
  return { g, tronco, cabeca, bracos, pernas, objetos, ap };
}

/* ---------- robô operador ---------- */
// Robô "de brinquedo" feito no código: cabeçona arredondada com visor e olhos acesos, fones de ouvido, antena,
// corpo na cor do operador. Usa as MESMAS articulações e medidas da pessoa (quadril, joelho, ombro, cotovelo),
// por isso senta na cadeira, digita na mesa, anda e faz todas as poses na escala certa dos móveis e do prédio.
const arred = (w, h, d, r) => G(`r${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 4, r));
const TONS_ROBO = [0xeef0f4, 0xd9dde5, 0x2b2f3a, 0xf3efe6];
export function robo(id, corOp, o = {}) {
  const h = hash(id), g = new THREE.Group(), cor = new THREE.Color(corOp);
  const casco = M(cor.getHex(), { roughness: 0.35, metalness: 0.15 });
  const claro = M(TONS_ROBO[h % TONS_ROBO.length], { roughness: 0.4, metalness: 0.2 });
  const junta = M(0x2a2d36, { roughness: 0.45, metalness: 0.6 });
  const escuro = M(0x0b0d14, { roughness: 0.15, metalness: 0.4 });
  const luz = M(0x7deeff, { emissive: 0x38d9ff, emissiveIntensity: 1.6, roughness: 0.3 });
  const luzOp = M(cor.getHex(), { emissive: cor.getHex(), emissiveIntensity: 1.1, roughness: 0.3 });
  // pernas: coxa e canela arredondadas, juntas escuras, pés grandes
  const pernas = [-1, 1].map(s => {
    const quadril = new THREE.Group(); quadril.position.set(s * 0.11, 0.55, 0); quadril.rotation.x = -Math.PI / 2; g.add(quadril);
    malha(quadril, esfera(0.075), junta);
    malha(quadril, arred(0.15, COXA - 0.04, 0.16, 0.05), claro, 0, -COXA / 2, 0);
    const joelho = new THREE.Group(); joelho.position.y = -COXA; joelho.rotation.x = Math.PI / 2; quadril.add(joelho);
    malha(joelho, esfera(0.068), junta);
    malha(joelho, arred(0.14, 0.4, 0.15, 0.05), casco, 0, -0.25, 0);
    malha(joelho, arred(0.17, 0.1, 0.28, 0.04), claro, 0, -CANELA + 0.05, 0.05);
    return { quadril, joelho, s };
  });
  // tronco: barriga de junta, peito arredondado na cor do operador, painel com luzes
  const tronco = new THREE.Group(); tronco.position.set(0, 0.6, 0); g.add(tronco);
  malha(tronco, cilindro(0.15, 0.17, 0.14, 16), junta, 0, 0.06, 0);
  malha(tronco, arred(0.46, 0.42, 0.32, 0.11), casco, 0, 0.33, 0);
  malha(tronco, arred(0.26, 0.17, 0.03, 0.03), escuro, 0, 0.33, 0.16);
  for (let i = 0; i < 3; i++) malha(tronco, esfera(0.022), i === 1 ? luzOp : luz, -0.07 + i * 0.07, 0.35, 0.177);
  malha(tronco, caixa(0.18, 0.02, 0.012), luz, 0, 0.28, 0.176);
  tronco.rotation.x = 0.08;
  // cabeça: pescoço, cabeçona clara, visor escuro com olhos acesos, fones e antena
  malha(tronco, cilindro(0.06, 0.08, 0.1, 12), junta, 0, 0.58, 0);
  const cabeca = new THREE.Group(); cabeca.position.set(0, 0.79, 0.01); tronco.add(cabeca);
  malha(cabeca, arred(0.5, 0.4, 0.42, 0.14), claro);
  const visor = malha(cabeca, arred(0.4, 0.22, 0.06, 0.07), escuro, 0, 0.0, 0.195);
  const olhos = [-1, 1].map(s => { const e = malha(cabeca, esfera(0.04), luz, s * 0.085, 0.01, 0.225); e.scale.set(1, 1.25, 0.4); e.castShadow = false; return e; });
  malha(cabeca, caixa(0.07, 0.014, 0.01), luz, 0, -0.06, 0.226).castShadow = false; // sorriso
  // fones de ouvido na cor do operador
  const arco = malha(cabeca, new THREE.TorusGeometry(0.27, 0.025, 8, 24, Math.PI), junta, 0, 0.02, -0.02);
  arco.rotation.z = 0;
  for (const s of [-1, 1]) { const f = malha(cabeca, cilindro(0.11, 0.11, 0.08, 20), casco, s * 0.27, 0.0, 0); f.rotation.z = Math.PI / 2;
    malha(cabeca, cilindro(0.06, 0.06, 0.02, 16), luzOp, s * 0.315, 0.0, 0).rotation.z = Math.PI / 2; }
  const mic = malha(cabeca, cilindro(0.012, 0.012, 0.2, 6), junta, -0.25, -0.1, 0.1); mic.rotation.set(Math.PI / 2, 0, 0.5);
  malha(cabeca, esfera(0.025), escuro, -0.2, -0.13, 0.19);
  malha(cabeca, cilindro(0.01, 0.01, 0.14, 6), junta, 0.08, 0.26, -0.02);
  const ponta = malha(cabeca, esfera(0.035), luzOp, 0.08, 0.34, -0.02); ponta.castShadow = false;
  // braços: ombro redondo, antebraço na cor, mão-garra clara
  const bracos = [-1, 1].map(s => {
    const ombro = new THREE.Group(); ombro.position.set(s * 0.26, 0.47, 0); tronco.add(ombro);
    malha(ombro, esfera(0.085), casco);
    malha(ombro, arred(0.11, 0.24, 0.11, 0.045), claro, 0, -0.14, 0);
    const cot = new THREE.Group(); cot.position.set(0, -0.28, 0); ombro.add(cot);
    malha(cot, esfera(0.058), junta);
    malha(cot, arred(0.12, 0.2, 0.12, 0.045), casco, 0, -0.12, 0);
    const mao = malha(cot, esfera(0.06), claro, 0, -0.26, 0); mao.scale.set(1, 1.1, 0.85);
    return { ombro, cot, s };
  });
  const mao = bracos[0].cot, objetos = {
    papel: malha(mao, caixa(0.2, 0.01, 0.26), M(0xf4f1e8, { roughness: 0.9 }), 0, -0.3, 0.08),
    copo: malha(mao, cilindro(0.035, 0.028, 0.09), M(0xf3f1ea), 0, -0.3, 0.05),
    taco: malha(mao, cilindro(0.012, 0.02, 1.5), M(0xc8a165, { roughness: 0.5 }), 0, -0.3, 0.45),
  };
  objetos.taco.rotation.x = Math.PI / 2; objetos.papel.rotation.x = 0.4;
  for (const k in objetos) { objetos[k].visible = false; objetos[k].castShadow = false; }
  g.userData.detalhes = []; g.userData.olhos = olhos; g.userData.antena = ponta;
  return { g, tronco, cabeca, bracos, pernas, objetos, robo: true };
}

// Poses: cada número é o ângulo alvo das articulações; a cena interpola suavemente.
// mao: só a mão direita faz o gesto (a esquerda segue "resto"). em pé/sentado é decidido pela cena.
export const POSES = {
  digitar: { ombro: -0.55, cot: -1.05, abre: 0.12, cabeca: 0.12, tronco: 0.1 },
  pensar: { ombro: -0.3, cot: -1.9, abre: 0.05, cabeca: 0.05, tronco: 0.02, mao: 1 },
  comemorar: { ombro: -2.9, cot: -0.2, abre: 0.35, cabeca: -0.25, tronco: -0.12 },
  lamentar: { ombro: -2.5, cot: -2.3, abre: 0.25, cabeca: 0.35, tronco: 0.3 },
  andar: { ombro: 0, cot: -0.25, abre: 0.08, cabeca: 0.02, tronco: 0.04 },
  carregar: { ombro: -0.9, cot: -0.9, abre: 0.08, cabeca: 0.08, tronco: 0.04, mao: 1, resto: { ombro: 0, cot: -0.25 } },
  sofa: { ombro: -0.25, cot: -0.9, abre: 0.25, cabeca: -0.08, tronco: -0.22 },
  tv: { ombro: -0.35, cot: -1.6, abre: 0.5, cabeca: -0.05, tronco: 0 },
  beber: { ombro: -0.6, cot: -2.2, abre: 0.1, cabeca: -0.12, tronco: -0.02, mao: 1, resto: { ombro: 0.05, cot: -0.2 } },
  sinuca: { ombro: -1.25, cot: -0.35, abre: 0.05, cabeca: 0.25, tronco: 0.75 },
  poquer: { ombro: -0.6, cot: -1.1, abre: 0.15, cabeca: 0.15, tronco: 0.12 },
  pingue: { ombro: -0.9, cot: -0.9, abre: 0.3, cabeca: 0.1, tronco: 0.15, mao: 1, resto: { ombro: -0.2, cot: -0.6 } },
  fliper: { ombro: -0.75, cot: -0.75, abre: 0.12, cabeca: 0.2, tronco: 0.12 },
  deitar: { ombro: 0.1, cot: -1.6, abre: 0.5, cabeca: -0.3, tronco: -0.55 },
  dancar: { ombro: -1.6, cot: -0.8, abre: 0.4, cabeca: -0.1, tronco: -0.05 },
  ler: { ombro: -0.8, cot: -1.25, abre: 0.06, cabeca: 0.3, tronco: 0.08, mao: 1, resto: { ombro: -0.6, cot: -1.2 } },
  entregar: { ombro: -1.3, cot: -0.4, abre: 0.05, cabeca: 0.05, tronco: 0.05, mao: 1, resto: { ombro: 0, cot: -0.25 } },
};

/* ---------- móveis ---------- */
export function cadeira(pai) {
  const g = new THREE.Group(); pai.add(g); const preto = M(0x17181d, { roughness: 0.5 }), tec = M(0x2a2d36, { roughness: 0.95 });
  for (let i = 0; i < 5; i++) { const p = malha(g, caixa(0.04, 0.03, 0.3), preto, 0, 0.05, 0); p.rotation.y = i * Math.PI * 0.4; p.position.set(Math.sin(i * Math.PI * 0.4) * 0.13, 0.05, Math.cos(i * Math.PI * 0.4) * 0.13); }
  malha(g, cilindro(0.025, 0.03, 0.4), M(0x888c96, { metalness: 0.8, roughness: 0.3 }), 0, 0.25, 0);
  malha(g, caixa(0.52, 0.08, 0.5), tec, 0, 0.46, 0.04);
  const enc = malha(g, caixa(0.5, 0.62, 0.07), tec, 0, 0.86, -0.24); enc.rotation.x = -0.12;
  for (const s of [-1, 1]) malha(g, caixa(0.05, 0.04, 0.32), preto, s * 0.28, 0.68, 0.02);
  return g;
}

export function textura(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}

// Mesa com notebook, monitor lateral (tela visível para a câmera), caneca e luminária.
export function mesa(pai, cor, o = {}) {
  const g = new THREE.Group(); pai.add(g);
  const tampo = M(0x3a2c22, { roughness: 0.55 }), metal = M(0x1c1d22, { roughness: 0.4, metalness: 0.5 });
  malha(g, caixa(1.6, 0.05, 0.78), tampo, 0, 0.73, 0.62);
  for (const s of [-1, 1]) malha(g, caixa(0.05, 0.72, 0.66), metal, s * 0.74, 0.36, 0.62);
  malha(g, caixa(1.44, 0.3, 0.03), metal, 0, 0.5, 0.98);
  // notebook virado para a pessoa (a tampa mostra o logotipo na cor do operador)
  malha(g, caixa(0.36, 0.018, 0.25), M(0xb9bec8, { metalness: 0.7, roughness: 0.3 }), 0.05, 0.765, 0.47);
  const tampa = new THREE.Group(); tampa.position.set(0.05, 0.775, 0.595); tampa.rotation.x = -0.25; g.add(tampa);
  malha(tampa, caixa(0.36, 0.24, 0.012), M(0xb9bec8, { metalness: 0.7, roughness: 0.3 }), 0, 0.12, 0);
  malha(tampa, esfera(0.025), M(cor, { emissive: cor, emissiveIntensity: 1.2 }), 0, 0.13, 0.008).scale.z = 0.2;
  const telaNb = textura(256, 160); const tn = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.21), new THREE.MeshBasicMaterial({ map: telaNb.t })); tn.position.set(0, 0.12, -0.0065); tn.rotation.y = Math.PI; tampa.add(tn);
  // monitor no braço articulado, à direita da pessoa, virado para fora
  const mon = new THREE.Group(); mon.position.set(-0.55, 0.755, 0.62); g.add(mon);
  malha(mon, caixa(0.2, 0.015, 0.16), metal, 0, 0, 0);
  malha(mon, cilindro(0.015, 0.015, 0.32), metal, 0, 0.16, 0);
  const tela = textura(512, 320);
  const quadro = new THREE.Group(); quadro.position.set(0, 0.42, 0); quadro.rotation.y = Math.PI / 2 - 0.35; mon.add(quadro);
  malha(quadro, caixa(0.68, 0.42, 0.03), M(0x0b0c10, { roughness: 0.3 }), 0, 0, -0.016);
  const tl = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.4), new THREE.MeshBasicMaterial({ map: tela.t })); tl.position.z = 0.001; quadro.add(tl);
  // caneca e luminária
  malha(g, cilindro(0.035, 0.03, 0.09), M(0xf3f1ea), 0.48, 0.8, 0.5);
  if (o.semLuminaria) return { g, tela, telaNb };
  malha(g, cilindro(0.06, 0.07, 0.02), metal, 0.62, 0.765, 0.85);
  const haste = malha(g, cilindro(0.01, 0.01, 0.4), metal, 0.62, 0.95, 0.85); haste.rotation.x = -0.3;
  malha(g, cilindro(0.03, 0.07, 0.08, 12), M(cor, { emissive: cor, emissiveIntensity: 0.5 }), 0.62, 1.12, 0.8);
  return { g, tela, telaNb };
}

export function planta(pai, x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); pai.add(g);
  malha(g, cilindro(0.24, 0.18, 0.5), M(0xe9e4d8, { roughness: 0.6 }), 0, 0.25, 0);
  malha(g, cilindro(0.22, 0.22, 0.03), M(0x3b2a1e), 0, 0.5, 0);
  const folha = [M(0x2f7d4a), M(0x3c9a5c), M(0x276b3f)];
  for (let i = 0; i < 7; i++) { const f = malha(g, G('ico' + i % 3, () => new THREE.IcosahedronGeometry(0.22 + (i % 3) * 0.05, 0)), folha[i % 3], Math.sin(i * 2.4) * 0.16, 0.8 + i * 0.1, Math.cos(i * 2.4) * 0.16); f.rotation.set(i, i * 0.7, 0); }
  return g;
}

export function estante(pai, x, z, rot = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; pai.add(g);
  const mad = M(0x2b211b, { roughness: 0.7 });
  malha(g, caixa(1.8, 2.2, 0.36), mad, 0, 1.1, 0);
  const CORES = [0xb23a48, 0x2f5d8a, 0xd9a441, 0x3e7c59, 0x7a4b8f, 0xe6e1d3, 0x1f2a44, 0xc8553d, 0x5b8e7d];
  for (let p = 0; p < 4; p++) {
    malha(g, caixa(1.7, 0.03, 0.32), M(0x3a2c22), 0, 0.3 + p * 0.5, 0.03);
    let x0 = -0.8;
    while (x0 < 0.75) { const w = 0.04 + Math.random() * 0.05, h = 0.28 + Math.random() * 0.12; malha(g, caixa(w, h, 0.24), M(CORES[Math.floor(Math.random() * CORES.length)], { roughness: 0.8 }), x0 + w / 2, 0.32 + p * 0.5 + h / 2, 0.06); x0 += w + 0.006; if (Math.random() < 0.06) x0 += 0.12; }
  }
  return g;
}
