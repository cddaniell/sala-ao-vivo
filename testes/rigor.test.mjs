import test from 'node:test';
import assert from 'node:assert/strict';
import { reprovacoes, aprovada, melhorQue, pBinomial, podeTrocar, RIGOR } from '../src/rigor.mjs';

const boa = { trades: 40, tradesFora: 16, ganhosFora: 11, retB: 0.01, retC: 0.008, pfB: 1.8, pfC: 1.5, nota: 0.02, b: 0.01, c: 0.01 };

test('regra com amostra pequena é reprovada mesmo lucrando', () => {
  const r = reprovacoes({ ...boa, trades: 6, tradesFora: 3, ganhosFora: 3 });
  assert.ok(r.some(m => m.includes('6 operações')));
  assert.ok(r.some(m => m.includes('fora da amostra')));
});
test('regra robusta é aprovada', () => { assert.deepEqual(reprovacoes(boa), []); });
test('acerto fora da amostra de 50% ou menos reprova', () => { assert.equal(aprovada({ ...boa, ganhosFora: 8 }), false); });
test('fator de lucro baixo reprova', () => { assert.equal(aprovada({ ...boa, pfC: 1.05 }), false); });
test('melhorQue exige ganho relevante sobre uma regra já aprovada', () => {
  assert.equal(melhorQue({ ...boa, nota: boa.nota + 0.001 }, boa), false);
  assert.equal(melhorQue({ ...boa, nota: boa.nota + 0.01 }, boa), true);
  assert.equal(melhorQue({ ...boa, trades: 10, nota: 0.5 }, boa), false);
});
test('melhorQue troca regra reprovada por aprovada', () => {
  assert.equal(melhorQue(boa, { ...boa, trades: 5, nota: 0.9 }), true);
});
test('intervalo mínimo entre trocas', () => {
  const agora = Date.now();
  assert.equal(podeTrocar({ versaoEm: agora - 3600e3 }, agora), RIGOR.esperaTrocaH <= 1);
  assert.equal(podeTrocar({ versaoEm: agora - (RIGOR.esperaTrocaH + 1) * 3600e3 }, agora), true);
});
test('binomial: 3 de 3 é bem provável por sorte, 25 de 30 não', () => {
  assert.ok(Math.abs(pBinomial(3, 3) - 0.125) < 1e-9);
  assert.ok(pBinomial(25, 30) < 0.001);
});
