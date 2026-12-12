// Inteligência de 6 meses: pernas de alta e queda, relatório da moeda, efeito das notícias e fatores sem olhar o futuro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'intel-'));
process.env.SIMULAR = '1'; process.env.DADOS_DIR = tmp; process.env.ADMIN_TOKEN = 'teste';
const livro = await import('../src/livro.mjs');
const est = await import('../src/estado.mjs');
const I = await import('../src/inteligencia.mjs');
const { caracteristicas, CARACTERISTICAS, Indicadores } = await import('../src/indicadores.mjs');
await livro.abrirLivro(path.join(tmp, 'intel.db'));
await est.carregar();
const S = est.S, H = 3600e3;

const serie = (precos, t0 = Date.parse('2026-06-01T00:00:00Z')) => precos.map((c, i) => ({ t: t0 + i * H, o: c, a: c, b: c, c }));

test('zigue-zague acha a alta de 10% e a queda de 20%', () => {
  const p = []; for (let i = 0; i <= 10; i++) p.push(100 + i); for (let i = 1; i <= 22; i++) p.push(110 - i); for (let i = 1; i <= 5; i++) p.push(88 + i);
  const { pernas, atual } = I.zigzag(serie(p), 0.03);
  assert.equal(pernas[0].tipo, 'alta'); assert.ok(Math.abs(pernas[0].pct - 0.10) < 1e-9);
  assert.equal(pernas[1].tipo, 'queda'); assert.ok(Math.abs(pernas[1].pct - (88 / 110 - 1)) < 1e-9);
  assert.equal(atual.tipo, 'alta');
});

test('velas de 1 h ficam no livro e voltam em ordem', () => {
  const v = serie([1, 2, 3]); assert.equal(livro.gravarVelasHora('BTC', v), 3); assert.equal(livro.gravarVelasHora('BTC', v), 0);
  assert.deepEqual(livro.lerVelasHora('BTC').map(x => x.c), [1, 2, 3]);
});

test('relatório do semestre: frases, horário com padrão forte e quem puxa quem', () => {
  // Semente e início fixos. A ordem cronológica não define a força do sinal.
  let seed=20261212;
  const ruido=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const n = 24 * 120, t0 = Date.UTC(2026,5,1), A = [], B = []; let a = 100, b = 50, ra = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.floor((t0 + i * H) / H) * H, h = new Date(t).getUTCHours();
    const rb = 0.6 * ra + (ruido() - 0.5) * 0.004;                 // B segue A com 1 h de atraso
    ra = (ruido() - 0.5) * 0.01 + (h === 14 ? 0.004 : 0);           // A sobe às 14h UTC
    a *= 1 + ra; b *= 1 + rb; A.push({ t, o: a, a, b: a, c: a }); B.push({ t, o: b, a: b, b, c: b });
  }
  const r = I.estudarMoeda('ETH', { BTC: A, ETH: B }, []);
  assert.ok(r.frases.length >= 5);
  assert.equal(r.lideres[0].m, 'BTC'); assert.ok(r.lideres[0].corr > 0);
  const rA = I.estudarMoeda('BTC', { BTC: A, ETH: B }, []);
  const pico=[...rA.horas].sort((a,b)=>b.t-a.t)[0];
  assert.equal(pico.h,14);
  assert.ok(pico.t>=3);
  assert.ok(rA.frases.some(f => f.includes('11h (Brasília)')));
});

test('notícia: mede o que cada moeda fez 1 h e 4 h depois e grava no livro', () => {
  const agora = Date.now(), t = agora - 5 * H;
  for (const m of ['BTC', 'ETH']) { S.velas[m] = []; for (let k = 0; k <= 300; k++) { const c = 100 * (1 + (m === 'BTC' ? 0.0001 : -0.0001) * k); S.velas[m].push({ t: Math.floor(t / 60000) * 60000 + k * 60000, o: c, a: c, b: c, c }); } }
  S.noticias = [{ titulo: 'Bitcoin surges', t: new Date(t).toISOString(), fonte: 'teste', temas: ['BTC'], nota: 0.8 }];
  assert.equal(I.medirNoticias(agora), 1); assert.equal(I.medirNoticias(agora), 0);
  const e = livro.eventosEntre({ tipos: ['noticia-efeito'] }).at(-1);
  assert.ok(e.dados.ret.BTC[1] > 0.02 && e.dados.ret.ETH[1] < 0);
});

test('cérebro ganhou 3 fatores; vela sem inteligência conta 0 e não entra no arquivo de estado', () => {
  assert.deepEqual(CARACTERISTICAS.slice(-3).map(c => c.id), ['saz', 'faixa', 'lider']);
  const v = serie(Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i / 9)));
  const x = caracteristicas(new Indicadores(v), 299); assert.equal(x.length, CARACTERISTICAS.length); assert.deepEqual(x.slice(-3), [0, 0, 0]);
  Object.defineProperty(v[299], 'z', { value: [0.5, -1, 0.2], enumerable: false, writable: true });
  assert.deepEqual(caracteristicas(new Indicadores(v), 299).slice(-3), [0.5, -1, 0.2]);
  assert.ok(!JSON.stringify(v[299]).includes('"z"'));
});

test('ciclo completo no modo simulado: estuda as 6 moedas e marca as velas', async () => {
  for (const m of ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB']) { S.velas[m] = serie(Array.from({ length: 400 }, () => 100), Date.now() - 400 * 60000).map((x, i) => ({ ...x, t: Math.floor(Date.now() / 60000) * 60000 - (400 - i) * 60000 })); }
  await I.estudarSemestre();
  const r = I.resumoInteligencia();
  assert.equal(Object.keys(r.moedas).length, 6);
  assert.ok(S.velas.BTC.at(-1).z?.length === 3);
  assert.ok(livro.eventosEntre({ tipos: ['estudo-mercado'] }).length >= 6);
});

test('teste de 6 meses entra na nota do estudo quando há velas de 1 h', async () => {
  const estrat = await import('../src/estrategias.mjs');
  const { avaliar } = await import('../src/estudo.mjs');
  const { indicadoresHora } = await import('../src/inteligencia.mjs');
  const { Indicadores } = await import('../src/indicadores.mjs');
  assert.equal(indicadoresHora('ZZZ'), null);           // moeda sem semestre: sem teste longo
  assert.ok(indicadoresHora('BTC'));                    // BTC foi preenchido no ciclo simulado anterior
  const v = []; let c = 100; for (let i = 0; i < 2000; i++) { c *= 1 + (Math.sin(i / 40) * 0.001 + 0.00005); v.push({ t: Date.now() - (2000 - i) * 60000, o: c, a: c * 1.001, b: c * 0.999, c, hu: 0 }); }
  const lim = { familias: ['tendencia'], moedas: ['BTC'], jan: [3, 1440], alvo: [0.2, 5], stop: [0.2, 5], tamanho: [5, 50], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4], trail: [0, 3] };
  const g = estrat.normalizar({ moeda: 'BTC', estrategia: 'tendencia', p: { janela: 30, gatilho: 0.3 }, alvo: 1, stop: 1, tamanho: 20, noticias: 0, veto: -1, pausa: 0, confianca: 0, atr: 0, rr: 2, trail: 0 }, lim);
  const a = avaliar(g, new Indicadores(v));
  assert.ok(typeof a.ret6m === 'number' && a.trades6m > 0);   // teste de 6 meses rodou
  assert.ok(typeof a.notaBase === 'number');                  // a nota-base continua separada
  assert.ok(Math.abs(a.nota - (a.notaBase + a.bonus6m)) < 1e-9);
});
