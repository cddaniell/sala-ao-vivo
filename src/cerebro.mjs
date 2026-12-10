// Cérebro de cada operador: uma regressão logística (Cox 1958) com regularização L2 (Hastie et al. 2009)
// que aprende, com as operações simuladas e reais, em que situações os sinais da regra principal
// costumam dar certo. Isso é o "meta-labeling" de López de Prado (2018): a regra diz QUANDO entrar,
// o cérebro diz SE vale a pena. Cada operação real fechada atualiza o cérebro na hora (aprendizado online).
import { CARACTERISTICAS } from './indicadores.mjs';
import { num } from './util.mjs';

const D = CARACTERISTICAS.length;
export const novoCerebro = () => ({ w: new Array(D).fill(0), n: 0, acerto: 0, base: 0.5, reais: 0, ultimaChance: null });
const sig = z => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
export const prever = (w, x) => sig(w.reduce((s, wi, i) => s + wi * (x[i] || 0), 0)); // memórias antigas têm menos fatores: o que falta conta 0

// amostras: [{x, y (1 = deu lucro), p (peso)}]
export function treinar(amostras, w0, { epocas = 6, taxa = 0.08, l2 = 0.002 } = {}) {
  const w = w0 ? [...w0] : new Array(D).fill(0);
  if (!amostras.length) return w;
  const idx = amostras.map((_, i) => i);
  for (let e = 0; e < epocas; e++) {
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    const lr = taxa / (1 + e * 0.5);
    for (const k of idx) {
      const a = amostras[k], err = (a.y - prever(w, a.x)) * (a.p || 1);
      for (let d = 0; d < D; d++) w[d] += lr * (err * (a.x[d] || 0) - (d ? l2 * w[d] : 0));
    }
  }
  return w.map(v => Math.round(v * 1e4) / 1e4);
}

// Um passo de aprendizado com uma operação real recém-fechada (pesa mais que as simuladas).
export function aprenderOnline(c, x, y) {
  for (let k = 0; k < 3; k++) {
    const err = y - prever(c.w, x);
    for (let d = 0; d < D; d++) c.w[d] = Math.round((c.w[d] + 0.05 * (err * (x[d] || 0) - (d ? 0.002 * c.w[d] : 0))) * 1e4) / 1e4;
  }
  c.reais++;
}

// Taxa de acerto do cérebro em amostras que ele não viu no treino.
export function acuracia(w, amostras) {
  if (!amostras.length) return 0;
  let ok = 0; for (const a of amostras) ok += (prever(w, a.x) >= 0.5) === (a.y === 1) ? 1 : 0;
  return ok / amostras.length;
}

// O que o cérebro aprendeu, em frases (os maiores pesos, sem o viés e o horário).
export function aprendizados(c) {
  if (!c || c.n < 20) return [];
  return c.w.map((v, i) => ({ v, i })).filter(o => o.i && !['hs', 'hc'].includes(CARACTERISTICAS[o.i].id) && Math.abs(o.v) > 0.15)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 4)
    .map(o => `${o.v > 0 ? 'Acerta mais' : 'Erra mais'} com ${CARACTERISTICAS[o.i].nome} (peso ${o.v > 0 ? '+' : ''}${num(o.v, 2)}).`);
}
export const pesosNomeados = c => CARACTERISTICAS.map((f, i) => ({ id: f.id, nome: f.nome, w: c?.w?.[i] || 0 }));

// Por que deu errado: as situações que mais puxaram a chance para baixo nesta entrada.
export function diagnostico(c, x) {
  if (!c || !x || c.n < 20) return '';
  return c.w.map((w, i) => ({ v: w * (x[i] || 0), i })).filter(o => o.i && !['hs', 'hc'].includes(CARACTERISTICAS[o.i].id) && o.v < -0.05)
    .sort((a, b) => a.v - b.v).slice(0, 2).map(o => CARACTERISTICAS[o.i].nome).join(' e ');
}
