// Filtro de confluência: conta só as confirmações aplicáveis e exige concordância para entrar com o dinheiro da conta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SIMULAR = '1';
const { confluencia } = await import('../src/operar.mjs');
const { Indicadores } = await import('../src/indicadores.mjs');

// série em alta clara, última hora positiva (tendência maior e momentum a favor)
const alta = []; let c = 100; for (let i = 0; i < 400; i++) { c *= 1.0008; alta.push({ t: Date.UTC(2026, 5, 1) + i * 60000, o: c, a: c * 1.001, b: c * 0.999, c }); }
// série em queda clara
const queda = []; c = 200; for (let i = 0; i < 400; i++) { c *= 0.9992; queda.push({ t: Date.UTC(2026, 5, 1) + i * 60000, o: c, a: c * 1.001, b: c * 0.999, c }); }

test('sem 6 meses: conta 3 confirmações aplicáveis (tendência, cérebro, última hora)', () => {
  const J = new Indicadores(alta), r = { id: 'x' };
  const a = confluencia(r, 'ZZZ', J, J.n - 1, 0.7);   // ZZZ não tem contexto de 6 meses
  assert.equal(a.aplic, 3);
  assert.ok(a.favor >= 2);                             // alta + cérebro bom + última hora de alta
  assert.ok(a.ok.includes('tendência maior a favor') && a.ok.includes('cérebro acima de 50%'));
});

test('cérebro sem treino (chance null) não conta como confirmação', () => {
  const J = new Indicadores(alta);
  const a = confluencia({ id: 'x' }, 'ZZZ', J, J.n - 1, null);
  assert.equal(a.aplic, 2);                            // só tendência e última hora
  assert.ok(!a.lista.some(x => x.nome === 'cérebro acima de 50%'));
});

test('em queda: poucas confirmações a favor (não compraria)', () => {
  const J = new Indicadores(queda);
  const a = confluencia({ id: 'x' }, 'ZZZ', J, J.n - 1, 0.3);   // cérebro abaixo de 50%
  assert.ok(a.favor <= 1);
  assert.ok(a.faltou.includes('falta'));
});
