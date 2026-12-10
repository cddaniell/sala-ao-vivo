// Famílias novas inspiradas no robô-modelo de ouro: Túnel de Vegas e Supertrend. Só compra (à vista), sem martingale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SIMULAR = '1';
const { FAMILIAS, normalizar, sinal, descreve } = await import('../src/estrategias.mjs');
const { Indicadores } = await import('../src/indicadores.mjs');
const { ESTILOS } = await import('../src/config.mjs');

const lim = { familias: ['vegas', 'supertrend'], moedas: ['XAU'], jan: [5, 900], alvo: [0.2, 6], stop: [0.15, 4], trail: [0, 3], tamanho: [10, 50], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4] };

test('as duas famílias existem e descrevem sem erro', () => {
  for (const f of ['vegas', 'supertrend']) { assert.ok(FAMILIAS[f]); const g = normalizar({ moeda: 'XAU', estrategia: f, p: {} }, lim); assert.equal(g.estrategia, f); assert.ok(descreve(g).length > 20); }
});

test('Túnel de Vegas: lenta sempre maior que a rápida', () => {
  const g = normalizar({ moeda: 'XAU', estrategia: 'vegas', p: { rapida: 300, lenta: 100 } }, lim);
  assert.ok(g.p.lenta > g.p.rapida);
});

test('Supertrend inverte nos dois sentidos numa onda limpa (sinal bruto, sem filtro de tendência)', () => {
  const v = []; for (let i = 0; i < 400; i++) { const c = 100 + 10 * Math.sin(i / 30); v.push({ t: i * 60000, o: c, a: c + 0.3, b: c - 0.3, c }); }
  const I = new Indicadores(v), g = normalizar({ moeda: 'XAU', estrategia: 'supertrend', p: { periodo: 10, mult: 2 } }, lim);
  // conta transições de direção direto no indicador (o sinal de compra passa pelo filtro de tendência de propósito)
  const st = FAMILIAS.supertrend; let viuAlta = false, viuBaixa = false;
  for (let i = 20; i < v.length; i++) { const s = st.sinal(I, i, g.p, 0); if (s === 1) viuAlta = true; if (s === -1) viuBaixa = true; }
  assert.ok(viuAlta && viuBaixa);
});

test('estilos tendência e livre liberam as famílias novas', () => {
  assert.ok(ESTILOS.tendencia.familias.includes('vegas') && ESTILOS.tendencia.familias.includes('supertrend'));
  assert.ok(ESTILOS.livre.familias.includes('vegas'));
});

test('Varredura de liquidez: compra quando fura a mínima e fecha de volta acima; sai quando perde a mínima curta', () => {
  const lim2 = { ...lim, familias: ['liquidez'] };
  const g = normalizar({ moeda: 'XAU', estrategia: 'liquidez', p: { janela: 30, saida: 10 } }, lim2);
  const v = []; for (let i = 0; i < 80; i++) v.push({ t: i * 60000, o: 100, a: 100.5, b: 99.5, c: 100 });
  v.push({ t: 80 * 60000, o: 100, a: 100.3, b: 98.5, c: 100.2 });                       // varredura: pavio abaixo de 99.5, fecha acima
  for (let i = 81; i < 95; i++) v.push({ t: i * 60000, o: 100.2, a: 100.4, b: 100, c: 100.2 });
  v.push({ t: 95 * 60000, o: 100, a: 100.1, b: 99, c: 99.2 });                            // perde a mínima curta: saída
  const I = new Indicadores(v);
  assert.equal(sinal(g, I, 80), 1);
  assert.equal(sinal(g, I, 70), 0);
  assert.equal(sinal(g, I, 95), -1);
});

test('liquidez está nos estilos reversão e livre', () => {
  assert.ok(ESTILOS.reversao.familias.includes('liquidez') && ESTILOS.livre.familias.includes('liquidez'));
});
