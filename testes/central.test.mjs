// Testes automáticos: node --test testes/
// Cobrem cálculos financeiros, livro imutável (SQLite), filtros e paginação, motor de risco e análise de erros.
// Rodam com dados sintéticos num diretório temporário; nenhuma ordem real, nenhum acesso à internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'central-'));
process.env.SIMULAR = '1'; process.env.DADOS_DIR = tmp; process.env.ADMIN_TOKEN = 'teste';

const { resumir, wilson, curva, notaConsistencia, porPeriodo, calibracao, histograma } = await import('../src/metricas.mjs');
const livro = await import('../src/livro.mjs');
const { classificar, analisar, padroesDeErro, regimesRuins } = await import('../src/analise.mjs');

const op = (i, res, extra = {}) => ({ id: 'op' + i, modo: 'simulacao', robo: extra.robo || 'turbo', robo_nome: extra.nome || 'Léo', sala: extra.sala ?? 1, ativo: extra.ativo || 'BTC', par: 'BTC/USDT', direcao: 'COMPRA',
  estrategia: extra.estrategia || 'tendencia', versao: 1, entrada_t: 1e12 + i * 1000, entrada_preco: 100, saida_t: 1e12 + i * 1000 + 500, saida_preco: 100 + res, qtd: 1, capital: 100,
  resultado: res, resultado_pct: res / 100, taxas: 0.2, duracao_s: 60, motivo: res > 0 ? 'alvo' : 'stop', categoria: res > 0 ? null : 'mercado lateral', regime: extra.regime || 'lateral', dados: { x: i } });

test('métricas: acerto, profit factor, expectativa e drawdown', () => {
  const ops = [10, -5, 20, -10, 5].map((r, i) => op(i, r));
  const m = resumir(ops, 1000);
  assert.equal(m.n, 5); assert.equal(m.vencedoras, 3); assert.equal(m.perdedoras, 2);
  assert.equal(m.lucro, 35); assert.equal(m.prejuizo, 15); assert.equal(m.liquido, 20);
  assert.ok(Math.abs(m.profitFactor - 35 / 15) < 1e-9);
  assert.equal(m.expectativa, 4);
  // curva: 1010, 1005, 1025, 1015, 1020 -> maior queda: 1025 -> 1015 = 10
  assert.equal(m.ddMaxUsd, 10); assert.ok(Math.abs(m.ddMax - 10 / 1025) < 1e-9);
  assert.equal(m.perdasSeguidas, 1);
  assert.equal(m.sharpe, null, 'Sharpe não aparece com menos de 30 operações');
  assert.equal(m.amostraOk, false);
});

test('métricas: Wilson, ranking não premia lucro pontual', () => {
  const [a, b] = wilson(9, 10); assert.ok(a > 0.55 && a < 0.6 && b > 0.98);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  const sorte = resumir([op(1, 500), ...Array.from({ length: 11 }, (_, i) => op(i + 2, -10))], 1000);
  const consistente = resumir(Array.from({ length: 12 }, (_, i) => op(i, i % 4 === 0 ? -2 : 3)), 1000);
  assert.ok(sorte.liquido > consistente.liquido, 'o sortudo lucrou mais');
  assert.ok(notaConsistencia(consistente) > notaConsistencia(sorte), 'mas o consistente fica na frente');
  assert.equal(notaConsistencia(resumir([op(1, 50)], 1000)), null, 'sem amostra mínima: fora do ranking');
});

test('métricas: períodos, calibração e histograma', () => {
  const ops = [op(1, 2), op(2, -1)];
  const d = porPeriodo(ops, 'dia'); assert.equal(d.length, 1); assert.equal(d[0].resultado, 1); assert.equal(d[0].n, 2);
  assert.match(porPeriodo(ops, 'semana')[0].periodo, /^\d{4}-S\d{2}$/);
  const c = calibracao([{ chance: 0.65, y: 1 }, { chance: 0.62, y: 0 }, { chance: null, y: 1 }]);
  assert.equal(c.n, 2); assert.equal(c.faixas[3].n, 2); assert.equal(c.faixas[3].real, 0.5);
  assert.equal(histograma(ops).reduce((s, x) => s + x.n, 0), 2);
  assert.equal(curva([], 100).ddMax, 0);
});

test('livro: grava, é idempotente e imutável', async () => {
  await livro.abrirLivro(path.join(tmp, 'teste.db'));
  assert.equal(livro.motorLivro(), 'sqlite');
  assert.equal(livro.registrarOperacao(op(1, 5)), true);
  assert.equal(livro.registrarOperacao(op(1, 999)), false, 'mesma operação não entra duas vezes');
  assert.equal(livro.obterOperacao('op1').resultado, 5, 'o registro original não muda');
  livro.registrarEvento('teste', { op: 'op1', resumo: 'evento ligado' });
  const o = livro.obterOperacao('op1'); assert.equal(o.eventos.length, 1); assert.deepEqual(o.dados, { x: 1 });
  // tentar alterar ou apagar direto no banco é recusado pelos gatilhos
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(tmp, 'teste.db'));
  assert.throws(() => db.exec("UPDATE operacoes SET resultado = 1000 WHERE id = 'op1'"), /imutável/);
  assert.throws(() => db.exec("DELETE FROM operacoes"), /imutável/);
  assert.throws(() => db.exec("DELETE FROM eventos"), /imutável/);
  db.close();
});

test('livro: filtros, ordenação e paginação no servidor', () => {
  for (let i = 2; i <= 130; i++) livro.registrarOperacao(op(i, i % 3 === 0 ? -(i % 7) - 1 : i % 11 + 1, i % 2 ? { robo: 'zen', nome: 'Manel', ativo: 'ETH', sala: 2, estrategia: 'rsi' } : {}));
  const t = livro.consultarOperacoes({ por: 50 }); assert.equal(t.total, 130); assert.equal(t.itens.length, 50); assert.equal(t.paginas, 3);
  const p3 = livro.consultarOperacoes({ por: 50, pagina: 3 }); assert.equal(p3.itens.length, 30);
  assert.ok(t.itens[0].saida_t >= t.itens[1].saida_t, 'padrão: mais recentes primeiro');
  const zen = livro.consultarOperacoes({ robo: 'zen', por: 200 }); assert.ok(zen.itens.every(o => o.robo === 'zen' && o.ativo === 'ETH'));
  const neg = livro.consultarOperacoes({ resultado: 'neg', por: 200 }); assert.ok(neg.itens.length && neg.itens.every(o => o.resultado <= 0));
  const ord = livro.consultarOperacoes({ ordem: 'resultado', dir: 'asc', por: 200 }).itens; assert.ok(ord.every((o, i) => !i || ord[i - 1].resultado <= o.resultado));
  assert.equal(livro.consultarOperacoes({ q: 'manel', por: 200 }).total, zen.total, 'busca pelo nome do robô');
  assert.equal(livro.consultarOperacoes({ sala: 2, ativo: 'ETH', estrategia: 'rsi', por: 1 }).total, zen.total);
  const dentro = livro.consultarOperacoes({ de: 1e12 + 10 * 1000, ate: 1e12 + 20 * 1000 }).total; assert.equal(dentro, 10);
  assert.equal([...livro.iterarOperacoes({})].length, 130, 'exportação percorre tudo');
  assert.equal(livro.consultarOperacoes({ por: 99999 }).por, 200, 'página limitada a 200');
});

test('análise: classifica o erro pelo que foi medido', () => {
  const g = { alvo: 1, stop: 0.5, trail: 0 };
  const base = { familia: 'donchian', motivo: 'stop', genoma: g, resultadoPct: -0.006, movimentoPct: -0.005, custoPct: 0.001, mfe: 0.0005, mae: 0.006, duracaoS: 600, regimeEntrada: { tendencia: 'alta' }, regimeSaida: { tendencia: 'alta' }, indEntrada: {}, indSaida: {} };
  assert.equal(classificar(base).principal, 'falso rompimento');
  assert.equal(classificar({ ...base, familia: 'tendencia', regimeEntrada: { tendencia: 'lateral' } }).principal, 'mercado lateral');
  assert.equal(classificar({ ...base, familia: 'tendencia', resultadoPct: -0.001, movimentoPct: 0.001 }).principal, 'custos de negociação');
  assert.equal(classificar({ ...base, familia: 'tendencia', movimentoPct: -0.009 }).principal, 'slippage / execução');
  assert.ok(classificar({ ...base, familia: 'tendencia', mfe: 0.008, duracaoS: 4000 }).categorias.includes('stop mal dimensionado'));
  assert.equal(classificar({ ...base, familia: 'rsi', mfe: 0, duracaoS: 4000 }).principal, 'entrada antecipada');
  assert.equal(classificar({ ...base, familia: 'tendencia', mfe: 0.003, duracaoS: 4000 }).principal, 'oscilação normal (sem causa clara)');
  const pos = analisar({ ...base, resultadoPct: 0.01, motivo: 'alvo', estrategiaNome: 'Donchian', contribuicoes: [{ nome: 'tendência', v: 0.3 }] });
  assert.equal(pos.tipo, 'positiva'); assert.match(pos.consistente, /^Sim/);
  assert.equal(analisar(base).tipo, 'negativa');
});

test('análise: não declara padrão com poucas perdas e filtro de regime exige evidência', () => {
  const perdas = n => Array.from({ length: n }, (_, i) => ({ categoria: 'mercado lateral', dados: { analise: { categorias: ['mercado lateral'] } }, i }));
  assert.equal(padroesDeErro(perdas(5)).recorrentes.length, 0, '5 perdas não bastam');
  assert.equal(padroesDeErro(perdas(10)).recorrentes[0].categoria, 'mercado lateral');
  const poucas = Array.from({ length: 8 }, () => ({ regime: 'lateral', resultado_pct: -0.01 }));
  assert.equal(regimesRuins(poucas).length, 0, 'menos de 12 operações: não evita');
  const muitas = Array.from({ length: 20 }, (_, i) => ({ regime: 'lateral', resultado_pct: i % 5 === 0 ? 0.004 : -0.006 }));
  assert.equal(regimesRuins(muitas)[0].regime, 'lateral');
  const misto = Array.from({ length: 20 }, (_, i) => ({ regime: 'alta', resultado_pct: i % 2 ? 0.005 : -0.0051 }));
  assert.equal(regimesRuins(misto).length, 0, 'resultado inconclusivo: não evita');
});

test('risco: bloqueia, reduz e respeita a emergência', async () => {
  const est = await import('../src/estado.mjs');
  livro.fecharLivro(); await livro.abrirLivro(path.join(tmp, 'risco.db'));
  await est.carregar(); const S = est.S;
  const { autorizar, alterarControle, alterarRisco, emergencia, limitesAutorizados } = await import('../src/risco.mjs');
  const { P } = await import('../src/mercado.mjs');
  for (const m of Object.keys(P)) P[m] = 100;
  const r = S.robos.find(x => x.id === 'turbo'); r.caixa = 1000; r.qtd = 0;
  const ordem = (x = {}) => ({ moeda: 'BTC', valor: 300, preco: 100, stopPct: 1, alvoPct: 2, familia: 'tendencia', regime: { liquidez: 'normal', anormal: false }, ...x });
  let a = autorizar(r, ordem()); assert.equal(a.ok, true); assert.equal(a.valor, 300);
  S.recentes = {};
  a = autorizar(r, ordem({ stopPct: 5 })); assert.equal(a.ok, true); assert.equal(a.valor, 300, 'stop 5%: perda 15 = 1,5% de 1000, cabe');
  S.recentes = {};
  a = autorizar(r, ordem({ stopPct: 6 })); assert.ok(a.valor < 300 && a.ajustes.length, 'stop 6% reduz o tamanho');
  S.recentes = {};
  assert.equal(autorizar(r, ordem({ stopPct: 0 })).ok, false, 'sem stop: bloqueia');
  assert.equal(autorizar(r, ordem({ regime: { anormal: true } })).ok, false, 'condição anormal: bloqueia');
  assert.equal(autorizar(r, ordem()).ok, true); assert.equal(autorizar(r, ordem()).ok, false, 'duplicada no mesmo minuto: bloqueia');
  S.recentes = {};
  alterarControle('turbo', { moedas: ['BTC'] }, 'teste');
  emergencia(true, 'teste'); assert.match(autorizar(r, ordem()).motivos[0], /emergência/); emergencia(false, 'teste');
  alterarControle('turbo', { estado: 'observacao' }, 'teste'); assert.equal(autorizar(r, ordem()).ok, false); alterarControle('turbo', { estado: 'ativo' }, 'teste');
  alterarControle('turbo', { familias: ['donchian'] }, 'teste'); assert.equal(autorizar(r, ordem()).ok, false, 'estratégia não autorizada');
  assert.deepEqual(limitesAutorizados('turbo', { moedas: ['BTC'], familias: ['tendencia', 'donchian'] }).familias, ['donchian'], 'o estudo só cria regras autorizadas');
  alterarControle('turbo', { familias: null, maxOpsDia: 1 }, 'teste');
  S.contas.turbo.opsDia = 1; assert.match(autorizar(r, ordem()).motivos[0], /operações no dia/); S.contas.turbo.opsDia = 0; alterarControle('turbo', { maxOpsDia: null }, 'teste');
  S.contas.turbo.plDia = -40; assert.equal(autorizar(r, ordem()).ok, false, 'perda diária de 4% passa o limite de 3%'); S.contas.turbo.plDia = 0;
  alterarControle('turbo', { pausarMin: 1 }, 'teste'); assert.equal(autorizar(r, ordem()).ok, false); S.controle.turbo.pausaAte = Date.now() - 1;
  S.recentes = {}; assert.equal(autorizar(r, ordem()).ok, true, 'pausa temporária expira sozinha');
  assert.throws(() => alterarRisco({ inventado: 1 }, 'teste'), /desconhecido/);
  assert.equal(alterarRisco({ perdaPorOpPct: 999 }, 'teste').perdaPorOpPct, 10, 'valores fora da faixa são limitados');
  const audit = livro.consultarEventos({ robo: 'turbo', tipo: 'controle' }); assert.ok(audit.total >= 5, 'cada alteração foi auditada');
});

test.after(() => { livro.fecharLivro(); fs.rmSync(tmp, { recursive: true, force: true }); });
