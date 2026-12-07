// Testes das regras de gestão de risco profissionais: stop pelo ATR (Wilder), alvo como múltiplo do risco,
// freio de perdas seguidas no dia e regra dos 6% do mês (Alexander Elder). Dados sintéticos, sem internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'risco-atr-'));
process.env.SIMULAR = '1'; process.env.DADOS_DIR = tmp; process.env.ADMIN_TOKEN = 'teste';

const { Indicadores } = await import('../src/indicadores.mjs');
const { gestaoEntrada, volatilidade15, normalizar, descreve, diferencas } = await import('../src/estrategias.mjs');
const { simular } = await import('../src/estudo.mjs');
const { ROBOS } = await import('../src/config.mjs');
const livro = await import('../src/livro.mjs');

// velas de 1 min com amplitude constante de 0,1% (ATR conhecido)
const velas = (n, amp = 0.001, p0 = 100) => Array.from({ length: n }, (_, i) => { const c = p0 * (1 + 0.0002 * Math.sin(i / 20)); return { t: i * 60000, o: c, a: c * (1 + amp / 2), b: c * (1 - amp / 2), c, hu: 0 }; });

test('ATR: stop acompanha a volatilidade e o alvo é múltiplo do stop', () => {
  const I = new Indicadores(velas(400));
  const v = volatilidade15(I, 399);
  assert.ok(v > 0.3 && v < 0.5, `ATR de 15 min ≈ 0,1% × √15 ≈ 0,39% (veio ${v})`);
  const g = { stop: 1, alvo: 2, atr: 2, rr: 2.5 };
  const ge = gestaoEntrada(g, I, 399);
  assert.equal(ge.modo, 'atr');
  assert.ok(Math.abs(ge.stop - 2 * v) < 0.002, 'stop = 2 × ATR');
  assert.ok(Math.abs(ge.alvo - ge.stop * 2.5) < 0.003, 'alvo = 2,5 × stop');
  // volatilidade maior → stop maior
  const ge2 = gestaoEntrada(g, new Indicadores(velas(400, 0.004)), 399);
  assert.ok(ge2.stop > ge.stop * 3, 'mercado 4× mais agitado: stop bem mais largo');
  // gene desligado: vale o stop fixo
  assert.deepEqual(gestaoEntrada({ ...g, atr: 0 }, I, 399), { stop: 1, alvo: 2, modo: 'fixo' });
  // sem histórico suficiente para o ATR: volta ao fixo, nunca fica sem stop
  assert.equal(gestaoEntrada(g, new Indicadores(velas(30)), 29).modo, 'fixo');
});

test('genoma: normalização, descrição e diferenças do stop por ATR', () => {
  const b = ROBOS[0];
  const n = normalizar({ ...b.gen, atr: 0.5, rr: undefined }, b.lim);
  assert.equal(n.atr, 0, 'abaixo de 0,8 ATR desliga'); assert.equal(n.rr, 2, 'rr padrão 2');
  const m = normalizar({ ...b.gen, atr: 2.2, rr: 3 }, b.lim);
  assert.equal(m.atr, 2.2); assert.match(descreve(m), /2,2 ATR de 15 min/); assert.match(descreve(m), /3,0× o stop/);
  assert.match(diferencas(n, m), /stop por ATR desligado → 2,2 ATR/);
  const velho = normalizar({ ...b.gen }, b.lim); // genoma antigo, sem os genes novos
  assert.equal(velho.atr, 0); assert.match(descreve(velho), /stop de/);
});

test('estudo: a simulação usa o stop do ATR medido na entrada', () => {
  let semente = 7; const rnd = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  let c = 100; const serie = Array.from({ length: 3000 }, (_, i) => { const o = c; c *= 1 + (rnd() - 0.5) * 0.006; return { t: i * 60000, o, a: Math.max(o, c) * 1.0008, b: Math.min(o, c) * 0.9992, c, hu: 0 }; });
  const I = new Indicadores(serie);
  const b = ROBOS.find(x => x.lim.familias.includes('tendencia'));
  const base = normalizar({ ...b.gen, estrategia: 'tendencia', p: { janela: 20, gatilho: 0.02 }, confianca: 0, veto: -1 }, b.lim);
  const fixo = simular({ ...base, atr: 0, stop: 0.3, alvo: 0.6 }, I, 0, I.n), atr = simular({ ...base, atr: 3, rr: 3 }, I, 0, I.n);
  assert.ok(fixo.trades > 3 && atr.trades > 3, `as duas versões operaram (${fixo.trades} e ${atr.trades})`);
  assert.ok(Number.isFinite(fixo.nota) && Number.isFinite(atr.nota));
  assert.notDeepEqual([fixo.trades, fixo.ret], [atr.trades, atr.ret], 'mudar o modo de stop muda o resultado');
});

test('risco: 3 perdas seguidas no dia param o robô até amanhã e a regra dos 6% do mês', async () => {
  const est = await import('../src/estado.mjs');
  livro.fecharLivro(); await livro.abrirLivro(path.join(tmp, 'r.db'));
  await est.carregar(); const S = est.S;
  const { autorizar, registrarFechamento, estadoDe, contaDe, proximaMeiaNoiteBR, alterarControle } = await import('../src/risco.mjs');
  const { P } = await import('../src/mercado.mjs');
  for (const m of Object.keys(P)) P[m] = 100;
  const r = S.robos.find(x => x.id === 'turbo'); r.caixa = 1000; r.qtd = 0;
  const ordem = (x = {}) => ({ moeda: 'BTC', valor: 100, preco: 100, stopPct: 1, alvoPct: 2, familia: 'tendencia', regime: { liquidez: 'normal', anormal: false }, ...x });

  // meia-noite de Brasília
  assert.equal(new Date(proximaMeiaNoiteBR(Date.UTC(2026, 11, 7, 1, 30))).toISOString(), '2026-12-07T03:00:00.000Z');
  assert.equal(new Date(proximaMeiaNoiteBR(Date.UTC(2026, 11, 7, 15, 0))).toISOString(), '2026-12-08T03:00:00.000Z');

  registrarFechamento(r, -1); registrarFechamento(r, 2); registrarFechamento(r, -1); registrarFechamento(r, -1);
  assert.equal(estadoDe('turbo'), 'ativo', 'uma vitória no meio zera a sequência');
  registrarFechamento(r, -1);
  assert.equal(estadoDe('turbo'), 'pausado', '3 perdas seguidas no dia');
  assert.match(S.controle.turbo.motivoPausa, /volta sozinho amanhã/);
  assert.ok(S.controle.turbo.pausaAte > Date.now(), 'pausa com hora para acabar');
  S.recentes = {}; assert.equal(autorizar(r, ordem()).ok, false, 'pausado não abre posição');
  S.controle.turbo.pausaAte = Date.now() - 1; assert.equal(estadoDe('turbo'), 'ativo', 'no dia seguinte volta sozinho');
  const c = contaDe('turbo'); assert.equal(c.fechadasDia, 5); assert.equal(c.acertosDia, 1);

  // regra dos 6%: perdeu 50 no mês (5% de 1000) → sobra 10 de risco; ordem com stop de 1% fica limitada a US$ 1.000 × ... → 10 / 1% = US$ 1.000; com stop 5% → US$ 200
  c.seqDia = 0; c.plDia = 0; c.plSemana = 0; c.plMes = -50; S.recentes = {};
  let a = autorizar(r, ordem({ valor: 500, stopPct: 5 }));
  assert.equal(a.ok, true); assert.ok(a.valor <= 200.01, `perda no stop limitada ao que sobra dos 6% (veio ${a.valor})`);
  assert.ok(a.ajustes.some(x => /6% do capital/.test(x)));
  c.plMes = -60; S.recentes = {};
  a = autorizar(r, ordem());
  assert.equal(a.ok, false); assert.match(a.motivos.join(' '), /regra dos 6% do mês/);
  c.plMes = 0; alterarControle('turbo', { estado: 'ativo' }, 'teste');
});
