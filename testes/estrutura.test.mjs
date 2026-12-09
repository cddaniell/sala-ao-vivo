// Testes da estrutura nova: velas agregadas (tempo gráfico), objetivo "lucro", rigor no modo lucro, gene saiSinal
// e o experimento "sem saída por sinal" do Laboratório. Dados sintéticos, sem internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'estrutura-'));
process.env.SIMULAR = '1'; process.env.DADOS_DIR = tmp; process.env.ADMIN_TOKEN = 'teste';

const { agregar, paraTf } = await import('../src/velas.mjs');
const { Indicadores } = await import('../src/indicadores.mjs');
const { normalizar, chaveGenoma, diferencas } = await import('../src/estrategias.mjs');
const { simular, avaliar } = await import('../src/estudo.mjs');
const { reprovacoes } = await import('../src/rigor.mjs');
const { ROBOS, CFG, QUAL } = await import('../src/config.mjs');

// preço oscilando (onda) para gerar entradas e saídas
const velas = (n, p0 = 100) => Array.from({ length: n }, (_, i) => { const c = p0 * (1 + 0.01 * Math.sin(i / 30) + 0.002 * Math.sin(i / 3)); return { t: i * 60000, o: c, a: c * 1.0005, b: c * 0.9995, c, hu: 0 }; });

test('agregar: OHLC correto e período incompleto fica de fora', () => {
  const v = Array.from({ length: 40 }, (_, i) => ({ t: i * 60000, o: i, a: i + 0.5, b: i - 0.5, c: i + 0.2, hu: i, e: i === 17 ? 1 : 0 }));
  const a = agregar(v, 15);
  assert.equal(a.length, 2, '40 min = 2 períodos completos de 15 min (o 3º, com 10 min, sai)');
  assert.deepEqual([a[0].t, a[0].o, a[0].a, a[0].b, a[0].c, a[0].hu, a[0].e], [0, 0, 14.5, -0.5, 14.2, 14, 0]);
  assert.equal(a[1].e, 1, 'evento em qualquer minuto marca o período');
  assert.equal(agregar(v.slice(0, 30), 15).length, 2, 'último minuto do período chegou: período completo');
  assert.equal(agregar(v.slice(0, 30), 15, 29 * 60000 + 30000).length, 1, 'com relógio: o minuto 29 ainda está em formação');
  assert.equal(agregar(v, 1), v);
  const I = new Indicadores(velas(600)), J = paraTf(I, 15);
  assert.equal(J.tf, 15); assert.equal(J.n, 40); assert.equal(paraTf(I, 15), J, 'cacheado');
});

const b = ROBOS[0], g0 = normalizar({ ...b.gen, estrategia: 'tendencia', p: { janela: 20, gatilho: 0.002 }, confianca: 0, veto: -1, alvo: 1.5, stop: 1.5, trail: 0, atr: 0 }, b.lim);
const semFiltro = () => { const f = QUAL.filtroTendencia; QUAL.filtroTendencia = false; return () => { QUAL.filtroTendencia = f; }; };

test('genes novos: padrão mantém o comportamento antigo', () => {
  assert.equal(g0.tf, 1); assert.equal(g0.saiSinal, 1);
  assert.equal(normalizar({ ...g0, tf: 7 }, b.lim).tf, 1, 'tempo gráfico inválido volta a 1 min');
  assert.notEqual(chaveGenoma(g0), chaveGenoma({ ...g0, tf: 15 }));
  assert.match(diferencas(g0, { ...g0, saiSinal: 0 }), /saída por sinal sim → não/);
  assert.equal(CFG.objetivo, 'acerto', 'objetivo padrão continua o original');
});

test('nota por lucro não tem bônus de acerto', () => {
  const volta = semFiltro();
  try {
    const I = new Indicadores(velas(3000)), r = simular(g0, I, 0, I.n, null, false, 0.0015, 'lucro');
    assert.ok(r.trades > 0);
    assert.ok(Math.abs(r.notaLucro - (r.ret - r.queda * 0.5 - (r.trades < 3 ? 0.0005 * (3 - r.trades) : 0))) < 1e-12);
    assert.equal(r.nota, r.notaLucro);
    assert.equal(simular(g0, I, 0, I.n, null, false, 0.0015, 'acerto').nota, r.notaAcerto);
    assert.ok(Math.abs(r.exp - r.somaR / r.trades) < 1e-12);
  } finally { volta(); }
});

test('saiSinal = 0: nenhuma saída pelo sinal, só alvo/stop', () => {
  const volta = semFiltro();
  try {
    const I = new Indicadores(velas(3000)), com = simular(g0, I, 0, I.n), sem = simular({ ...g0, saiSinal: 0 }, I, 0, I.n);
    assert.ok(com.trades > sem.trades, `com sinal sai mais vezes (${com.trades} × ${sem.trades})`);
    const t15 = simular({ ...g0, tf: 15 }, I, 0, I.n);
    assert.equal(t15.tf, 15, 'tf 15 roda nas velas de 15 min');
  } finally { volta(); }
});

test('rigor no modo lucro: expectativa e fator de lucro no lugar do acerto', () => {
  const a = { trades: 40, tradesFora: 16, ganhosFora: 6, retB: 0.01, retC: 0.01, pfB: 1.6, pfC: 1.5, expFora: 0.002 };
  assert.ok(reprovacoes(a, 'acerto').some(m => m.includes('acerto fora')), 'modo acerto: 37% de acerto reprova');
  assert.deepEqual(reprovacoes(a, 'lucro'), [], 'modo lucro: acerta pouco mas ganha mais do que perde → passa');
  assert.ok(reprovacoes({ ...a, expFora: -0.001 }, 'lucro').some(m => m.includes('expectativa')));
  assert.ok(reprovacoes({ ...a, pfC: 1.25 }, 'lucro').some(m => m.includes('fator de lucro')), 'lucro exige PF ≥ 1,3');
});

test('Laboratório: experimento "sem saída por sinal" compara com a original', async () => {
  const { carregar, S } = await import('../src/estado.mjs');
  const livro = await import('../src/livro.mjs');
  await livro.abrirLivro(path.join(tmp, 'livro.db'));
  await carregar();
  const est = await import('../src/estado.mjs');
  const r = est.S.robos[0]; est.S.velas[r.genoma.moeda] = velas(3000);
  const { rodarExperimento } = await import('../src/central-diagnostico.mjs');
  const e = rodarExperimento(r.id, 'sem-sinal', 'teste');
  assert.equal(e.variantes.length, 1);
  assert.equal(e.variantes[0].genoma.saiSinal, 0);
  assert.ok(typeof e.variantes[0].aprovada === 'boolean' && e.variantes[0].conclusao.length > 0);
  const t = rodarExperimento(r.id, 'tempo', 'teste');
  assert.deepEqual(t.variantes.map(v => v.genoma.tf), [15, 60]);
  void S;
});
