// Central Ultra Max: painéis administrativos, operacionais e analíticos sobre o livro de registros.
// Tudo que aparece aqui vem da API (/api/central/*), que lê o livro imutável e o estado vivo.
// Sem dados, a tela diz que ainda não há dados. Ações exigem o token de administração.
import { linha, barras, vazio, SERIES } from './graficos.js';

const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const usd = (n, d = 2) => n == null ? '—' : 'US$ ' + (+n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sgn = n => n == null ? '—' : (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + usd(Math.abs(n));
const pct = (n, d = 2) => n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n * 100).toFixed(d).replace('.', ',') + '%';
const pc = (n, d = 1) => n == null ? '—' : (n * 100).toFixed(d).replace('.', ',') + '%';
const num = (n, d = 2) => n == null || !isFinite(n) ? (n === 'inf' ? '∞' : '—') : (+n).toFixed(d).replace('.', ',');
const cls = n => n > 0.005 ? 'up' : n < -0.005 ? 'dn' : '';
const dataHora = t => t ? new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const dur = s => s == null ? '—' : s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${(s / 3600).toFixed(1).replace('.', ',')} h` : `${(s / 86400).toFixed(1).replace('.', ',')} d`;
const preco = v => v == null ? '—' : v >= 100 ? usd(v) : v >= 1 ? usd(v, 3) : usd(v, 5);
const pf = v => v === 'inf' ? '∞' : num(v, 2);
const NOME_EST = { ativo: 'Ativo', pausado: 'Pausado', desativado: 'Desativado', observacao: 'Observação' };
const ATIVOS = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', DOGE: 'Dogecoin', BNB: 'BNB', XAU: 'Ouro (PAXG)' };
let SIS = null, periodo = 'tudo';
const token = () => localStorage.getItem('centralToken') || '';

/* ---------- comunicação ---------- */
async function api(caminho) {
  const r = await fetch('/api/central/' + caminho, { cache: 'no-store' });
  const d = await r.json(); if (!r.ok) throw new Error(d.erro || r.status); return d;
}
async function acao(caminho, corpo) {
  if (!token()) { toast('Informe o token de administração em Configurações.'); location.hash = '#/config'; throw new Error('sem token'); }
  const r = await fetch('/api/admin/' + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify(corpo || {}) });
  const d = await r.json().catch(() => ({})); if (!r.ok) { toast('Recusado: ' + (d.erro || r.status)); throw new Error(d.erro); }
  return d;
}
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('on'), 4200); }

/* ---------- componentes ---------- */
const P = () => $('pagina');
function cab(titulo, texto, extra) {
  const c = el('div', 'cab'), t = el('div'); t.append(el('h1', '', titulo)); if (texto) t.append(el('p', '', texto)); c.append(t); if (extra) c.append(extra); return c;
}
function kpis(lista) { const k = el('div', 'kpis'); for (const [rot, val, sub, c] of lista) { const d = el('div', 'kpi'); d.append(el('small', '', rot), el('b', 'num ' + (c || ''), val), el('span', '', sub || '')); k.append(d); } return k; }
function cartao(titulo, sub, ...filhos) { const c = el('article', 'cartao'); const h = el('h2'); h.append(document.createTextNode(titulo)); if (sub) h.append(el('small', '', sub)); c.append(h, ...filhos); return c; }
function grafico(f) { const g = el('div', 'grafico'); requestAnimationFrame(() => f(g)); new ResizeObserver(() => { clearTimeout(g.h); g.h = setTimeout(() => f(g), 150); }).observe(g); return g; }
function tabela(colunas, linhas, aoClicar) {
  const box = el('div', 'tabela'), t = el('table'), th = el('thead'), tr = el('tr');
  for (const c of colunas) { const h = el('th', c.dir ? 'dir' : '', c.t); tr.append(h); }
  th.append(tr); const tb = el('tbody');
  if (!linhas.length) { const r = el('tr'), d = el('td', 'vazio', 'Nenhum registro.'); d.colSpan = colunas.length; r.append(d); tb.append(r); }
  for (const l of linhas) {
    const r = el('tr', aoClicar ? 'link' : '');
    for (const c of colunas) { const d = el('td', c.dir ? 'dir' : ''); const v = c.v(l); if (v instanceof Node) d.append(v); else d.textContent = v ?? '—'; if (c.c) d.className += ' ' + c.c(l); r.append(d); }
    if (aoClicar) { r.tabIndex = 0; r.onclick = () => aoClicar(l); r.onkeydown = e => { if (e.key === 'Enter') aoClicar(l); }; }
    tb.append(r);
  }
  t.append(th, tb); box.append(t); return box;
}
const selo = (k, t) => el('span', 'selo ' + k, t);
const bolaNome = (nome, cor) => { const s = el('span'); const b = el('i', 'bola'); b.style.background = cor || '#888'; s.append(b, document.createTextNode(nome)); return s; };
function seletorPeriodo(aoMudar) {
  const s = el('div', 'seg'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', 'Período');
  for (const [k, t] of [['dia', '24 h'], ['semana', '7 dias'], ['mes', '30 dias'], ['trimestre', '90 dias'], ['tudo', 'Tudo']]) {
    const b = el('button', '', t); b.setAttribute('aria-pressed', String(periodo === k)); b.onclick = () => { periodo = k; aoMudar(); }; s.append(b);
  }
  return s;
}
const amostra = m => m.amostraOk ? '' : ` · amostra pequena (${m.n})`;
function ficha(pares) { const d = el('dl', 'ficha'); for (const [k, v, c] of pares) { const x = el('div'); x.append(el('dt', '', k)); const dd = el('dd', 'num ' + (c || '')); if (v instanceof Node) dd.append(v); else dd.textContent = v ?? '—'; x.append(dd); d.append(x); } return d; }
const metricasFicha = m => [
  ['Operações', `${m.n} (${m.vencedoras} + / ${m.perdedoras} −)`], ['Resultado líquido', sgn(m.liquido), cls(m.liquido)], ['Lucro acumulado', usd(m.lucro), 'up'], ['Prejuízo acumulado', usd(m.prejuizo), m.prejuizo ? 'dn' : ''],
  ['Taxa de acerto', m.acerto == null ? '—' : `${pc(m.acerto)} (IC ${pc(m.acertoIC[0], 0)}–${pc(m.acertoIC[1], 0)})`], ['Profit factor', pf(m.profitFactor)], ['Payoff (ganho/perda média)', num(m.payoff)],
  ['Expectativa por operação', sgn(m.expectativa), cls(m.expectativa)], ['Drawdown máximo', `${pc(m.ddMax)} (${usd(m.ddMaxUsd)})`], ['Perdas seguidas (máx.)', String(m.perdasSeguidas)],
  ['Sharpe por operação', m.sharpe == null ? 'precisa de 30+ operações' : num(m.sharpe)], ['Sortino por operação', m.sortino == null ? 'precisa de 30+ operações' : num(m.sortino)], ['Duração média', dur(m.duracaoMedia)], ['Custos pagos', usd(m.taxas)],
];
const linkRobo = (id, nome, cor) => { const a = el('a', '', ''); a.href = '#/robos/' + id; a.append(bolaNome(nome, cor)); a.onclick = e => e.stopPropagation(); return a; };

/* ================= páginas ================= */
const PAGINAS = {};

PAGINAS.dashboard = async () => {
  const d = await api('resumo?periodo=' + periodo), m = d.metricas;
  const p = P(); p.textContent = '';
  p.append(cab('Dashboard', 'Indicadores calculados só com as operações registradas no livro. Nada é estimado ou preenchido.', seletorPeriodo(rota)));
  if (d.emergencia?.ativa) p.append(el('div', 'aviso', `Botão de emergência ativo desde ${dataHora(d.emergencia.desde)}: novas ordens suspensas. Posições abertas continuam sendo geridas.`));
  p.append(kpis([
    ['Resultado líquido', sgn(m.liquido), `${m.n} operações fechadas`, cls(m.liquido)],
    ['Lucro total', usd(m.lucro), `${m.vencedoras} positivas`, 'up'], ['Prejuízo total', usd(m.prejuizo), `${m.perdedoras} negativas`, m.prejuizo ? 'dn' : ''],
    ['Rentabilidade', pct(m.liquido / d.capitalInicial), `sobre ${usd(d.capitalInicial, 0)} fictícios`, cls(m.liquido)],
    ['Patrimônio agora', usd(d.patrimonio), `${sgn(d.emAberto)} em aberto`, ''],
    ['Capital alocado', usd(d.alocado), `${d.abertas} posições abertas`, ''], ['Capital disponível', usd(d.disponivel), 'caixa dos robôs', ''],
    ['Taxa de acerto', m.acerto == null ? '—' : pc(m.acerto), m.acertoIC ? `IC 95%: ${pc(m.acertoIC[0], 0)} a ${pc(m.acertoIC[1], 0)}` : 'sem operações', ''],
    ['Profit factor', pf(m.profitFactor), 'lucro ÷ prejuízo', ''], ['Drawdown máximo', pc(m.ddMax), usd(m.ddMaxUsd), m.ddMax > 0.05 ? 'dn' : ''],
    ['Payoff', num(m.payoff), 'ganho médio ÷ perda média', ''], ['Custos pagos', usd(m.taxas), 'taxa + slippage', ''],
  ]));
  const fy = v => (v > 0 ? '+' : v < 0 ? '−' : '') + 'US$ ' + Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 2).replace('.', ',');
  const g1 = el('div', 'grade');
  g1.append(cartao('Evolução do resultado acumulado', 'patrimônio = capital inicial + este valor', grafico(b => linha(b, d.curva.map(x => ({ x: x.t, y: x.acc })), { fy, area: true, polaridade: true, rotulo: 'resultado acumulado' }))));
  g1.append(cartao('Drawdown ao longo do tempo', 'queda desde o pico do patrimônio', grafico(b => linha(b, d.curva.map(x => ({ x: x.t, y: -x.dd * 100 })), { fy: v => num(v, Math.abs(v) < 0.1 ? 3 : 2) + '%', area: true, cor: '#fb7185', rotulo: 'drawdown' }))));
  p.append(g1);
  let per = 'dias'; const boxPer = el('div');
  const segPer = el('div', 'seg'); for (const [k, t] of [['dias', 'Dia'], ['semanas', 'Semana'], ['meses', 'Mês']]) { const b = el('button', '', t); b.setAttribute('aria-pressed', String(k === per)); b.onclick = () => { per = k; segPer.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); desenhaPer(); }; segPer.append(b); }
  const gPer = el('div', 'grafico'); boxPer.append(gPer);
  const desenhaPer = () => barras(gPer, d[per].map(x => ({ rotulo: per === 'dias' ? x.periodo.slice(8) + '/' + x.periodo.slice(5, 7) : x.periodo.slice(2), rotuloLongo: x.periodo, valor: x.resultado, dica: `${x.n} operações · ${x.vencedoras} positivas` })), { fy, polaridade: true });
  requestAnimationFrame(desenhaPer);
  const cPer = cartao('Resultado por período', '', segPer, boxPer);
  const g2 = el('div', 'grade');
  g2.append(cPer, cartao('Distribuição dos resultados', '% por operação', grafico(b => barras(b, d.distribuicao.map(x => ({ rotulo: num((x.de + x.ate) / 2, 2) + '%', rotuloLongo: `${num(x.de, 2)}% a ${num(x.ate, 2)}%`, valor: x.n, cor: (x.de + x.ate) / 2 >= 0 ? '#34d399' : '#fb7185' })), { fy: v => String(Math.round(v)), inteiro: true }))));
  p.append(g2);
  const g3 = el('div', 'grade3'), hb = (lista, nome) => grafico(b => barras(b, lista.map(x => ({ rotulo: nome(x), valor: x.liquido, dica: `${x.n} operações · acerto ${pc(x.acerto)} · PF ${pf(x.profitFactor)}` })), { fy, polaridade: true, horizontal: true }));
  g3.append(cartao('Resultado por sala', '', hb(d.porSala, x => x.nome)), cartao('Resultado por estratégia', '', hb(d.porEstrategia, x => x.nome)), cartao('Resultado por ativo', '', hb(d.porAtivo, x => ATIVOS[x.chave] || x.chave)));
  p.append(g3);
  p.append(cartao('Desempenho individual dos robôs', 'no período · clique para abrir', tabela([
    { t: 'Robô', v: x => linkRobo(x.chave, x.nome) }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Resultado', v: x => sgn(x.liquido), c: x => cls(x.liquido), dir: 1 },
    { t: 'Acerto', v: x => pc(x.acerto), dir: 1 }, { t: 'Profit factor', v: x => pf(x.profitFactor), dir: 1 }, { t: 'Drawdown', v: x => pc(x.ddMax), dir: 1 }, { t: 'Amostra', v: x => x.amostraOk ? 'ok' : 'pequena', c: x => x.amostraOk ? '' : 'amostra' },
  ], d.porRobo, x => location.hash = '#/robos/' + x.chave)));
};

PAGINAS.robos = async (id) => {
  if (id) return paginaRobo(id);
  const rs = await api('robos?periodo=' + periodo), p = P(); p.textContent = '';
  p.append(cab('Robôs', 'Todos os agentes, com estado operacional e números do período. Clique para abrir a página de gerenciamento.', seletorPeriodo(rota)));
  p.append(tabela([
    { t: 'Robô', v: r => bolaNome(r.nome, r.cor) }, { t: 'Estado', v: r => selo(r.estado, NOME_EST[r.estado]) }, { t: 'Sala', v: r => r.salaNome }, { t: 'Estratégia', v: r => `${r.estrategiaNome} · v${r.versao}` },
    { t: 'Ativo', v: r => r.moeda }, { t: 'Patrimônio', v: r => usd(r.patrimonio), dir: 1 }, { t: 'Rentab.', v: r => pct(r.rentabilidade), c: r => cls(r.rentabilidade), dir: 1 },
    { t: 'Operações', v: r => String(r.metricas.n), dir: 1 }, { t: 'Acerto', v: r => pc(r.metricas.acerto), dir: 1 }, { t: 'DD máx.', v: r => pc(r.metricas.ddMax), dir: 1 },
    { t: 'Posição', v: r => r.posicao ? `${r.posicao.moeda} ${sgn(r.posicao.aberto)}` : '—', c: r => r.posicao ? cls(r.posicao.aberto) : '' },
  ], rs, r => location.hash = '#/robos/' + r.id));
};

async function paginaRobo(id) {
  const r = await api(`robos/${id}?periodo=${periodo}`), m = r.metricas, p = P(); p.textContent = '';
  const mig = el('div', 'migalha'); const a = el('a', '', 'Robôs'); a.href = '#/robos'; mig.append(a, document.createTextNode(' / ' + r.nome)); p.append(mig);
  const extra = el('div', 'filtros'); extra.append(selo(r.estado, NOME_EST[r.estado]), seletorPeriodo(rota)); p.append(cab(r.nome, `${r.perfil} · ${r.salaNome} · estilo ${r.estilo}`, extra));
  if (r.controle.motivoPausa) p.append(el('div', 'aviso', 'Motivo da pausa: ' + r.controle.motivoPausa));
  p.append(ficha([
    ['Identificação', r.id], ['Sala', r.salaNome], ['Ativos autorizados', (r.controle.moedas || r.moedasPermitidas).join(', ')], ['Estratégia', `${r.estrategiaNome} (${r.moeda})`],
    ['Versão da estratégia', 'v' + r.versao], ['Última atualização do modelo', r.modeloAtualizado ? dataHora(r.modeloAtualizado) : 'ainda não treinado'],
    ['Saldo inicial', usd(r.saldoInicial)], ['Saldo atual (patrimônio)', usd(r.patrimonio)], ['Caixa', usd(r.caixa)], ['Rentabilidade', pct(r.rentabilidade), cls(r.rentabilidade)],
    ['Risco atual (perda até o stop)', usd(r.riscoAtual)], ['Drawdown atual', pc(r.ddAtual)], ['Resultado hoje', sgn(r.plDia), cls(r.plDia)], ['Operações hoje', String(r.opsDia)],
    ['Última operação', r.ultima ? `${dataHora(r.ultima.saida_t)} · ${sgn(r.ultima.resultado)}` : '—'], ['Estado operacional', r.atividade || '—'],
  ]));
  if (r.posicao) p.append(el('div', 'info', `Posição aberta: ${r.posicao.qtd} ${r.posicao.moeda} a ${preco(r.posicao.precoMedio)} (valor ${usd(r.posicao.valor)}, ${sgn(r.posicao.aberto)} em aberto). Stop ${preco(r.posicao.stop)} · alvo ${preco(r.posicao.alvo)}.`));
  p.append(cartao('Desempenho', `${periodo === 'tudo' ? 'todo o histórico' : 'período selecionado'}${amostra(m)}`, ficha(metricasFicha(m))));
  p.append(painelControle(r));
  const g = el('div', 'grade');
  g.append(cartao('Resultado acumulado', '', grafico(b => linha(b, r.curva.map(x => ({ x: x.t, y: x.acc })), { fy: v => sgn(v), area: true, polaridade: true }))));
  g.append(cartao('Onde ele erra', r.erros.amostraOk ? `${r.erros.perdas} perdas analisadas` : `só ${r.erros.perdas} perdas analisadas: padrão exige 8+`, listaErros(r.erros)));
  p.append(g);
  const g2 = el('div', 'grade');
  g2.append(cartao('Desempenho por regime de mercado', 'regime medido na entrada', tabela([{ t: 'Regime', v: x => x.chave }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Acerto', v: x => pc(x.acerto), dir: 1 }, { t: 'Expectativa', v: x => sgn(x.expectativa), c: x => cls(x.expectativa), dir: 1 }, { t: 't', v: x => num(x.tstat), dir: 1 }], r.porRegime),
    r.regimesEvitados.length ? el('p', 'sub', 'Aprendizado ativo: evita ' + r.regimesEvitados.map(x => `"${x.regime}" (${x.n} operações, t = ${num(x.t)})`).join(', ') + ', com 20% de exploração.') : el('p', 'sub', 'Nenhum regime evitado: ainda não há evidência estatística de perda em algum regime.')));
  g2.append(cartao('Calibração da pontuação do cérebro', `${r.calibracao.n} operações com pontuação`, calibracaoUI(r.calibracao)));
  p.append(g2);
  const g3 = el('div', 'grade');
  g3.append(cartao('Histórico de versões da estratégia', 'cada troca passou pela validação fora da amostra', r.versoes.length ? listaVersoes(r.versoes) : el('p', 'vazio', 'Ainda não mudou de versão desde que o livro começou.')));
  g3.append(cartao('Auditoria', 'ações e decisões registradas', listaEventos(r.auditoria)));
  p.append(g3);
  const g4 = el('div', 'grade');
  const pes = el('div', 'tabela'); const t = el('table'); t.innerHTML = '<thead><tr><th>O cérebro pesa</th><th class="dir">Peso</th></tr></thead>'; const tb = el('tbody');
  for (const w of r.cerebro.pesos.filter(x => x.id !== 'vies')) { const tr = el('tr'); tr.append(el('td', '', w.nome), el('td', 'dir num ' + cls(w.w), num(w.w, 3))); tb.append(tr); } t.append(tb); pes.append(t);
  g4.append(cartao('Memória e modelo', `${r.cerebro.n} amostras no treino · ${r.cerebro.reais} operações reais`, el('p', 'sub', `Acerto fora do treino: ${pc(r.cerebro.acertoForaTreino)} (taxa-base ${pc(r.cerebro.base)}). Regressão logística (meta-labeling), retreinada a cada estudo.`), pes));
  const lic = el('ul', 'lista'); for (const l of r.licoes) { const li = el('li', '', l.texto); li.append(el('small', '', dataHora(l.t))); lic.append(li); }
  g4.append(cartao('Lições registradas', r.ultimoEstudo ? 'último estudo: ' + r.ultimoEstudo.slice(0, 90) + '…' : '', lic));
  p.append(g4);
  const b = el('button', 'ouro', 'Ver todas as operações deste robô'); b.onclick = () => { location.hash = '#/historico?robo=' + id; }; p.append(b);
}

function painelControle(r) {
  const c = r.controle, f = el('div', 'form'), trava = !token();
  const campo = (rot, k, ajuda, tipo = 'number') => { const l = el('label'); l.append(document.createTextNode(rot)); const i = el('input'); i.type = tipo; i.value = c[k] ?? ''; i.placeholder = 'sem limite'; i.dataset.k = k; l.append(i); if (ajuda) l.append(el('span', '', ajuda)); f.append(l); return i; };
  const estado = el('label'); estado.append(document.createTextNode('Estado operacional')); const s = el('select'); for (const [k, t] of Object.entries(NOME_EST)) { const o = el('option', '', t); o.value = k; if (k === c.estado) o.selected = true; s.append(o); } estado.append(s, el('span', '', 'Observação: analisa e registra sinais, sem abrir ordens.')); f.append(estado);
  const ins = [campo('Capital máximo por operação (US$)', 'capitalMax'), campo('Máximo de operações por dia', 'maxOpsDia'), campo('Intervalo mínimo entre operações (s)', 'intervaloSeg', 'mínimo do sistema: 60 s'), campo('Limite de perda diária (US$)', 'perdaDiariaMax', 'além do limite global de risco'), campo('Meta de lucro diária (US$)', 'metaLucroDia', 'ao atingir, para de abrir posições no dia')];
  const moedas = el('div', 'marcas'); for (const m of r.moedasPermitidas) { const l = el('label'); const i = el('input'); i.type = 'checkbox'; i.value = m; i.checked = !c.moedas || c.moedas.includes(m); l.append(i, document.createTextNode(m)); moedas.append(l); }
  const fams = el('div', 'marcas'); for (const m of r.familiasPermitidas) { const l = el('label'); const i = el('input'); i.type = 'checkbox'; i.value = m; i.checked = !c.familias || c.familias.includes(m); l.append(i, document.createTextNode(m)); fams.append(l); }
  const salvar = el('button', 'ouro', 'Salvar configurações'), pausar = el('button', '', 'Pausar 60 min'), reiniciar = el('button', '', 'Reiniciar ciclo');
  salvar.onclick = async () => {
    const mud = { estado: s.value }; for (const i of ins) mud[i.dataset.k] = i.value === '' ? null : +i.value;
    const ms = [...moedas.querySelectorAll('input:checked')].map(i => i.value), fs = [...fams.querySelectorAll('input:checked')].map(i => i.value);
    if (!ms.length || !fs.length) return toast('Deixe pelo menos um ativo e uma estratégia autorizados.');
    mud.moedas = ms.length === r.moedasPermitidas.length ? null : ms; mud.familias = fs.length === r.familiasPermitidas.length ? null : fs;
    await acao(`robos/${r.id}/controle`, { mudancas: mud }); toast('Configurações salvas e registradas na auditoria.'); rota();
  };
  pausar.onclick = async () => { await acao(`robos/${r.id}/controle`, { mudancas: { pausarMin: 60 } }); toast('Robô pausado por 60 min.'); rota(); };
  reiniciar.onclick = async () => { if (!confirm('Reiniciar o ciclo zera a espera, a contagem do dia e o pico do drawdown. Histórico e saldo continuam. Confirmar?')) return; await acao(`robos/${r.id}/reiniciar`); toast('Ciclo reiniciado.'); rota(); };
  [salvar, pausar, reiniciar, s, ...ins].forEach(x => x.disabled = trava);
  const acoes = el('div', 'acoes'); acoes.append(salvar, pausar, reiniciar); if (trava) acoes.append(el('span', 'trava', 'Para alterar, informe o token em Configurações.'));
  const blocoM = el('div'); blocoM.append(el('p', 'sub', 'Ativos autorizados'), moedas); const blocoF = el('div'); blocoF.append(el('p', 'sub', 'Estratégias autorizadas (o estudo só cria regras dentro delas)'), fams);
  const card = cartao('Controles do robô', 'cada alteração muda o comportamento real e fica na auditoria', f, blocoM, blocoF, acoes);
  card.append(el('p', 'sub', 'Todos os robôs operam no modo da plataforma (' + (SIS?.modo || '—') + '). Os limites globais de risco valem sempre e o robô não consegue alterá-los.'));
  return card;
}
function listaErros(e) {
  const box = el('div');
  if (!e.lista.length) { box.append(el('p', 'vazio', 'Nenhuma perda analisada ainda.')); return box; }
  if (e.recorrentes.length) for (const x of e.recorrentes) { const b = el('div', 'bloco neg'); b.append(el('b', '', `Padrão recorrente: ${x.categoria} (${x.n} de ${e.perdas}, ${pc(x.parcela, 0)})`), document.createTextNode(x.sugestao)); box.append(b); }
  else box.append(el('p', 'sub', e.amostraOk ? 'Nenhuma causa se repete o bastante para ser chamada de padrão.' : 'Poucas perdas para afirmar um padrão. Contagem até agora:'));
  box.append(tabela([{ t: 'Categoria', v: x => x.categoria }, { t: 'Perdas', v: x => String(x.n), dir: 1 }, { t: 'Parcela', v: x => pc(x.parcela, 0), dir: 1 }], e.lista.slice(0, 8)));
  return box;
}
function calibracaoUI(c) {
  const box = el('div');
  if (!c.n) { box.append(el('p', 'vazio', 'Ainda não há operações com pontuação do cérebro (ele precisa de 20+ amostras para começar a pontuar).')); return box; }
  box.append(el('p', 'sub', `Brier score ${num(c.brier, 3)} (0 = perfeito, 0,25 = cara ou coroa). Barra azul = acerto real; traço dourado = pontuação média da faixa.`));
  const g = el('div', 'cal');
  for (const f of c.faixas) { const l = el('div', 'calL'); l.append(el('span', '', `${Math.round(f.de * 100)}–${Math.round(f.ate * 100)} pts`)); const b = el('div', 'calB'); if (f.real != null) { const i = el('i'); i.style.width = f.real * 100 + '%'; b.append(i); const e2 = el('em'); e2.style.left = f.prevista * 100 + '%'; b.append(e2); } l.append(b, el('span', 'num fraco', f.n ? `${pc(f.real, 0)} real · ${f.n} op.` : 'sem dados')); g.append(l); }
  box.append(g); return box;
}
function listaVersoes(vs) {
  const ul = el('ul', 'lista');
  for (const v of vs) { const d = v.dados || {}, li = el('li'); li.append(el('b', '', `v${d.versaoAntes} → v${d.versaoDepois}`), document.createTextNode(' ' + (d.mudancas || ''))); const av = d.depois?.avaliacao, an = d.antes?.avaliacao; li.append(el('small', '', `${dataHora(v.t)} · origem: ${d.origem || '—'}${an && av ? ` · nota ${pct(an.nota)} → ${pct(av.nota)} · fora da amostra B ${pct(an.b)} → ${pct(av.b)}, C ${pct(an.c)} → ${pct(av.c)}` : ''}`)); ul.append(li); }
  return ul;
}
function listaEventos(evs) {
  if (!evs.length) return el('p', 'vazio', 'Nenhum evento.');
  const ul = el('ul', 'lista');
  for (const e of evs) { const li = el('li', '', e.resumo || e.tipo); li.append(el('small', '', `${dataHora(e.t)} · ${e.tipo} · por ${e.ator}`)); if (e.op) { li.style.cursor = 'pointer'; li.onclick = () => location.hash = '#/op/' + e.op; } ul.append(li); }
  return ul;
}

PAGINAS.salas = async (n) => {
  if (n) return paginaSala(n);
  const ss = await api('salas?periodo=' + periodo), p = P(); p.textContent = '';
  p.append(cab('Salas', 'Cada sala com o resultado consolidado dos seus robôs. Clique para comparar quem opera melhor.', seletorPeriodo(rota)));
  p.append(tabela([
    { t: 'Sala', v: s => `${s.simbolo}  ${s.nome}` }, { t: 'Robôs', v: s => String(s.robos), dir: 1 }, { t: 'Operações', v: s => String(s.metricas.n), dir: 1 },
    { t: 'Resultado', v: s => sgn(s.metricas.liquido), c: s => cls(s.metricas.liquido), dir: 1 }, { t: 'Acerto', v: s => pc(s.metricas.acerto), dir: 1 }, { t: 'Profit factor', v: s => pf(s.metricas.profitFactor), dir: 1 },
    { t: 'Drawdown', v: s => pc(s.metricas.ddMax), dir: 1 }, { t: 'Abertas', v: s => `${s.abertas} (${sgn(s.emAberto)})`, dir: 1 }, { t: 'Patrimônio', v: s => usd(s.patrimonio), dir: 1 },
  ], ss, s => location.hash = '#/salas/' + s.n));
};
async function paginaSala(n) {
  const s = await api(`salas/${n}?periodo=${periodo}`), p = P(); p.textContent = '';
  const mig = el('div', 'migalha'); const a = el('a', '', 'Salas'); a.href = '#/salas'; mig.append(a, document.createTextNode(' / ' + s.nome)); p.append(mig);
  p.append(cab(`${s.simbolo}  ${s.nome}`, `${s.robos.length} robôs · dados só desta sala`, seletorPeriodo(rota)));
  p.append(cartao('Resultado consolidado', amostra(s.metricas).replace(' · ', ''), ficha(metricasFicha(s.metricas))));
  const c = s.comparacao, comp = el('div', 'ficha');
  p.append(cartao('Comparação entre os robôs da sala', 'ranking por consistência (estatística t da expectativa − drawdown), não por lucro pontual', ficha([
    ['Opera melhor (consistência)', c.melhor ? `${c.melhor.nome} · nota ${num(c.melhor.nota)} · ${c.melhor.n} op.` : 'amostra insuficiente'],
    ['Pior desempenho', c.pior ? `${c.pior.nome} · nota ${num(c.pior.nota)}` : 'amostra insuficiente'], ['Menor drawdown', c.menorDrawdown || '—'], ['Mais erros', c.maisErros || '—'],
    ['Estratégia mais consistente', c.estrategiaConsistente || 'amostra insuficiente'], ['Sem amostra mínima', c.semAmostra.join(', ') || 'nenhum'],
  ])));
  void comp;
  p.append(tabela([
    { t: 'Robô', v: r => linkRobo(r.id, r.nome, r.cor) }, { t: 'Estado', v: r => selo(r.estado, NOME_EST[r.estado]) }, { t: 'Estratégia', v: r => `${r.estrategiaNome} v${r.versao}` },
    { t: 'Operações', v: r => String(r.metricas.n), dir: 1 }, { t: 'Resultado', v: r => sgn(r.metricas.liquido), c: r => cls(r.metricas.liquido), dir: 1 }, { t: 'Acerto', v: r => pc(r.metricas.acerto), dir: 1 },
    { t: 'PF', v: r => pf(r.metricas.profitFactor), dir: 1 }, { t: 'DD', v: r => pc(r.metricas.ddMax), dir: 1 }, { t: 'Sharpe', v: r => r.metricas.sharpe == null ? '—' : num(r.metricas.sharpe), dir: 1 },
    { t: 'Nota', v: r => r.nota == null ? 'amostra pequena' : num(r.nota), c: r => r.nota == null ? 'amostra' : '', dir: 1 }, { t: 'Capital', v: r => usd(r.patrimonio), dir: 1 },
  ], s.robos, r => location.hash = '#/robos/' + r.id));
  const g = el('div', 'grade');
  g.append(cartao('Resultado acumulado da sala', '', grafico(b => linha(b, s.curva.map(x => ({ x: x.t, y: x.acc })), { fy: v => sgn(v), area: true, polaridade: true }))));
  g.append(cartao('Estratégias usadas', '', tabela([{ t: 'Estratégia', v: x => x.nome }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Resultado', v: x => sgn(x.liquido), c: x => cls(x.liquido), dir: 1 }, { t: 'Acerto', v: x => pc(x.acerto), dir: 1 }], s.porEstrategia)));
  p.append(g);
  const g2 = el('div', 'grade');
  g2.append(cartao('Operações abertas', '', tabela([{ t: 'Robô', v: x => x.nome }, { t: 'Ativo', v: x => x.moeda }, { t: 'Preço médio', v: x => preco(x.precoMedio), dir: 1 }, { t: 'Valor', v: x => usd(x.valor), dir: 1 }, { t: 'Em aberto', v: x => sgn(x.aberto), c: x => cls(x.aberto), dir: 1 }], s.abertas)));
  g2.append(cartao('Mudanças de estratégia', '', s.versoes.length ? listaVersoes(s.versoes) : el('p', 'vazio', 'Nenhuma mudança registrada.')));
  p.append(g2);
  p.append(cartao('Histórico cronológico (últimas 25)', '', tabelaOps(s.recentes)));
  const b = el('button', 'ouro', 'Ver histórico completo da sala'); b.onclick = () => location.hash = '#/historico?sala=' + n; p.append(b);
}

PAGINAS.laboratorios = async () => {
  const d = await api('laboratorios?periodo=' + periodo), p = P(); p.textContent = '';
  p.append(cab('Laboratórios', d.metodo));
  p.append(kpis([['Testes feitos', (d.pesquisa.testes || 0).toLocaleString('pt-BR'), 'Centro de Pesquisa'], ['Ideias aprovadas', String(d.pesquisa.aprovadas), `${d.pesquisa.reprovadas} reprovadas`, 'up'],
    ['Experimentos no livro', String(d.experimentos.total), 'com resultados fora da amostra'], ['Custos simulados', `${num(d.custos.taxaPct, 2)}% + ${num(d.custos.slippagePct, 2)}%`, 'taxa + slippage por lado']]));
  p.append(cartao('Estratégias em teste agora', `${d.pesquisa.ativas.length} hipóteses abertas · não interferem nas operações`, tabela([
    { t: 'Pesquisador', v: h => h.pesquisador }, { t: 'Hipótese', v: h => h.titulo }, { t: 'Origem', v: h => h.origem }, { t: 'Ativo', v: h => h.moeda }, { t: 'Rodada', v: h => `${h.rodada}/${h.max}`, dir: 1 },
    { t: 'Acerto', v: h => `${pc(h.inicio?.acerto, 0)} → ${pc(h.atual?.acerto, 0)}`, dir: 1 }, { t: 'Fora da amostra (B · C)', v: h => `${pct(h.atual?.retB)} · ${pct(h.atual?.retC)}`, dir: 1 },
  ], d.pesquisa.ativas)));
  p.append(cartao('Comparação entre estratégias testadas', 'médias dos experimentos · benchmark = comprar e segurar no mesmo trecho', tabela([
    { t: 'Estratégia', v: x => x.nome }, { t: 'Testes', v: x => String(x.testes), dir: 1 }, { t: 'Aprovação', v: x => pc(x.aprovadas / x.testes, 0), dir: 1 }, { t: 'Acerto', v: x => pc(x.acerto, 0), dir: 1 },
    { t: 'Retorno B', v: x => pct(x.retB), c: x => cls(x.retB), dir: 1 }, { t: 'Benchmark B', v: x => pct(x.bhB), dir: 1 }, { t: 'Retorno C', v: x => pct(x.retC), c: x => cls(x.retC), dir: 1 }, { t: 'Benchmark C', v: x => pct(x.bhC), dir: 1 }, { t: 'Queda máx.', v: x => pc(x.queda), dir: 1 },
  ], d.comparacao)));
  p.append(cartao('Histórico de experimentos', `${d.experimentos.total} registrados`, tabela([
    { t: 'Data', v: e => dataHora(e.t) }, { t: 'Resultado', v: e => selo(e.dados.aprovada ? 'pos' : 'neg', e.dados.aprovada ? 'aprovada' : 'reprovada') }, { t: 'Hipótese', v: e => e.dados.titulo }, { t: 'Ativo', v: e => e.dados.moeda },
    { t: 'Operações', v: e => String(e.dados.final?.trades ?? '—'), dir: 1 }, { t: 'Acerto início → fim', v: e => `${pc(e.dados.inicio?.acerto, 0)} → ${pc(e.dados.final?.acerto, 0)}`, dir: 1 },
    { t: 'B · C (fora da amostra)', v: e => `${pct(e.dados.final?.retB)} · ${pct(e.dados.final?.retC)}`, dir: 1 }, { t: 'Motivo', v: e => e.dados.aprovada ? 'passou nos critérios' : e.dados.motivos.join('; ') },
  ], d.experimentos.itens)));
  if (d.laboratorio) {
    const l = d.laboratorio;
    p.append(cartao('Laboratório (sala de operação)', 'robôs que podem trocar de mercado e de estratégia', tabela([
      { t: 'Robô', v: r => linkRobo(r.id, r.nome, r.cor) }, { t: 'Ativo atual', v: r => r.moeda }, { t: 'Estratégia', v: r => `${r.estrategiaNome} v${r.versao}` }, { t: 'Operações', v: r => String(r.metricas.n), dir: 1 },
      { t: 'Resultado', v: r => sgn(r.metricas.liquido), c: r => cls(r.metricas.liquido), dir: 1 }, { t: 'Acerto', v: r => pc(r.metricas.acerto), dir: 1 }, { t: 'DD', v: r => pc(r.metricas.ddMax), dir: 1 },
    ], l.robos, r => location.hash = '#/robos/' + r.id)));
  }
};

/* ---------- histórico ---------- */
function tabelaOps(itens, ordenar, f) {
  const cab2 = (t, k, dir) => ({ t, dir, k });
  const cols = [
    { ...cab2('Data (saída)', 'data'), v: o => dataHora(o.saida_t) }, { ...cab2('Robô', 'robo'), v: o => o.robo_nome }, { t: 'Sala', v: o => SALAS[o.sala] || o.sala },
    { ...cab2('Ativo', 'ativo'), v: o => o.ativo }, { t: 'Direção', v: o => o.direcao }, { t: 'Entrada', v: o => preco(o.entrada_preco), dir: 1 }, { t: 'Saída', v: o => preco(o.saida_preco), dir: 1 },
    { ...cab2('Resultado', 'resultado', 1), v: o => sgn(o.resultado), c: o => cls(o.resultado) }, { ...cab2('%', 'pct', 1), v: o => pct(o.resultado_pct), c: o => cls(o.resultado_pct) },
    { t: 'Estratégia', v: o => o.estrategia }, { t: 'Motivo', v: o => o.importada ? selo('imp', 'importada') : o.motivo },
  ];
  const t = tabela(cols, itens, o => location.hash = '#/op/' + o.id);
  if (ordenar) t.querySelectorAll('th').forEach((th, i) => { const c = cols[i]; if (!c.k) return; const b = el('button', '', c.t + (f.ordem === c.k || (!f.ordem && c.k === 'data') ? (f.dir === 'asc' ? ' ▲' : ' ▼') : '')); b.onclick = () => ordenar(c.k); th.textContent = ''; th.append(b); });
  return t;
}
let SALAS = {};
PAGINAS.historico = async (_, q) => {
  const f = { por: 50, pagina: 1, ...q }, p = P(); p.textContent = '';
  p.append(cab('Histórico de operações', 'Todas as operações fechadas, do livro imutável. Paginação e filtros rodam no servidor. Clique numa linha para ver o prontuário completo.'));
  const [rs, ss] = await Promise.all([api('robos'), api('salas')]); SALAS = Object.fromEntries(ss.map(s => [s.n, s.nome]));
  const filtros = el('div', 'filtros'), sel = (k, rot, ops) => { const s = el('select'); s.setAttribute('aria-label', rot); s.append(Object.assign(el('option', '', rot), { value: '' })); for (const [v, t] of ops) { const o = el('option', '', t); o.value = v; if (String(f[k] ?? '') === String(v)) o.selected = true; s.append(o); } s.onchange = () => ir({ [k]: s.value, pagina: 1 }); filtros.append(s); };
  const busca = el('input'); busca.type = 'search'; busca.placeholder = 'Buscar robô, ativo ou estratégia'; busca.value = f.q || ''; busca.onkeydown = e => { if (e.key === 'Enter') ir({ q: busca.value, pagina: 1 }); }; filtros.append(busca);
  sel('robo', 'Todos os robôs', rs.map(r => [r.id, r.nome])); sel('sala', 'Todas as salas', ss.map(s => [s.n, s.nome])); sel('ativo', 'Todos os ativos', Object.entries(ATIVOS));
  sel('estrategia', 'Todas as estratégias', ['tendencia', 'reversao', 'cruzamento', 'rsi', 'bollinger', 'donchian', 'momentum', 'keltner'].map(x => [x, x])); sel('resultado', 'Positivas e negativas', [['pos', 'Só positivas'], ['neg', 'Só negativas']]);
  sel('direcao', 'Compra e venda', [['COMPRA', 'Compra'], ['VENDA', 'Venda (nenhuma: só operamos comprado, à vista)']]);
  const de = el('input'); de.type = 'date'; de.value = f.deD || ''; de.setAttribute('aria-label', 'De'); const ate = el('input'); ate.type = 'date'; ate.value = f.ateD || ''; ate.setAttribute('aria-label', 'Até');
  const datas = () => ir({ deD: de.value, ateD: ate.value, pagina: 1 }); de.onchange = datas; ate.onchange = datas; filtros.append(de, ate);
  const limpar = el('button', '', 'Limpar'); limpar.onclick = () => location.hash = '#/historico'; filtros.append(limpar);
  p.append(filtros);
  const qs = { ...f }; if (f.deD) qs.de = +new Date(f.deD + 'T00:00:00-03:00'); if (f.ateD) qs.ate = +new Date(f.ateD + 'T00:00:00-03:00') + 864e5; delete qs.deD; delete qs.ateD;
  const busca2 = new URLSearchParams(Object.entries(qs).filter(([, v]) => v !== '' && v != null)).toString();
  const d = await api('operacoes?' + busca2);
  const resumo = el('div', 'pag'); resumo.append(el('span', '', `${d.total.toLocaleString('pt-BR')} operações · soma ${sgn(d.soma)} · ${d.total ? pc(d.positivas / d.total) : '—'} positivas`));
  const exp = el('div', 'acoes'), csv = el('a', '', 'Exportar CSV'), rel = el('a', '', 'Relatório (Markdown)');
  for (const x of [csv, rel]) { x.className = 'selo'; x.style.padding = '7px 12px'; x.style.textDecoration = 'none'; }
  csv.href = '/api/central/operacoes.csv?' + busca2; rel.href = '/api/central/relatorio.md?periodo=' + periodo; exp.append(csv, rel); resumo.append(exp); p.append(resumo);
  p.append(tabelaOps(d.itens, k => ir({ ordem: k, dir: f.ordem === k && f.dir !== 'asc' ? 'asc' : 'desc' }), f));
  const pag = el('div', 'pag'), ant = el('button', '', '← Anterior'), prox = el('button', '', 'Próxima →');
  ant.disabled = d.pagina <= 1; prox.disabled = d.pagina >= d.paginas; ant.onclick = () => ir({ pagina: d.pagina - 1 }); prox.onclick = () => ir({ pagina: d.pagina + 1 });
  const porSel = el('select'); for (const n of [25, 50, 100, 200]) { const o = el('option', '', n + ' por página'); o.value = n; if (+f.por === n) o.selected = true; porSel.append(o); } porSel.onchange = () => ir({ por: porSel.value, pagina: 1 });
  pag.append(el('span', '', `Página ${d.pagina} de ${d.paginas}`), porSel, el('span', 'acoes'), ant, prox); p.append(pag);
  function ir(mud) { const n = { ...f, ...mud }; const s = new URLSearchParams(Object.entries(n).filter(([k, v]) => v !== '' && v != null && !(k === 'pagina' && +v === 1) && !(k === 'por' && +v === 50))).toString(); location.hash = '#/historico' + (s ? '?' + s : ''); }
};

/* ---------- prontuário de uma operação ---------- */
PAGINAS.op = async (id) => {
  const o = await api('operacoes/' + encodeURIComponent(id)), d = o.dados || {}, e = d.entrada || {}, s = d.saida || {}, an = d.analise || {}, p = P(); p.textContent = '';
  const mig = el('div', 'migalha'); const a = el('a', '', 'Histórico'); a.href = '#/historico'; mig.append(a, document.createTextNode(' / operação')); p.append(mig);
  const ex = el('div', 'filtros'); ex.append(selo(o.resultado > 0 ? 'pos' : 'neg', o.resultado > 0 ? 'positiva' : 'negativa'), selo('', o.modo === 'simulacao' ? 'SIMULADA' : 'PAPER TRADING (simulada)'));
  p.append(cab(`${o.robo_nome} · ${o.par} · ${o.direcao}`, `Operação ${o.id}. Registro imutável; informações posteriores aparecem como eventos.`, ex));
  if (o.importada) p.append(el('div', 'aviso', d.importada || 'Operação importada sem prontuário completo.'));
  p.append(kpis([['Resultado', sgn(o.resultado), pct(o.resultado_pct), cls(o.resultado)], ['Capital usado', usd(o.capital), `${o.qtd ?? '—'} ${o.ativo}`], ['Duração', dur(o.duracao_s), `${dataHora(o.entrada_t)} → ${dataHora(o.saida_t)}`],
    ['Custos', usd(o.taxas), d.custos ? `taxa ${usd(d.custos.taxaEntrada + d.custos.taxaSaida)} · slippage ${usd(d.custos.slippage)}` : ''], ['Motivo da saída', o.motivo || '—', ''], ['Estratégia', o.estrategiaNome, 'versão ' + (o.versao ?? '—')]]));
  const g = el('div', 'grade');
  g.append(cartao('Entrada', '', ficha([
    ['Robô', linkRobo(o.robo, o.robo_nome)], ['Sala', o.salaNome], ['Ativo / par', `${ATIVOS[o.ativo] || o.ativo} · ${o.par}`], ['Data e horário', dataHora(o.entrada_t)],
    ['Preço de mercado', preco(e.precoMercado)], ['Preço executado', preco(o.entrada_preco)], ['Quantidade', String(o.qtd ?? '—')], ['Capital', usd(o.capital)],
    ['Stop loss', e.stopPreco ? `${preco(e.stopPreco)} (−${num(e.gestao?.stopPct)}%)` : '—'], ['Take profit', e.alvoPreco ? `${preco(e.alvoPreco)} (+${num(e.gestao?.alvoPct)}%)` : '—'],
    ['Stop móvel', e.gestao?.trailPct > 0.01 ? num(e.gestao.trailPct) + '%' : 'não'], ['Pedido × autorizado', e.valorPedido ? `${usd(e.valorPedido)} → ${usd(e.capital)}` : '—'],
  ])));
  g.append(cartao('Saída', '', ficha([
    ['Data e horário', dataHora(o.saida_t)], ['Preço de mercado', preco(s.precoMercado)], ['Preço executado', preco(o.saida_preco)], ['Motivo', o.motivo],
    ['Resultado', sgn(o.resultado), cls(o.resultado)], ['Resultado %', pct(o.resultado_pct), cls(o.resultado_pct)], ['Movimento do preço', pct(d.resultado?.movimentoPrecoPct)],
    ['Melhor momento (MFE)', d.evolucao ? '+' + pc(d.evolucao.mfe, 2) : '—'], ['Pior momento (MAE)', d.evolucao ? '−' + pc(d.evolucao.mae, 2) : '—'], ['Regime na saída', s.regime?.rotulo || '—'],
  ])));
  p.append(g);
  const just = el('div'); if (e.hipotese) { const b = el('div', 'bloco info'); b.append(el('b', '', 'Hipótese inicial'), document.createTextNode(e.hipotese)); just.append(b); }
  const ul = el('ul', 'lista'); for (const j of e.justificativa || []) ul.append(el('li', '', j)); just.append(ul);
  if (e.cerebro?.contribuicoes?.length) { just.append(el('p', 'sub', 'O que mais pesou na pontuação do cérebro (positivo ajuda, negativo atrapalha):')); just.append(tabela([{ t: 'Situação', v: c => c.nome }, { t: 'Peso', v: c => num(c.v, 3), c: c => cls(c.v), dir: 1 }], e.cerebro.contribuicoes)); }
  if (e.risco?.ajustes?.length) for (const aj of e.risco.ajustes) just.append(el('div', 'aviso', 'Motor de risco: ' + aj));
  const ind = e.regime?.indicadores || {};
  const g2 = el('div', 'grade');
  g2.append(cartao('Análise que levou à entrada', e.cerebro?.aviso || '', just));
  g2.append(cartao('Condições do mercado na entrada', e.regime?.rotulo || '', ficha([
    ['Tendência (média 30 min ÷ 4 h)', pct(ind.tendencia)], ['Eficiência do movimento (2 h)', num(ind.eficiencia120)], ['RSI 14', num(ind.rsi14, 1)], ['Distância da média de 1 h', pct(ind.distMedia60)],
    ['MACD (EMA 12 ÷ 26)', pct(ind.macd)], ['ATR 14 (% do preço)', pc(ind.atrPct, 2)], ['Volatilidade relativa (ATR 14 ÷ 240)', num(ind.volRel)], ['Variação 1 h', pct(ind.ret60)],
    ['Suporte (mín. 2 h)', preco(ind.suporte120)], ['Resistência (máx. 2 h)', preco(ind.resistencia120)], ['Humor das notícias', num(ind.humor)], ['Evento forte no calendário', ind.eventoForte ? 'sim' : 'não'],
  ])));
  p.append(g2);
  if (an.tipo) {
    const box = el('div');
    const bl = (rot, txt, k) => { const b = el('div', 'bloco ' + (k || '')); b.append(el('b', '', rot), document.createTextNode(txt || '—')); box.append(b); };
    if (an.tipo === 'negativa') {
      bl('Classificação do erro', `${an.categoria}${an.categorias?.length > 1 ? ' (também: ' + an.categorias.slice(1).join(', ') + ')' : ''}`, 'neg');
      bl('O que o robô identificou incorretamente', an.identificouErrado); bl('Hipótese inicial', an.hipotese); bl('O que aconteceu de diferente', an.aconteceu);
      bl('Falha na estratégia?', an.falhaEstrategia); bl('Erro de execução?', an.erroExecucao); bl('O mercado mudou de comportamento?', an.mercadoMudou);
      bl('Aprendizado registrado', an.aprendizado, 'info'); bl('Alteração sugerida (vai para o Centro de Pesquisa testar)', an.sugestao, 'info');
    } else {
      bl('Estratégia utilizada', an.estrategia, 'pos'); bl('Indicadores que contribuíram', (an.contribuiram || []).join(', ')); bl('Comportamento do mercado', an.comportamento);
      bl('Condições que favoreceram', an.condicoes); bl('Resultado consistente com a hipótese?', an.consistente, 'info');
    }
    p.append(cartao(an.tipo === 'negativa' ? 'Prontuário do erro' : 'Prontuário do acerto', 'regras explícitas sobre o que foi medido; correlação não prova causa', box));
  }
  const evs = (o.eventos || []);
  p.append(cartao('O que aconteceu depois e trilha de auditoria', `${evs.length} eventos ligados a esta operação`, listaEventos(evs)));
  const det = el('details'); det.append(el('summary', '', 'Registro bruto (JSON)')); const pre = el('pre', 'json', JSON.stringify(o, null, 2)); det.append(pre); p.append(det);
};

PAGINAS.estrategias = async () => {
  const d = await api('estrategias?periodo=' + periodo), p = P(); p.textContent = '';
  p.append(cab('Estratégias', 'As 8 famílias de estratégia, quem usa cada uma e o desempenho real registrado.', seletorPeriodo(rota)));
  p.append(tabela([
    { t: 'Estratégia', v: f => f.nome }, { t: 'Usada por', v: f => f.usadaPor.join(', ') || '—' }, { t: 'Operações', v: f => String(f.metricas?.n || 0), dir: 1 },
    { t: 'Resultado', v: f => sgn(f.metricas?.liquido || 0), c: f => cls(f.metricas?.liquido || 0), dir: 1 }, { t: 'Acerto', v: f => pc(f.metricas?.acerto), dir: 1 }, { t: 'PF', v: f => pf(f.metricas?.profitFactor), dir: 1 },
    { t: 'DD', v: f => pc(f.metricas?.ddMax), dir: 1 }, { t: 'Consistência', v: f => f.metricas?.nota == null ? 'amostra pequena' : num(f.metricas.nota), c: f => f.metricas?.nota == null ? 'amostra' : '', dir: 1 },
  ], d.familias));
  p.append(cartao('Estratégia × ativo', 'onde cada estratégia funciona', tabela([{ t: 'Estratégia', v: x => x.estrategia }, { t: 'Ativo', v: x => x.ativo }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Resultado', v: x => sgn(x.liquido), c: x => cls(x.liquido), dir: 1 }, { t: 'Acerto', v: x => pc(x.acerto), dir: 1 }, { t: 'PF', v: x => pf(x.profitFactor), dir: 1 }], d.porEstrategiaAtivo.sort((a, b) => b.n - a.n))));
  p.append(cartao('Histórico de versões (todos os robôs)', `${d.versoes.total} mudanças registradas`, d.versoes.itens.length ? listaVersoes(d.versoes.itens.map(v => ({ ...v, dados: { ...v.dados, mudancas: v.resumo } }))) : el('p', 'vazio', 'Nenhuma.')));
  const hall = el('div', 'grade3'); for (const [m, l] of Object.entries(d.hallDaFama)) hall.append(cartao(`Hall da fama · ${ATIVOS[m] || m}`, 'reavaliado a cada estudo', l.length ? (() => { const u = el('ul', 'lista'); l.forEach(e => { const li = el('li', '', e.regra); li.append(el('small', '', `nota ${pct(e.nota)} · acerto ${pc(e.acerto, 0)} · ${e.robo}`)); u.append(li); }); return u; })() : el('p', 'vazio', 'Vazio.')));
  p.append(hall);
};

PAGINAS.inteligencia = async () => {
  const d = await api('inteligencia'), p = P(); p.textContent = '';
  p.append(cab('Inteligência', `Aprendizado medido sobre ${d.analisadas} operações com prontuário completo.`));
  const av = el('div', 'info'); av.append(el('b', '', 'Como ler: '), document.createTextNode(d.avisos.join(' '))); p.append(av);
  const g = el('div', 'grade');
  g.append(cartao('Calibração da pontuação do cérebro (todos)', `${d.calibracao.n} operações pontuadas`, calibracaoUI(d.calibracao)));
  g.append(cartao('Erros mais comuns (todos os robôs)', `${d.errosGerais.perdas} perdas analisadas`, listaErros(d.errosGerais)));
  p.append(g);
  p.append(cartao('Estratégia × regime de mercado (30 dias)', 'expectativa por operação · t mostra se é consistente (|t| ≥ 2 é forte)', tabela([
    { t: 'Estratégia', v: x => x.estrategia }, { t: 'Regime', v: x => x.regime }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Acerto', v: x => pc(x.acerto), dir: 1 },
    { t: 'Expectativa', v: x => sgn(x.expectativa), c: x => cls(x.expectativa), dir: 1 }, { t: 't', v: x => num(x.tstat), dir: 1 }, { t: 'Leitura', v: x => x.n < 12 ? 'amostra pequena' : x.tstat <= -1.5 ? 'perde de forma consistente' : x.tstat >= 1.5 ? 'ganha de forma consistente' : 'inconclusivo', c: x => x.n < 12 ? 'amostra' : '' },
  ], d.matriz.sort((a, b) => b.n - a.n))));
  p.append(cartao('Padrões por robô', 'só aparecem quando a amostra permite', tabela([
    { t: 'Robô', v: r => linkRobo(r.id, r.nome) }, { t: 'Perdas analisadas', v: r => String(r.perdas), dir: 1 }, { t: 'Padrão recorrente', v: r => r.recorrentes.map(x => `${x.categoria} (${pc(x.parcela, 0)})`).join(', ') || (r.amostraOk ? 'nenhum' : 'amostra pequena') },
    { t: 'Regimes evitados', v: r => r.evitados.map(x => x.regime).join(', ') || '—' },
  ], d.porRobo)));
  const g2 = el('div', 'grade');
  g2.append(cartao('Decisões de não operar', 'não operar também é decisão', listaEventos(d.decisoesNaoOperar)), cartao('Sinais em modo de observação', 'robôs observando sem operar', listaEventos(d.observados)));
  p.append(g2);
  p.append(cartao('Categorias de erro e o que fazer', '', tabela([{ t: 'Categoria', v: c => c.categoria }, { t: 'Sugestão', v: c => c.sugestao }], d.categorias)));
};

PAGINAS.risco = async () => {
  const d = await api('risco'), p = P(); p.textContent = '';
  p.append(cab('Gestão de risco', 'Motor central independente dos robôs: autoriza, reduz ou bloqueia cada ordem de compra. Saídas nunca são bloqueadas. Os robôs não conseguem mudar estes limites.'));
  const trava = !token();
  const em = d.emergencia, be = el('button', em.ativa ? 'ouro' : 'perigo forte', em.ativa ? 'Desativar emergência (liberar novas ordens)' : 'BOTÃO DE EMERGÊNCIA: suspender novas ordens');
  be.disabled = trava; be.onclick = async () => { const motivo = em.ativa ? '' : prompt('Motivo da emergência (fica na auditoria):', 'interrupção manual'); if (!em.ativa && motivo === null) return; await acao('emergencia', { ativa: !em.ativa, motivo }); toast(em.ativa ? 'Novas ordens liberadas.' : 'Emergência ativada: novas ordens suspensas.'); rota(); };
  const bf = el('button', 'perigo', `Encerrar todas as posições abertas (${d.posicoes})`); bf.disabled = trava || !d.posicoes;
  bf.onclick = async () => { const c = prompt(`Isto vende a mercado (simulado) as ${d.posicoes} posições abertas. Digite ENCERRAR para confirmar:`); if (c !== 'ENCERRAR') return; const r = await acao('encerrar-posicoes', { confirmar: 'ENCERRAR' }); toast(`${r.encerradas} posições encerradas.`); rota(); };
  const ac = el('div', 'acoes'); ac.append(be, bf); if (trava) ac.append(el('span', 'trava', 'Informe o token em Configurações para usar os controles.'));
  p.append(cartao('Emergência', em.ativa ? `ATIVA desde ${dataHora(em.desde)} · ${em.motivo}` : 'inativa', el('p', 'sub', 'Suspender novas ordens NÃO fecha posições. Encerrar posições é uma ação separada e exige confirmação.'), ac));
  p.append(kpis([['Patrimônio total', usd(d.patrimonio), `capital inicial ${usd(d.capitalTotal, 0)}`], ['Exposição total', usd(d.exposicaoTotal), `${pc(d.exposicaoPct)} do patrimônio (limite ${d.limites.exposicaoTotalPct}%)`, d.exposicaoPct * 100 > d.limites.exposicaoTotalPct * 0.8 ? 'dn' : ''],
    ['Posições abertas', String(d.posicoes), `limite ${d.limites.posicoesMax}`], ['Resultado do dia (sala)', sgn(d.totais.plDia || 0), `limite de perda ${d.limites.perdaDiariaTotalPct}%`, cls(d.totais.plDia || 0)], ['Resultado da semana', sgn(d.totais.plSemana || 0), `limite ${d.limites.perdaSemanalTotalPct}%`, cls(d.totais.plSemana || 0)], ['Alavancagem', '1×', 'só mercado à vista']]));
  p.append(cartao('Exposição por ativo', `limite por ativo: ${d.limites.exposicaoAtivoPct}% do patrimônio`, grafico(b => barras(b, Object.entries(d.exposicao).map(([k, v]) => ({ rotulo: ATIVOS[k] || k, valor: v, dica: pc(d.patrimonio ? v / d.patrimonio : 0) + ' do patrimônio' })), { fy: v => usd(v, 0), horizontal: true, cor: '#338ced' }))));
  const L = d.limites, f = el('div', 'form');
  const ROT = { perdaPorOpPct: ['Perda máxima por operação (% do patrimônio do robô)', 'reduz o tamanho da ordem até caber'], perdaDiariaRoboPct: ['Perda diária por robô (%)', ''], perdaSemanalRoboPct: ['Perda semanal por robô (%)', ''], drawdownRoboPct: ['Drawdown máximo por robô (%)', 'pausa o robô ao atingir'], perdaDiariaTotalPct: ['Perda diária da plataforma (%)', ''], perdaSemanalTotalPct: ['Perda semanal da plataforma (%)', ''], exposicaoAtivoPct: ['Exposição máxima por ativo (%)', ''], exposicaoTotalPct: ['Exposição total máxima (%)', ''], posicoesMax: ['Posições simultâneas (máx.)', ''], stopMaxPct: ['Stop máximo (%)', 'ordem sem stop é sempre bloqueada'], alvoMinPct: ['Take profit mínimo (%)', ''] };
  const ins = Object.entries(ROT).map(([k, [t, aj]]) => { const l = el('label'); l.append(document.createTextNode(t)); const i = el('input'); i.type = 'number'; i.step = 'any'; i.value = L[k]; i.dataset.k = k; i.disabled = trava; l.append(i); if (aj) l.append(el('span', '', aj)); f.append(l); return i; });
  const chk = ['bloquearAnormal', 'bloquearLiquidezBaixa'].map(k => { const l = el('label'); l.style.flexDirection = 'row'; const i = el('input'); i.type = 'checkbox'; i.checked = L[k]; i.dataset.k = k; i.disabled = trava; l.append(i, document.createTextNode(k === 'bloquearAnormal' ? ' Não abrir em condições anormais' : ' Não abrir com liquidez reduzida')); f.append(l); return i; });
  const sv = el('button', 'ouro', 'Salvar limites'); sv.disabled = trava; sv.onclick = async () => { const m = {}; ins.forEach(i => m[i.dataset.k] = +i.value); chk.forEach(i => m[i.dataset.k] = i.checked); await acao('risco', { mudancas: m }); toast('Limites salvos e registrados na auditoria.'); rota(); };
  p.append(cartao('Limites de risco', 'valem para todos os robôs', f, sv));
  p.append(cartao('Robôs', '', tabela([{ t: 'Robô', v: r => linkRobo(r.id, r.nome) }, { t: 'Estado', v: r => selo(r.estado, NOME_EST[r.estado]) }, { t: 'Motivo', v: r => r.motivoPausa || '' }, { t: 'Hoje', v: r => sgn(r.plDia), c: r => cls(r.plDia), dir: 1 }, { t: 'Semana', v: r => sgn(r.plSemana), c: r => cls(r.plSemana), dir: 1 }, { t: 'DD atual', v: r => pc(r.ddAtual), dir: 1 }, { t: 'Risco no stop', v: r => usd(r.risco), dir: 1 }], d.robos)));
  const g = el('div', 'grade'); g.append(cartao('Ordens bloqueadas', 'últimas', listaEventos(d.bloqueios)), cartao('Pausas automáticas por risco', '', listaEventos(d.pausas))); p.append(g);
};

PAGINAS.ultramax = async () => {
  const d = await api('ranking?periodo=' + periodo), p = P(); p.textContent = '';
  p.append(cab('Ultra Max', 'Ranking por desempenho consistente e ajustado ao risco, com o tamanho da amostra sempre visível.', seletorPeriodo(rota)));
  p.append(el('div', 'info', d.criterio));
  const h = d.destaques, nome = x => x ? `${x.nome} (nota ${num(x.nota)}, ${x.n} op.)` : 'amostra insuficiente';
  p.append(ficha([['Melhor robô da semana', nome(h.semana)], ['Melhor robô do mês', nome(h.mes)], ['Mais consistente (período)', nome(h.consistente)], ['Maior drawdown', h.maiorDrawdown ? `${h.maiorDrawdown.nome} (${pc(h.maiorDrawdown.ddMax)})` : '—'],
    ['Precisam de revisão', h.revisao.length ? h.revisao.map(r => r.nome).join(', ') : 'nenhum com amostra suficiente']]));
  if (h.revisao.length) { const u = el('ul', 'lista'); h.revisao.forEach(r => { const li = el('li', '', `${r.nome}: ${r.motivo}`); li.append(el('small', '', `${r.n} operações`)); li.style.cursor = 'pointer'; li.onclick = () => location.hash = '#/robos/' + r.id; u.append(li); }); p.append(cartao('Robôs que precisam de revisão', '', u)); }
  p.append(cartao('Ranking', `mínimo de ${d.amostraMinima} operações no período`, tabela([
    { t: '#', v: (l) => l.nota == null ? '—' : String(d.linhas.indexOf(l) + 1) }, { t: 'Robô', v: l => linkRobo(l.id, l.nome, l.cor) }, { t: 'Sala', v: l => l.salaNome }, { t: 'Operações', v: l => String(l.n), dir: 1 },
    { t: 'Resultado', v: l => sgn(l.liquido), c: l => cls(l.liquido), dir: 1 }, { t: 'Acerto', v: l => pc(l.acerto), dir: 1 }, { t: 'PF', v: l => pf(l.profitFactor), dir: 1 }, { t: 'DD', v: l => pc(l.ddMax), dir: 1 },
    { t: 'Sharpe', v: l => l.sharpe == null ? '—' : num(l.sharpe), dir: 1 }, { t: 'Sortino', v: l => l.sortino == null ? '—' : num(l.sortino), dir: 1 }, { t: 'Custos', v: l => usd(l.taxas), dir: 1 },
    { t: 'Nota', v: l => l.nota == null ? 'amostra pequena' : num(l.nota), c: l => l.nota == null ? 'amostra' : '', dir: 1 },
  ], d.linhas, l => location.hash = '#/robos/' + l.id)));
  const g = el('div', 'grade');
  g.append(cartao('Melhor robô por ativo', '', tabela([{ t: 'Ativo', v: x => ATIVOS[x.chave] || x.chave }, { t: 'Robô', v: x => x.roboNome || 'amostra insuficiente' }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Nota', v: x => x.nota == null ? '—' : num(x.nota), dir: 1 }], h.porAtivo)));
  g.append(cartao('Melhor robô por estratégia', '', tabela([{ t: 'Estratégia', v: x => x.nome }, { t: 'Robô', v: x => x.roboNome || 'amostra insuficiente' }, { t: 'Operações', v: x => String(x.n), dir: 1 }, { t: 'Nota', v: x => x.nota == null ? '—' : num(x.nota), dir: 1 }], h.porEstrategia)));
  p.append(g);
};

PAGINAS.config = async () => {
  const s = await api('sistema'), p = P(); p.textContent = '';
  p.append(cab('Configurações', 'Acesso administrativo, modo de operação e estado do sistema.'));
  const f = el('div', 'form'), l = el('label'); l.append(document.createTextNode('Token de administração')); const i = el('input'); i.type = 'password'; i.autocomplete = 'off'; i.value = token(); l.append(i, el('span', '', 'Fica só neste navegador. No servidor: ADMIN_TOKEN no config.env ou o arquivo dados/admin-token.txt.')); f.append(l);
  const b = el('button', 'ouro', 'Salvar e testar'), sair = el('button', '', 'Esquecer token');
  b.onclick = async () => { localStorage.setItem('centralToken', i.value.trim()); try { await acao('verificar'); toast('Token válido: controles liberados.'); } catch { localStorage.removeItem('centralToken'); } };
  sair.onclick = () => { localStorage.removeItem('centralToken'); i.value = ''; toast('Token removido deste navegador.'); };
  const ac = el('div', 'acoes'); ac.append(b, sair);
  p.append(cartao('Acesso administrativo', token() ? 'token salvo neste navegador' : 'somente leitura', f, ac));
  p.append(cartao('Modo de operação', '', ficha([['Modo atual', s.modo.toUpperCase()], ['Simulação', s.modos.simulacao], ['Paper trading', s.modos.paper], ['Operação real', s.modos.real]]),
    el('p', 'sub', `Cada modo tem estado e livro separados (${s.arquivoEstado}, ${s.banco}); saldos nunca se misturam. Para trocar: SIMULAR=1 (simulação) ou MODO=paper no config.env e reinicie o serviço.`)));
  p.append(cartao('Sistema', '', ficha([['Livro de registros', s.livro === 'sqlite' ? 'SQLite (índices, imutável)' : s.livro === 'jsonl' ? 'arquivos JSONL (Node antigo)' : s.livro], ['Operações no livro', s.operacoesNoLivro.toLocaleString('pt-BR')], ['Fonte de preços', s.fonte], ['Último preço', dataHora(s.ultimoTick)],
    ['Taxa simulada', num(s.taxaPct, 2) + '% por lado'], ['Slippage simulado', num(s.slippagePct, 3) + '% por lado'], ['Robôs', String(s.robos)], ['Node.js', s.node], ['No ar desde', dataHora(s.desde)]])));
  p.append(cartao('Auditoria completa', 'todos os eventos', await (async () => { const e = await api('eventos?por=40'); return listaEventos(e.itens); })()));
};

/* ---------- roteador ---------- */
async function rota() {
  const h = location.hash.replace(/^#\/?/, '') || 'dashboard', [caminho, qs] = h.split('?'), [pg, arg] = caminho.split('/');
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const chave = pg === 'op' ? 'historico' : pg;
  document.querySelectorAll('.menu a').forEach(a => { if (a.dataset.r === chave) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const f = PAGINAS[pg] || PAGINAS.dashboard;
  try { await f(arg ? decodeURIComponent(arg) : undefined, q); }
  catch (e) { P().textContent = ''; P().append(el('p', 'aviso', 'Não consegui carregar: ' + e.message)); }
}
addEventListener('hashchange', () => { rota(); scrollTo({ top: 0 }); });
(async () => {
  try { SIS = await api('sistema'); const m = $('modo'); m.textContent = SIS.modo === 'simulacao' ? 'Simulação' : 'Paper trading'; m.className = 'modo ' + SIS.modo; } catch {}
  const ver = async () => { try { const r = await api('risco'); $('emerg').hidden = !r.emergencia.ativa; } catch {} };
  ver(); setInterval(ver, 15000);
  rota();
})();
