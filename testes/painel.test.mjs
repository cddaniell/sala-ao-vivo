// Testes do painel operacional: pausa por notícia (sala inteira), liberação pela administração,
// pior queda, resultados por período lidos do livro e etapas do robô. Dados sintéticos, sem internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'painel-'));
process.env.SIMULAR = '1'; process.env.DADOS_DIR = tmp; process.env.ADMIN_TOKEN = 'teste';
delete process.env.PAUSA_NOTICIA;

const livro = await import('../src/livro.mjs');
const est = await import('../src/estado.mjs');
const { estadoPausa, pausadoPorNoticia, liberarPausa, vigiarPausa } = await import('../src/pausa.mjs');
const { piorQueda, resultadosPorRobo, etapaDe } = await import('../src/painel.mjs');

await livro.abrirLivro(path.join(tmp, 'painel.db'));
await est.carregar();
const S = est.S;

const T0 = Date.parse('2026-12-09T15:30:00Z');   // horário do evento
const cal = (...evs) => { S.calendario = evs; S.calendarioT = T0 - 5 * 60000; };
const ev = (pais, impacto, t = T0, titulo = 'Payroll') => ({ titulo, pais, impacto, t: new Date(t).toISOString() });

test('pausa ativa dentro da janela de evento alto dos EUA (10 min antes até 20 min depois)', () => {
  cal(ev('USD', 'alto'));
  const a = estadoPausa(T0 - 5 * 60000);
  assert.equal(a.ativa, true); assert.equal(a.evento.titulo, 'Payroll'); assert.equal(a.ate, T0 + 20 * 60000);
  assert.ok(a.mercados.includes('BTC') && a.mercados.includes('XAU'));
  assert.ok(pausadoPorNoticia('ETH', T0, estadoPausa(T0)));
  assert.equal(estadoPausa(T0 - 11 * 60000).ativa, false);
  assert.equal(estadoPausa(T0 + 20 * 60000).ativa, false);
});

test('evento alto de outro país não pausa (só vira atenção); impacto médio dos EUA não pausa', () => {
  cal(ev('EUR', 'alto'), ev('USD', 'médio'));
  const a = estadoPausa(T0);
  assert.equal(a.ativa, false); assert.equal(a.atencao.pais, 'EUR');
});

test('próxima pausa em minutos e PAUSA_NOTICIA=0 desliga', () => {
  cal(ev('USD', 'alto'));
  const a = estadoPausa(T0 - 70 * 60000);
  assert.equal(a.ativa, false); assert.equal(a.proxima.emMin, 60);
  process.env.PAUSA_NOTICIA = '0';
  try { const b = estadoPausa(T0); assert.equal(b.ligada, false); assert.equal(b.ativa, false); assert.equal(pausadoPorNoticia('BTC', T0, b), null); }
  finally { delete process.env.PAUSA_NOTICIA; }
});

test('calendário vazio ou velho: nunca pausa às cegas', () => {
  S.calendario = []; S.calendarioT = T0;
  assert.equal(estadoPausa(T0).calendario.ok, false); assert.equal(estadoPausa(T0).ativa, false);
  S.calendario = [ev('USD', 'alto')]; S.calendarioT = T0 - 27 * 3600e3;
  const v = estadoPausa(T0); assert.equal(v.calendario.ok, false); assert.equal(v.ativa, false);
});

test('liberação exige motivo, vale só até o fim da pausa e pode ser desfeita; tudo no livro', () => {
  cal(ev('USD', 'alto'));
  assert.throws(() => liberarPausa(true, 'administração', '', T0), /motivo/);
  assert.throws(() => liberarPausa(true, 'administração', 'motivo qualquer', T0 - 60 * 60000), /não há pausa/);
  const a = liberarPausa(true, 'administração', 'teste manual da liberação', T0);
  assert.ok(a.liberada); assert.equal(pausadoPorNoticia('BTC', T0, a), null);
  assert.equal(estadoPausa(T0 + 25 * 60000).liberada, null);           // acabou a pausa, acabou a liberação
  const b = liberarPausa(false, 'administração', '', T0);
  assert.equal(b.liberada, null); assert.ok(pausadoPorNoticia('BTC', T0, b));
  const tipos = livro.consultarEventos({ por: 50 }).itens.map(e => e.tipo);
  assert.ok(tipos.includes('pausa-noticia-liberada') && tipos.includes('pausa-noticia-reativada'));
});

test('vigiarPausa registra início e fim uma vez cada', () => {
  cal(ev('USD', 'alto', T0, 'CPI'));
  S.pausaVigia = null;
  vigiarPausa(T0); vigiarPausa(T0 + 1000); vigiarPausa(T0 + 30 * 60000);
  const evs = livro.consultarEventos({ por: 200 }).itens;
  assert.equal(evs.filter(e => e.tipo === 'pausa-noticia' && e.resumo.includes('CPI')).length, 1);
  assert.equal(evs.filter(e => e.tipo === 'pausa-noticia-fim' && e.resumo.includes('CPI')).length, 1);
});

test('pior queda do resultado acumulado', () => {
  assert.equal(piorQueda([5, -3, -4, 2, -6]), 11);
  assert.equal(piorQueda([]), 0);
  assert.equal(piorQueda([1, 2, 3]), 0);
  assert.equal(piorQueda([-2, -3]), 5);
});

test('resultados por período vêm do livro e ignoram operações importadas', () => {
  const agora = Date.now(), base = { modo: 'simulacao', robo: 'turbo', robo_nome: 'Léo', sala: 1, ativo: 'BTC', estrategia: 'tendencia', versao: 1, capital: 100, taxas: 0.2, motivo: 'alvo', categoria: 'acerto' };
  const ops = [[agora - 60000, 4], [agora - 3 * 864e5, -2], [agora - 20 * 864e5, 10], [agora - 40 * 864e5, 99]];
  ops.forEach(([t, v], i) => livro.registrarOperacao({ ...base, id: 'p' + i, entrada_t: t - 60000, saida_t: t, resultado: v, resultado_pct: v / 100, duracao_s: 60 }));
  livro.registrarOperacao({ ...base, id: 'imp', entrada_t: agora - 120000, saida_t: agora - 60000, resultado: 500, resultado_pct: 5, duracao_s: 60, importada: 1 });
  const r = resultadosPorRobo(agora, true).turbo;
  assert.equal(r.semana, 2); assert.equal(r.mes, 12); assert.equal(r.n30, 3);
  assert.ok(Math.abs(r.acerto30 - 2 / 3) < 1e-9);
  assert.equal(r.piorQueda30, 2);
});

test('etapas do robô', () => {
  const av = m => ({ motivos: m });
  assert.equal(etapaDe({ titular: false, av: null, controle: null, vagas: 10 }), 'laboratorio');
  assert.equal(etapaDe({ titular: false, av: av(['ainda sem estudo da versão atual']), vagas: 10 }), 'laboratorio');
  assert.equal(etapaDe({ titular: false, av: av(['backtest: só 9 operações']), vagas: 10 }), 'laboratorio');
  assert.equal(etapaDe({ titular: false, av: av(['ao vivo: só 3 operações na versão 2 (mínimo 10)']), vagas: 10 }), 'reserva');
  assert.equal(etapaDe({ titular: true, av: av([]), vagas: 10 }), 'titular');
  assert.equal(etapaDe({ titular: true, av: av([]), controle: { estado: 'observacao' }, vagas: 10 }), 'observacao');
  assert.equal(etapaDe({ titular: false, controle: { estado: 'pausado' }, vagas: 10 }), 'pausado');
  assert.equal(etapaDe({ titular: false, controle: { estado: 'desativado' }, vagas: 10 }), 'desativado');
  assert.equal(etapaDe({ titular: false, av: av(['backtest: x']), vagas: 0 }), 'titular');
});

test('etapa provisório: vem antes de titular, mas não passa por cima de pausa/observação', () => {
  assert.equal(etapaDe({ titular: true, provisorio: true, av: null, vagas: 10 }), 'provisorio');
  assert.equal(etapaDe({ titular: true, provisorio: true, controle: { estado: 'observacao' }, vagas: 10 }), 'observacao');
});

test('escalação: ninguém no rigor → os melhores do treino (3+ ops, resultado positivo em 7 dias) viram provisórios', async () => {
  const { escalar, treinoDe, ehTitular, ehProvisorio } = await import('../src/escalacao.mjs');
  const agora = Date.now(), [a, b, c] = S.robos;
  for (const r of S.robos) treinoDe(r.id).ops = [];
  treinoDe(a.id).ops = [0.01, 0.02, -0.005].map((pct, i) => ({ pct, t: agora - i * 3600e3, versao: a.versao }));
  treinoDe(b.id).ops = [0.01, -0.03, -0.01].map((pct, i) => ({ pct, t: agora - i * 3600e3, versao: b.versao }));   // negativo: fica fora
  treinoDe(c.id).ops = [0.05, 0.01].map((pct, i) => ({ pct, t: agora - i * 3600e3, versao: c.versao }));             // só 2 ops: fica fora
  const e = escalar(true);
  assert.deepEqual(e.provisorios, [a.id]);
  assert.ok(ehTitular(a.id) && ehProvisorio(a.id));
  assert.ok(!ehTitular(b.id) && !ehTitular(c.id));
});

test('escalação: robô com backtest de 6 meses positivo vira provisório mesmo sem operações recentes', async () => {
  const { escalar, treinoDe, ehProvisorio } = await import('../src/escalacao.mjs');
  const [a, b, c] = S.robos;
  S.controle = {};
  for (const r of S.robos) { treinoDe(r.id).ops = []; delete r.notaEstudo; }
  // c não tem ops recentes, mas tem backtest de 6 meses forte → entra pelo novo caminho
  c.notaEstudo = { ret6m: 0.1, trades6m: 25, acerto6m: 0.45, aprovada: false };
  // b tem backtest positivo mas poucos trades → não entra
  b.notaEstudo = { ret6m: 0.2, trades6m: 5, acerto6m: 0.5, aprovada: false };
  const e = escalar(true);
  assert.ok(e.provisorios.includes(c.id) && ehProvisorio(c.id));
  assert.ok(!e.provisorios.includes(b.id));
  delete c.notaEstudo; delete b.notaEstudo;
});
