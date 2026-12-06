// Testes da Central de Diagnóstico: estatística, diagnóstico individual, coletivo, mercado, auditoria técnica,
// recomendações (nunca aumentam risco), supervisor e a pausa por perdas seguidas. Dados sintéticos; sem internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-'));
process.env.SIMULAR = '1'; process.env.DADOS_DIR = tmp; process.env.ADMIN_TOKEN = 'teste';
const D = await import('../src/diagnostico.mjs');

const H = 3600e3, AGORA = Date.parse('2026-12-06T15:00:00Z');
// operação sintética com prontuário: res = resultado líquido; slip = custo de slippage
function op(i, res, x = {}) {
  const t = x.t ?? AGORA - (200 - i) * 20 * 60000, cap = 300, taxa = 0.001;
  const qtd = 1, saida = (res + cap) / (1 - taxa);
  return { id: `${x.robo || 'r1'}-${i}`, robo: x.robo || 'r1', robo_nome: x.nome || 'Robô', ativo: x.ativo || 'BTC', estrategia: x.estrategia || 'tendencia', versao: x.versao ?? 1,
    entrada_t: t - 10 * 60000, saida_t: t, capital: cap, qtd, saida_preco: saida, resultado: res, resultado_pct: res / cap, taxas: 0.6 + (x.slip ?? 0.3), duracao_s: x.dur ?? 600,
    motivo: res > 0 ? 'alvo' : 'stop', categoria: res > 0 ? null : 'custos de negociação', regime: x.regime || 'lateral|normal', importada: x.importada ? 1 : 0,
    dados: { custos: { taxaEntrada: 0.3, taxaSaida: 0.3, slippage: x.slip ?? 0.3 }, resultado: { pct: res / cap, movimentoPrecoPct: x.mov ?? (res / cap + 0.003) }, evolucao: { mfe: x.mfe ?? 0, mae: 0 }, entrada: { precoMercado: 100, precoExecutado: 100.05, slippagePct: 0.0005 } } };
}

test('estatística: chance de sequência de perdas bate com a contagem exata', () => {
  // n = 4, L = 2, q = 0,5: sequências com 2+ perdas seguidas = 8 de 16
  assert.ok(Math.abs(D.chanceSequencia(4, 2, 0.5) - 8 / 16) < 1e-12);
  assert.equal(D.chanceSequencia(10, 11, 0.5), 0);
  assert.ok(D.chanceSequencia(200, 5, 0.5) > 0.9, 'em 200 operações a 50%, 5 perdas seguidas é quase certo');
  assert.ok(D.chanceSequencia(50, 8, 0.3) < 0.01);
});

test('estatística: ponto de mudança acha uma piora plantada e não inventa piora em ruído', () => {
  let s = 1; const ale = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const piora = [...Array.from({ length: 60 }, () => 0.004 + ale() * 0.01), ...Array.from({ length: 40 }, () => -0.004 + ale() * 0.01)];
  const pm = D.pontoDeMudanca(piora);
  assert.ok(pm.p < 0.05, 'piora real detectada'); assert.ok(Math.abs(pm.k - 60) <= 6, 'perto do ponto verdadeiro');
  const ruido = Array.from({ length: 100 }, () => ale() * 0.01);
  assert.ok(D.pontoDeMudanca(ruido).p > 0.05, 'ruído puro não vira "piora significativa"');
  assert.equal(D.pontoDeMudanca([1, 2, 3]), null, 'amostra pequena: sem conclusão');
  const w = D.welch([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]); assert.ok(w.p < 0.01 && w.dif === 5);
});

test('diagnóstico individual: piora por custo é identificada com evidência e operações citadas', () => {
  // 80 operações boas e depois 40 perdas pequenas que seriam ganho sem o slippage
  const ops = [...Array.from({ length: 80 }, (_, i) => op(i, i % 3 ? 2 : -1.5, { importada: false })), ...Array.from({ length: 40 }, (_, i) => op(80 + i, i % 4 ? -0.2 : 0.5, { slip: 0.3, mov: 0.0005 }))];
  const detalhes = new Map(ops.map(o => [o.id, o]));
  const d = D.diagnosticarRobo({ id: 'r1', nome: 'Robô' }, { agora: AGORA, ops, detalhes, eventos: [], cfg: { taxa: 0.001, slippage: 0.0005, inicial: 1000 }, outros: {} });
  assert.equal(d.perguntas.length, 9, 'responde as 9 perguntas');
  for (const p of d.perguntas) { assert.ok(['fato', 'evidencia', 'hipotese', 'insuficiente'].includes(p.classe), p.id); assert.ok(p.texto.length > 20); }
  assert.equal(d.situacao, 'degradando');
  const ex = d.perguntas.find(p => p.id === 'execucao');
  assert.equal(ex.classe, 'evidencia'); assert.ok(ex.ops.length > 0, 'cita operações');
  assert.ok(ex.dados.viraria >= 20, 'conta as perdas que virariam ganho sem slippage');
  const quando = d.perguntas.find(p => p.id === 'quando'); assert.equal(quando.classe, 'evidencia'); assert.ok(Math.abs(quando.dados.k - 80) <= 8);
  const rec = D.recomendar(d, []);
  assert.ok(rec.length && rec.every(r => r.exigeAutorizacao || ['manter', 'coletar'].includes(r.opcao)));
  assert.ok(rec.some(r => r.opcao === 'revisar'), 'recomenda revisar parâmetros frente ao custo');
  for (const r of rec) { assert.ok(Object.keys(D.OPCOES).includes(r.opcao)); for (const k of ['problema', 'evidencia', 'causa', 'confianca', 'acao', 'riscos', 'validacao']) assert.ok(r[k], k); }
});

test('diagnóstico individual: sequência normal de perdas não é tratada como piora real', () => {
  let s = 3; const ale = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const ops = Array.from({ length: 120 }, (_, i) => op(i, ale() < 0.55 ? 1 : -1));
  const d = D.diagnosticarRobo({ id: 'r1', nome: 'Robô' }, { agora: AGORA, ops, detalhes: new Map(), eventos: [], cfg: { inicial: 1000 }, outros: {} });
  assert.notEqual(d.situacao, 'degradando');
  assert.notEqual(d.perguntas.find(p => p.id === 'significancia').classe, 'evidencia');
  const pouco = D.diagnosticarRobo({ id: 'x', nome: 'X' }, { agora: AGORA, ops: ops.slice(0, 4).map(o => ({ ...o, robo: 'x' })), detalhes: new Map(), eventos: [], cfg: {}, outros: {} });
  assert.equal(pouco.situacao, 'amostra-pequena');
  assert.equal(pouco.perguntas.find(p => p.id === 'quando').classe, 'insuficiente');
});

test('coletivo: falha generalizada e correlação entre robôs', () => {
  const ops = [], diags = [];
  for (const [k, id] of ['a', 'b', 'c', 'd'].entries()) {
    const l = [...Array.from({ length: 60 }, (_, i) => op(i, i % 3 ? 2 : -1, { robo: id })), ...Array.from({ length: 30 }, (_, i) => op(60 + i, -1 - (i % 2), { robo: id }))];
    ops.push(...l); diags.push(D.diagnosticarRobo({ id, nome: id.toUpperCase() }, { agora: AGORA, ops: l, detalhes: new Map(), eventos: [], cfg: { inicial: 1000 }, outros: {} }));
    void k;
  }
  const c = D.coletivo(diags, ops, { agora: AGORA, robos: diags.map(d => ({ id: d.id, estrategia: 'tendencia', estilo: 'x' })) });
  assert.ok(c.fracaoPiorou >= 0.75);
  assert.ok(c.conclusoes.some(x => /GENERALIZADA/.test(x.texto)));
  assert.ok(c.matriz.length > 0 && c.matriz.every(m => m.r >= -1 && m.r <= 1));
});

test('mercado: detecta aumento de volatilidade e não inventa volume', () => {
  let s = 5; const ale = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const v = []; let p = 100; const ini = AGORA - 72 * H;
  for (let t = ini; t < AGORA; t += 60000) { const vol = t >= AGORA - 24 * H ? 0.004 : 0.001; const o = p; p = p * (1 + ale() * vol); v.push({ t, o, a: Math.max(o, p) * 1.0002, b: Math.min(o, p) * 0.9998, c: p }); }
  const m = D.mercado({ BTC: v, ETH: v.slice(0, 50) }, { agora: AGORA });
  assert.equal(m.ativos.ETH.suficiente, false);
  assert.ok(m.mudancas.some(x => /BTC: volatilidade .* MAIOR/.test(x.texto)));
  assert.match(m.volume, /indisponível/);
});

test('auditoria técnica: duplicadas, resultado divergente, cotação parada, velas inconsistentes', () => {
  const a = op(1, 2), b = { ...op(2, 2), entrada_t: a.entrada_t, id: 'dup' }, c = { ...op(3, 5), resultado: 9 };
  const velas = { BTC: [{ t: AGORA - 120000, o: 10, a: 9, b: 8, c: 10 }, { t: AGORA - 120000, o: 10, a: 11, b: 9, c: 10 }] };
  const r = D.auditoriaTecnica({ agora: AGORA, velas, ultimoTick: { BTC: AGORA - 10 * 60000 }, ops: [a, b, c], detalhes: new Map([[c.id, c]]), eventos: [], cfg: { taxa: 0.001 } });
  const txt = r.achados.map(x => x.severidade + ' ' + x.descricao).join('\n');
  assert.match(txt, /Crítico Operação duplicada/);
  assert.match(txt, /Crítico Resultado registrado não bate/);
  assert.match(txt, /Crítico BTC: cotação parada/);
  assert.match(txt, /Crítico BTC: 1 velas com máxima/);
  assert.match(txt, /Importante BTC: 1 velas duplicadas/);
  assert.ok(r.achados.every(x => ['Informativo', 'Atenção', 'Importante', 'Crítico'].includes(x.severidade) && x.descricao && x.evidencia && x.t));
  // reinício sem desligamento limpo
  const ev = [{ t: AGORA - 5 * H, tipo: 'servidor-iniciado' }, { t: AGORA - 2 * H, tipo: 'servidor-iniciado' }];
  assert.ok(D.auditoriaTecnica({ agora: AGORA, eventos: ev }).achados.some(x => /sem desligamento limpo/.test(x.descricao)));
});

test('supervisor: distingue fato, evidência, hipótese e insuficiente; nunca sugere aumentar risco', () => {
  const diag = { id: 'r1', nome: 'R', situacao: 'degradando', metricas: { total: { n: 15 } }, perguntas: [{ id: 'mercado', classe: 'evidencia', texto: 'x positivo, então o regime sozinho não explica' }, { id: 'significancia', classe: 'evidencia', texto: '' }, { id: 'execucao', classe: 'fato' }] };
  const notas = D.supervisionar({ diags: [diag], col: { fracaoPiorou: 0.8 }, merc: { mudancas: [{ texto: 'Nenhuma mudança forte' }] }, aud: { achados: [{ nivel: 3, descricao: 'x' }] } });
  const classes = new Set(notas.map(n => n.classe));
  for (const c of ['fato', 'hipotese', 'insuficiente']) assert.ok(classes.has(c), c);
  assert.ok(notas.some(n => n.questiona === 'condição de mercado'));
  assert.ok(notas.some(n => /sem martingale/.test(n.texto)));
  assert.ok(!JSON.stringify(notas).match(/aumentar (o )?(risco|lote|tamanho)/i));
});

test('proteção: perdas seguidas pausam o robô e só a administração reativa', async () => {
  const est = await import('../src/estado.mjs');
  const livro = await import('../src/livro.mjs');
  await livro.abrirLivro(path.join(tmp, 'livro-teste.db'));
  await est.carregar();
  const risco = await import('../src/risco.mjs');
  const S = est.S, r = S.robos[0];
  S.risco.perdasSeguidasMax = 3;
  for (let i = 0; i < 3; i++) risco.registrarFechamento(r, -1);
  assert.equal(S.controle[r.id].estado, 'pausado');
  assert.match(S.controle[r.id].motivoPausa, /perdas seguidas/);
  assert.ok(S.alertas.some(a => /perdas seguidas/.test(a.texto)), 'gera alerta para a administração');
  assert.equal(risco.estadoDe(r.id), 'pausado', 'não volta sozinho');
  const ord = risco.autorizar(r, { moeda: 'BTC', valor: 100, stopPct: 1, alvoPct: 1, familia: r.genoma.estrategia, regime: {} });
  assert.equal(ord.ok, false, 'novas entradas bloqueadas');
  risco.alterarControle(r.id, { estado: 'ativo' }, 'teste');
  assert.equal(S.controle[r.id].estado, 'ativo'); assert.equal(risco.contaDe(r.id).seqPerdas, 0);
  // recomendações e restauração não existem sem autorização: a restauração exige motivo e versão registrada
  const cd = await import('../src/central-diagnostico.mjs');
  assert.throws(() => cd.acoesDiagnostico('/api/admin/diagnostico/restaurar', { robo: r.id, versao: 0, motivo: 'teste de restauração' }, 'teste'), /confirmação/);
  assert.throws(() => cd.restaurarVersao(r.id, r.versao, 'motivo qualquer', 'teste'), /versão atual/);
  // diagnóstico completo roda com o livro vazio sem inventar números
  const d = cd.diagnosticoCompleto();
  assert.equal(d.visao.operacoes, 0); assert.ok(d.robos.every(x => x.situacao === 'sem-dados'));
  livro.fecharLivro();
});
