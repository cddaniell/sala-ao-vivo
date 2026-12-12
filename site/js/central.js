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
  try {
    const pz = await api('pausa-noticia'), hh = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    const txt = !pz.ligada ? 'desligada (PAUSA_NOTICIA=0)' : pz.ativa ? `ATIVA: ${pz.evento.titulo} (EUA) até ${hh(pz.ate)}${pz.liberada ? ` · liberada por ${pz.liberada.ator}: ${pz.liberada.motivo}` : ''}` : !pz.calendario.ok ? 'calendário indisponível: a proteção não consegue agir' : pz.proxima ? `inativa · próxima: ${pz.proxima.titulo} às ${hh(pz.proxima.t)} (pausa começa em ${pz.proxima.emMin} min)` : 'inativa · nenhum evento forte dos EUA nas próximas 6 h';
    const ap = el('div', 'acoes');
    if (pz.ativa) {
      const bl = el('button', pz.liberada ? 'ouro' : 'perigo', pz.liberada ? 'Reativar a pausa' : 'Liberar entradas durante esta pausa'); bl.disabled = trava;
      bl.onclick = async () => { let motivo = ''; if (!pz.liberada) { motivo = prompt('Motivo da liberação (obrigatório, fica no livro). Vale só até o fim desta pausa:', ''); if (motivo === null) return; } await acao('pausa-noticia', { liberar: !pz.liberada, motivo }); toast(pz.liberada ? 'Pausa reativada.' : 'Entradas liberadas até o fim desta pausa.'); rota(); };
      ap.append(bl);
    }
    p.append(cartao('Pausa por notícia', txt, el('p', 'sub', `Em evento forte dos EUA, a sala inteira para as entradas novas de ${pz.janela.antesMin} min antes até ${pz.janela.depoisMin} min depois. Posições abertas seguem as próprias regras. Calendário lido há ${pz.calendario.idadeMin ?? '—'} min.`), ap));
  } catch {}
  p.append(cartao('Emergência', em.ativa ? `ATIVA desde ${dataHora(em.desde)} · ${em.motivo}` : 'inativa', el('p', 'sub', 'Suspender novas ordens NÃO fecha posições. Encerrar posições é uma ação separada e exige confirmação.'), ac));
  p.append(kpis([['Patrimônio total', usd(d.patrimonio), `capital inicial ${usd(d.capitalTotal, 0)}`], ['Exposição total', usd(d.exposicaoTotal), `${pc(d.exposicaoPct)} do patrimônio (limite ${d.limites.exposicaoTotalPct}%)`, d.exposicaoPct * 100 > d.limites.exposicaoTotalPct * 0.8 ? 'dn' : ''],
    ['Posições abertas', String(d.posicoes), `limite ${d.limites.posicoesMax}`], ['Resultado do dia (sala)', sgn(d.totais.plDia || 0), `limite de perda ${d.limites.perdaDiariaTotalPct}%`, cls(d.totais.plDia || 0)], ['Resultado da semana', sgn(d.totais.plSemana || 0), `limite ${d.limites.perdaSemanalTotalPct}%`, cls(d.totais.plSemana || 0)], ['Alavancagem', '1×', 'só mercado à vista']]));
  p.append(cartao('Exposição por ativo', `limite por ativo: ${d.limites.exposicaoAtivoPct}% do patrimônio`, grafico(b => barras(b, Object.entries(d.exposicao).map(([k, v]) => ({ rotulo: ATIVOS[k] || k, valor: v, dica: pc(d.patrimonio ? v / d.patrimonio : 0) + ' do patrimônio' })), { fy: v => usd(v, 0), horizontal: true, cor: '#338ced' }))));
  const L = d.limites, f = el('div', 'form');
  const ROT = { perdaPorOpPct: ['Perda máxima por operação (% do patrimônio do robô)', 'reduz o tamanho da ordem até caber'], perdaDiariaRoboPct: ['Perda diária por robô (%)', ''], perdaSemanalRoboPct: ['Perda semanal por robô (%)', ''], drawdownRoboPct: ['Drawdown máximo por robô (%)', 'pausa o robô ao atingir'], perdaDiariaTotalPct: ['Perda diária da plataforma (%)', ''], perdaSemanalTotalPct: ['Perda semanal da plataforma (%)', ''], exposicaoAtivoPct: ['Exposição máxima por ativo (%)', ''], exposicaoTotalPct: ['Exposição total máxima (%)', ''], posicoesMax: ['Posições simultâneas (máx.)', ''], stopMaxPct: ['Stop máximo (%)', 'ordem sem stop é sempre bloqueada'], alvoMinPct: ['Take profit mínimo (%)', ''], perdasSeguidasMax: ['Perdas seguidas (máx.)', 'pausa o robô; volta só com autorização'] };
  const ins = Object.entries(ROT).map(([k, [t, aj]]) => { const l = el('label'); l.append(document.createTextNode(t)); const i = el('input'); i.type = 'number'; i.step = 'any'; i.value = L[k]; i.dataset.k = k; i.disabled = trava; l.append(i); if (aj) l.append(el('span', '', aj)); f.append(l); return i; });
  const chk = ['bloquearAnormal', 'bloquearLiquidezBaixa'].map(k => { const l = el('label'); l.style.flexDirection = 'row'; const i = el('input'); i.type = 'checkbox'; i.checked = L[k]; i.dataset.k = k; i.disabled = trava; l.append(i, document.createTextNode(k === 'bloquearAnormal' ? ' Não abrir em condições anormais' : ' Não abrir com liquidez reduzida')); f.append(l); return i; });
  const sv = el('button', 'ouro', 'Salvar limites'); sv.disabled = trava; sv.onclick = async () => { const m = {}; ins.forEach(i => m[i.dataset.k] = +i.value); chk.forEach(i => m[i.dataset.k] = i.checked); await acao('risco', { mudancas: m }); toast('Limites salvos e registrados na auditoria.'); rota(); };
  p.append(cartao('Limites de risco', 'valem para todos os robôs', f, sv));
  p.append(cartao('Robôs', '', tabela([{ t: 'Robô', v: r => linkRobo(r.id, r.nome) }, { t: 'Estado', v: r => selo(r.estado, NOME_EST[r.estado]) }, { t: 'Motivo', v: r => r.motivoPausa || '' }, { t: 'Hoje', v: r => sgn(r.plDia), c: r => cls(r.plDia), dir: 1 }, { t: 'Semana', v: r => sgn(r.plSemana), c: r => cls(r.plSemana), dir: 1 }, { t: 'DD atual', v: r => pc(r.ddAtual), dir: 1 }, { t: 'Risco no stop', v: r => usd(r.risco), dir: 1 }], d.robos)));
  const g = el('div', 'grade'); g.append(cartao('Ordens bloqueadas', 'últimas', listaEventos(d.bloqueios)), cartao('Pausas automáticas por risco', '', listaEventos(d.pausas))); p.append(g);
};

/* ---------- Gerenciador: configurar tudo, não só ver ---------- */
const ROT_QUAL = {
  filtroTendencia: ['Só comprar a favor da tendência maior', 'preço acima da média longa e média subindo. Evita comprar em mercado de queda'],
  tendenciaJanela: ['Tamanho da média longa (min)', '240 = 4 horas. Maior = mais seletivo'],
  alvoMinCustos: ['Alvo mínimo (× custo da operação)', ''],
  stopMinCustos: ['Stop mínimo (× custo da operação)', ''],
  maxOpsDiaRobo: ['Operações por dia por robô (máx.)', 'operar demais só paga taxa'],
  autoObservacao: ['Observação automática para quem perde de forma consistente', 'o robô para de operar e só estuda até achar uma regra que ganhe fora da amostra'],
  autoObsMinOps: ['…depois de quantas operações', ''],
  autoObsT: ['…com estatística t abaixo de', '−1,5 = perde de forma consistente; mais perto de 0 = mais rigoroso'],
  pesoAcerto: ['Peso da taxa de acerto no estudo', '0,004 padrão; maior = prefere regras que acertam mais'],
  estudoMin: ['Estudo a cada (min)', ''],
  esperaEntreOps: ['Espera mínima entre operações (s)', ''],
};
const ROT_RISCO = {
  perdaPorOpPct: ['Perda máxima por operação (% do patrimônio)', 'regra dos 1–2%: reduz o tamanho da ordem até caber'],
  perdaDiariaRoboPct: ['Perda diária por robô (%)', 'para o robô no dia'],
  perdasSeguidasDia: ['Perdas seguidas no dia que param o robô até amanhã', 'volta sozinho no dia seguinte'],
  perdaSemanalRoboPct: ['Perda semanal por robô (%)', ''],
  perdaMensalRoboPct: ['Perda mensal por robô (%)', 'regra dos 6% de Alexander Elder'],
  drawdownRoboPct: ['Queda máxima do pico por robô (%)', 'pausa; volta só com autorização'],
  perdasSeguidasMax: ['Perdas seguidas no total (máx.)', 'pausa; volta só com autorização'],
  perdaDiariaTotalPct: ['Perda diária da sala inteira (%)', ''],
  perdaSemanalTotalPct: ['Perda semanal da sala inteira (%)', ''],
  exposicaoAtivoPct: ['Exposição máxima por ativo (%)', ''],
  exposicaoTotalPct: ['Exposição total máxima (%)', ''],
  posicoesMax: ['Posições abertas ao mesmo tempo (máx.)', ''],
  stopMaxPct: ['Stop máximo (%)', 'ordem sem stop é sempre bloqueada'],
  alvoMinPct: ['Take profit mínimo (%)', ''],
  bloquearAnormal: ['Não abrir em condições anormais de mercado', ''],
  bloquearLiquidezBaixa: ['Não abrir com liquidez reduzida', ''],
};
const PERFIS = {
  conservador: { nome: 'Conservador', texto: 'poucas operações, só as melhores; arrisca pouco',
    q: { filtroTendencia: true, tendenciaJanela: 480, alvoMinCustos: 4, stopMinCustos: 2, maxOpsDiaRobo: 6, autoObservacao: true, autoObsMinOps: 15, autoObsT: -1, pesoAcerto: 0.008 },
    r: { perdaPorOpPct: 0.75, perdaDiariaRoboPct: 2, perdasSeguidasDia: 2, perdaSemanalRoboPct: 4, perdaMensalRoboPct: 6, drawdownRoboPct: 10, exposicaoTotalPct: 40 } },
  equilibrado: { nome: 'Equilibrado', texto: 'o padrão recomendado', q: null, r: null },
  agressivo: { nome: 'Agressivo', texto: 'mais operações e mais risco por operação',
    q: { filtroTendencia: true, tendenciaJanela: 120, alvoMinCustos: 2, stopMinCustos: 1.2, maxOpsDiaRobo: 25, autoObservacao: true, autoObsMinOps: 25, autoObsT: -2, pesoAcerto: 0.004 },
    r: { perdaPorOpPct: 2, perdaDiariaRoboPct: 5, perdasSeguidasDia: 4, perdaSemanalRoboPct: 10, perdaMensalRoboPct: 15, drawdownRoboPct: 20, exposicaoTotalPct: 70 } },
};
function campos(rot, valores, trava, extra = {}) {
  const f = el('div', 'form'), ins = [];
  for (const [k, [t, aj]] of Object.entries(rot)) {
    if (!(k in valores)) continue;
    const l = el('label'), i = el('input'); i.dataset.k = k; i.disabled = trava;
    if (typeof valores[k] === 'boolean') { l.classList.add('chk'); i.type = 'checkbox'; i.checked = valores[k]; l.append(i, document.createTextNode(' ' + t)); }
    else { i.type = 'number'; i.step = 'any'; i.inputMode = 'decimal'; i.value = valores[k]; l.append(document.createTextNode(t), i); }
    const a = extra[k] ? extra[k](valores[k]) : aj; if (a) { const sp = el('span', '', a); sp.dataset.ajuda = k; l.append(sp); }
    f.append(l); ins.push(i);
  }
  return { f, ins, ler: () => Object.fromEntries(ins.map(i => [i.dataset.k, i.type === 'checkbox' ? i.checked : +i.value])), por: k => ins.find(i => i.dataset.k === k) };
}
PAGINAS.gerenciador = async () => {
  const d = await api('gerenciador'), p = P(); p.textContent = '';
  const trava = !token();
  p.append(cab('Gerenciador', 'Configure como os robôs operam: qualidade das entradas, limites de risco e cada robô. Tudo é gravado na auditoria e vale na hora, inclusive nos estudos.'));
  if (trava) {
    const f = el('div', 'form'), l = el('label'), i = el('input'); i.type = 'password'; i.autocomplete = 'off'; l.append(document.createTextNode('Token de administração'), i, el('span', '', 'Está no config.env (ADMIN_TOKEN) ou em dados/admin-token.txt na VPS.')); f.append(l);
    const b = el('button', 'ouro', 'Liberar edição'); b.onclick = async () => { localStorage.setItem('centralToken', i.value.trim()); try { await acao('verificar'); toast('Edição liberada.'); rota(); } catch { localStorage.removeItem('centralToken'); } };
    p.append(cartao('Para editar, informe o token', 'sem o token a página só mostra os valores', f, b));
  }
  const custo = d.custoIdaVoltaPct, pcx = v => (v * custo).toFixed(2).replace('.', ',') + '%';
  p.append(el('div', 'info', `Custo de cada operação (ida e volta): ${custo.toFixed(2).replace('.', ',')}% (taxa de ${(d.taxa * 100).toFixed(2).replace('.', ',')}% + slippage de ${(d.slippage * 100).toFixed(2).replace('.', ',')}% em cada ponta). Uma operação só dá lucro se o preço andar mais do que isso.`));

  // perfis prontos
  const Q = campos(ROT_QUAL, d.qualidade, trava, { alvoMinCustos: v => `= alvo de pelo menos ${pcx(v)}`, stopMinCustos: v => `= stop de pelo menos ${pcx(v)}` });
  const Rk = campos(ROT_RISCO, d.risco, trava);
  for (const k of ['alvoMinCustos', 'stopMinCustos']) Q.por(k)?.addEventListener('input', e => { const s = e.target.parentElement.querySelector('[data-ajuda]'); if (s) s.textContent = `= ${k === 'alvoMinCustos' ? 'alvo' : 'stop'} de pelo menos ${pcx(+e.target.value || 0)}`; });
  const pf = el('div', 'acoes');
  for (const [k, x] of Object.entries(PERFIS)) {
    const b = el('button', k === 'equilibrado' ? 'ouro' : '', x.nome); b.title = x.texto; b.disabled = trava;
    b.onclick = async () => {
      if (!confirm(`Aplicar o perfil ${x.nome} (${x.texto})? Os valores de qualidade e risco serão trocados e registrados na auditoria.`)) return;
      await acao('qualidade', { mudancas: x.q || d.qualidadePadrao }); await acao('risco', { mudancas: x.r || d.riscoPadrao });
      toast(`Perfil ${x.nome} aplicado.`); rota();
    };
    pf.append(b);
  }
  p.append(cartao('Perfis prontos', 'um toque para configurar tudo de uma vez', el('p', 'sub', 'Conservador: poucas operações, só as melhores. Equilibrado: o padrão recomendado. Agressivo: mais operações e mais risco.'), pf));

  const sq = el('button', 'ouro', 'Salvar qualidade'); sq.disabled = trava;
  sq.onclick = async () => { await acao('qualidade', { mudancas: Q.ler() }); toast('Qualidade das entradas salva.'); rota(); };
  const rq = el('button', '', 'Voltar ao padrão'); rq.disabled = trava; rq.onclick = async () => { await acao('qualidade', { mudancas: d.qualidadePadrao }); toast('Padrão restaurado.'); rota(); };
  const aq = el('div', 'acoes'); aq.append(sq, rq);
  p.append(cartao('Qualidade das entradas', 'o que faz um robô entrar ou ficar de fora', Q.f, aq));

  const sr = el('button', 'ouro', 'Salvar limites de risco'); sr.disabled = trava;
  sr.onclick = async () => { await acao('risco', { mudancas: Rk.ler() }); toast('Limites de risco salvos.'); rota(); };
  const rr = el('button', '', 'Voltar ao padrão'); rr.disabled = trava; rr.onclick = async () => { await acao('risco', { mudancas: d.riscoPadrao }); toast('Padrão restaurado.'); rota(); };
  const ar = el('div', 'acoes'); ar.append(sr, rr);
  p.append(cartao('Limites de risco', 'o motor de risco aplica a todos os robôs; eles não conseguem mudar', Rk.f, ar));

  // cada robô
  const lista = el('div', 'gerRobos');
  for (const r of d.robos) {
    const c = el('details', 'gerRobo'); c.style.setProperty('--c', r.cor);
    const t = el('summary', 'gerTopo'); t.append(el('b', '', r.nome), el('span', 'selo ' + r.estado, NOME_EST[r.estado] || r.estado), el('small', '', `${r.sala} · ${r.estrategia} · hoje ${r.opsHoje} op. ${sgn(r.plHoje)}`)); c.append(t);
    const lk = el('a', '', 'Abrir ficha completa do robô'); lk.href = '#/robos/' + r.id; c.append(lk);
    if (r.motivo) c.append(el('p', 'sub', (r.auto ? 'Automático: ' : '') + r.motivo));
    const f = el('div', 'form'), sel = el('select'); sel.disabled = trava;
    for (const [k, n] of Object.entries(NOME_EST)) { const o = el('option', '', n); o.value = k; o.selected = r.estado === k; sel.append(o); }
    const ls = el('label'); ls.append(document.createTextNode('Estado'), sel); f.append(ls);
    const num = (rot, k, aj) => { const l = el('label'), i = el('input'); i.type = 'number'; i.step = 'any'; i.inputMode = 'decimal'; i.placeholder = 'sem limite'; i.value = r[k] ?? ''; i.dataset.k = k; i.disabled = trava; l.append(document.createTextNode(rot), i); if (aj) l.append(el('span', '', aj)); f.append(l); return i; };
    const ins = [num('Capital máximo por ordem (US$)', 'capitalMax'), num('Operações por dia (máx.)', 'maxOpsDia'), num('Perda máxima no dia (US$)', 'perdaDiariaMax'), num('Meta de lucro do dia (US$)', 'metaLucroDia', 'ao bater, para de abrir posição no dia')];
    const b = el('button', 'ouro', 'Salvar'); b.disabled = trava;
    b.onclick = async () => { const m = { estado: sel.value }; ins.forEach(i => m[i.dataset.k] = i.value === '' ? null : +i.value); if (sel.value === 'pausado') m.motivo = 'pausa pelo Gerenciador'; await acao(`robos/${r.id}/controle`, { mudancas: m }); toast(`${r.nome} atualizado.`); rota(); };
    c.append(f, b); lista.append(c);
  }
  p.append(cartao('Cada robô', 'estado e limites individuais (somam-se aos limites gerais)', lista));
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

/* ================= Central de Diagnóstico ================= */
const CLASSE = { fato: ['Fato comprovado', 'fato'], evidencia: ['Evidência observada', 'evid'], hipotese: ['Hipótese', 'hip'], insuficiente: ['Informação insuficiente', 'insuf'], recomendacao: ['Recomendação', 'rec'] };
const SIT = { degradando: ['Degradando', 'neg'], atencao: ['Atenção', 'pausado'], estavel: ['Estável', 'ativo'], 'amostra-pequena': ['Amostra pequena', 'imp'], 'sem-dados': ['Sem dados', 'imp'] };
const SEVC = { 'Crítico': 'sev3', 'Importante': 'sev2', 'Atenção': 'sev1', 'Informativo': 'sev0' };
const classe = c => { const [t, k] = CLASSE[c] || [c, 'insuf']; return el('span', 'cls ' + k, t); };
const ABAS = [['visao', 'Visão geral'], ['estrutura', 'Estrutura e escalação'], ['robos', 'Robôs'], ['coletivo', 'Correlação'], ['tecnico', 'Auditoria técnica'], ['mercado', 'Mercado'], ['laboratorio', 'Laboratório'], ['versoes', 'Versões'], ['supervisor', 'Supervisor'], ['relatorio', 'Relatório diário'], ['tempo', 'Linha do tempo']];
function abasDiag(atual) {
  const n = el('nav', 'abas'); n.setAttribute('aria-label', 'Seções do diagnóstico');
  for (const [k, t] of ABAS) { const a = el('a', '', t); a.href = '#/diagnostico/' + k; if (k === atual) a.setAttribute('aria-current', 'page'); n.append(a); }
  return n;
}
function afirmacao(x) {
  const d = el('div', 'afirm ' + (CLASSE[x.classe]?.[1] || ''));
  const h = el('div', 'afirmCab'); h.append(classe(x.classe)); if (x.pergunta) h.append(el('b', '', x.pergunta)); if (x.origem) h.append(el('small', '', x.origem + (x.questiona ? ' · questiona: ' + x.questiona : '')));
  d.append(h, el('p', '', x.texto));
  if (x.ops?.length) { const o = el('div', 'opsCit'); o.append(el('small', '', 'Operações citadas:')); for (const id of x.ops) { const a = el('a', '', id.length > 26 ? '…' + id.slice(-24) : id); a.href = '#/op/' + encodeURIComponent(id); o.append(a); } d.append(o); }
  return d;
}
let DIAG = null;
async function diag(forcar) { if (!DIAG || forcar || Date.now() - DIAG._t > 55000) { DIAG = await api('diagnostico'); DIAG._t = Date.now(); } return DIAG; }

PAGINAS.diagnostico = async (arg) => {
  const [aba, id] = (arg || 'visao').split(':'), p = P(); p.textContent = '';
  const atualizar = el('button', '', 'Atualizar'); atualizar.onclick = async () => { await diag(true); rota(); };
  p.append(cab('Central de Diagnóstico', 'Por que os robôs estão perdendo: análise das operações registradas no livro, com evidências, testes estatísticos e a classe de cada afirmação. Só lê: nenhuma estratégia é alterada daqui sem autorização.', atualizar));
  p.append(abasDiag(aba === 'robo' ? 'robos' : aba));
  const leg = el('div', 'legenda'); for (const k of ['fato', 'evidencia', 'hipotese', 'insuficiente']) leg.append(classe(k)); p.append(leg);
  const f = DIAGS[aba] || DIAGS.visao; await f(p, id);
};
const DIAGS = {};
DIAGS.visao = async p => {
  const d = await diag(), v = d.visao;
  p.append(kpis([
    ['Robôs monitorados', String(v.monitorados), `${v.suspensos} suspensos/pausados`], ['Lucrativos', String(v.lucrativos), 'no histórico do livro', 'up'], ['No prejuízo', String(v.prejuizo), 'no histórico do livro', v.prejuizo ? 'dn' : ''],
    ['Degradando', String(v.degradando), 'piora estatisticamente significativa', v.degradando ? 'dn' : ''], ['Operações analisadas', v.operacoes.toLocaleString('pt-BR'), `${v.operacoes24h} nas últimas 24 h`],
    ['Taxa de acerto', pc(v.acerto), `24 h: ${pc(v.acerto24h)}`], ['Resultado líquido', sgn(v.liquido), `24 h: ${sgn(v.liquido24h)}`, cls(v.liquido)], ['Drawdown atual', pc(v.drawdownAtual), 'patrimônio × pico (soma dos robôs)'],
    ['Maior sequência de perdas', String(v.maiorSequencia), 'entre todos os robôs'], ['Custo operacional', usd(v.custos), `24 h: ${usd(v.custos24h)}`, 'dn'], ['Estratégias degradando', String(v.estrategiasDegradando.length), v.estrategiasDegradando.map(x => x.nome).join(', ') || 'nenhuma'],
    ['Problemas técnicos', String(v.problemasTecnicos), 'importantes ou críticos', v.problemasTecnicos ? 'dn' : ''],
  ]));
  const geral = n => n.origem !== 'diagnóstico individual';
  const top = [...d.supervisor.filter(n => geral(n) && !/martingale|Ainda não há conflitos/.test(n.texto)), ...d.supervisor.filter(n => !geral(n))].slice(0, 5);
  if (top.length) p.append(cartao('Principais conclusões do supervisor', 'confrontadas entre os módulos', ...top.map(afirmacao)));
  const g = el('div', 'grade');
  g.append(cartao('Resultado e custos por dia', 'barras: resultado líquido · dica: custos pagos', grafico(b => barras(b, v.porDia.map(x => ({ rotulo: x.dia.slice(5).split('-').reverse().join('/'), rotuloLongo: x.dia, valor: x.resultado, dica: `${x.n} operações · custos ${usd(x.custos)}` })), { fy: v => sgn(v), polaridade: true }))));
  const c = v.custoAtual;
  g.append(cartao('Acerto mínimo para empatar, por robô', `custo atual de ida e volta: ${num(c.idaEVoltaPct, 2)}% (taxa ${num(c.taxaPct, 2)}% + slippage ${num(c.slippagePct, 3)}% por lado)`,
    el('p', 'sub', 'Fato aritmético a partir do alvo e do stop configurados: com custo fixo por operação, alvos pequenos exigem taxa de acerto muito alta só para empatar.'),
    tabela([{ t: 'Robô', v: x => linkDiag(x.id, x.nome) }, { t: 'Alvo / stop', v: x => `${num(x.alvo, 2)}% / ${num(x.stop, 2)}%`, dir: 1 }, { t: 'Sem slippage', v: x => x.semSlippage == null ? 'impossível' : pc(x.semSlippage, 0), dir: 1 }, { t: 'Custo atual', v: x => x.atual == null ? 'impossível' : pc(x.atual, 0), c: x => x.atual == null || x.atual > 0.75 ? 'dn' : '', dir: 1 }],
      [...d.equilibrio].sort((a, b) => (b.atual ?? 2) - (a.atual ?? 2)))));
  p.append(g);
  p.append(cartao('Situação de cada robô', 'clique para o diagnóstico completo', tabelaRobosDiag(d.robos)));
  p.append(el('p', 'sub', `Gerado em ${dataHora(d.geradoEm)} em ${d.ms} ms · modo ${d.modo} · fonte de preços ${d.fonte}.`));
};
const linkDiag = (id, nome) => { const a = el('a', '', nome); a.href = '#/diagnostico/robo:' + id; a.onclick = e => e.stopPropagation(); return a; };
function tabelaRobosDiag(rs) {
  const ord = { degradando: 0, atencao: 1, estavel: 2, 'amostra-pequena': 3, 'sem-dados': 4 };
  return tabela([{ t: 'Robô', v: r => bolaNome(r.nome, r.cor) }, { t: 'Situação', v: r => selo(SIT[r.situacao][1], SIT[r.situacao][0]) }, { t: 'Estratégia', v: r => r.estrategia }, { t: 'Piora desde', v: r => r.inicioPiora ? dataHora(r.inicioPiora) : '—' },
    { t: 'Recente', v: r => `${r.recente.n} op. · ${sgn(r.recente.liquido)}`, c: r => cls(r.recente.liquido), dir: 1 }, { t: 'Total', v: r => `${r.total.n} op. · ${sgn(r.total.liquido)}`, c: r => cls(r.total.liquido), dir: 1 },
    { t: 'Recomendação', v: r => r.recomendacao ? r.recomendacao.nome : '—' }], [...rs].sort((a, b) => ord[a.situacao] - ord[b.situacao] || a.recente.liquido - b.recente.liquido), r => location.hash = '#/diagnostico/robo:' + r.id);
}
DIAGS.robos = async p => { const d = await diag(); p.append(cartao('Diagnóstico individual', 'ordenado pela gravidade', tabelaRobosDiag(d.robos))); };
DIAGS.robo = async (p, id) => {
  const d = await api('diagnostico/robo/' + id), m = d.metricas;
  const mig = el('div', 'migalha'); const a = el('a', '', 'Robôs'); a.href = '#/diagnostico/robos'; mig.append(a, document.createTextNode(' / ' + d.nome)); p.append(mig);
  const h = el('div', 'filtros'); h.append(el('h2', '', d.nome), selo(SIT[d.situacao][1], SIT[d.situacao][0])); const lr = el('a', 'fraco', 'abrir página do robô ↗'); lr.href = '#/robos/' + id; h.append(lr); p.append(h);
  p.append(kpis([['Operações', String(m.total.n), `${m.recente.n} na janela recente`], ['Resultado total', sgn(m.total.liquido), '', cls(m.total.liquido)], [`Resultado (${d.janela})`, sgn(m.recente.liquido), `antes: ${sgn(m.anterior.liquido)}`, cls(m.recente.liquido)],
    ['Acerto', pc(m.total.acerto), `recente ${pc(m.recente.acerto)} · antes ${pc(m.anterior.acerto)}`], ['Profit factor', pf(m.total.profitFactor), `recente ${pf(m.recente.profitFactor)}`], ['Expectativa', sgn(m.total.expectativa), 'por operação', cls(m.total.expectativa)],
    ['Payoff', num(m.total.payoff), 'ganho médio / perda média'], ['Drawdown máximo', pc(m.total.ddMax), usd(m.total.ddMaxUsd)], ['Perdas seguidas', `${d.seqAtual} agora`, `máximo ${m.total.perdasSeguidas}`], ['Duração média', dur(m.total.duracaoMedia), ''],
    ['Custos pagos', usd(m.total.taxas), d.custos?.slippage != null ? `slippage ${usd(d.custos.slippage)} (7 dias)` : ''], ['Sharpe', m.total.sharpe == null ? '30+ op.' : num(m.total.sharpe), 'por operação']]));
  p.append(cartao('As 9 perguntas', 'respostas automáticas com evidência — hipótese nunca aparece como fato', ...d.perguntas.map(afirmacao)));
  const recs = el('div', 'recs');
  for (const r of d.recomendacoes || []) {
    const c = el('div', 'rec'); const t = el('div', 'afirmCab'); t.append(classe('recomendacao'), el('b', '', r.nome), el('small', '', 'confiança ' + r.confianca + (r.exigeAutorizacao ? ' · exige autorização' : '')));
    c.append(t, ficha([['Problema', r.problema], ['Evidência', r.evidencia], ['Causa provável', r.causa], ['Ação recomendada', r.acao], ['Riscos', r.riscos], ['Como validar', r.validacao]])); recs.append(c);
  }
  p.append(cartao('Recomendações', 'nenhuma aumenta risco; aplicar é decisão da administração (controles do robô ou laboratório)', recs));
  const g = el('div', 'grade');
  const bar = (l, rot) => grafico(b => barras(b, l.map(x => ({ rotulo: rot ? rot(x) : String(x.rotulo ?? x.chave), valor: x.liquido, dica: `${x.n} op. · acerto ${pc(x.acerto, 0)} · custos ${usd(x.custos)}` })), { fy: v => sgn(v), polaridade: true, horizontal: l.length > 0 && l.length <= 12 }));
  g.append(cartao('Resultado por hora (Brasília)', 'hora da entrada', grafico(b => barras(b, d.porHora.map(x => ({ rotulo: x.rotulo, valor: x.liquido, dica: `${x.n} op. · acerto ${pc(x.acerto, 0)}` })), { fy: v => sgn(v), polaridade: true }))));
  g.append(cartao('Resultado por ativo', '', bar(d.porAtivo)), cartao('Resultado por estratégia', '', bar(d.porEstrategia)), cartao('Resultado por regime de mercado', 'regime na entrada', bar(d.porRegime)), cartao('Resultado por motivo de saída', '', bar(d.porMotivo)), cartao('Resultado por versão', '', bar(d.porVersao, x => 'v' + x.chave)));
  p.append(g);
};
DIAGS.coletivo = async p => {
  const d = await diag(), c = d.coletivo;
  p.append(cartao('Conclusões coletivas', `${Math.round(c.fracaoPiorou * 100)}% dos robôs com amostra pioraram`, ...c.conclusoes.map(afirmacao)));
  const box = el('div', 'mapa');
  if (c.ids.length < 2 || !c.matriz.length) box.append(el('p', 'gVazio', 'Ainda não há robôs com operações nas mesmas horas suficientes (6+) para medir correlação.'));
  else {
    const ids = c.ids.filter(id => c.matriz.some(m => m.a === id || m.b === id)), t = el('table', 'calor'), hd = el('tr'); hd.append(el('th'));
    for (const id of ids) { const th = el('th', '', c.nomes[id]); th.title = c.nomes[id]; hd.append(th); }
    const th = el('thead'); th.append(hd); t.append(th); const tb = el('tbody');
    for (const a of ids) { const tr = el('tr'); tr.append(el('th', '', c.nomes[a])); for (const b of ids) { const m = c.matriz.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)); const td = el('td'); if (a === b) td.className = 'diag'; else if (m) { const v = m.r; td.style.background = v >= 0 ? `rgba(231,102,36,${Math.min(1, Math.abs(v)) * 0.85})` : `rgba(51,140,237,${Math.min(1, Math.abs(v)) * 0.85})`; td.textContent = v.toFixed(2).replace('.', ','); td.title = `${c.nomes[a]} × ${c.nomes[b]}: r = ${v.toFixed(2)} em ${m.n} horas (${m.ambos} com os dois operando)`; } tr.append(td); } tb.append(tr); }
    t.append(tb); box.append(t);
  }
  p.append(cartao('Mapa de correlação dos robôs', 'correlação do resultado por hora, últimos 7 dias · laranja: ganham e perdem juntos · azul: movem ao contrário', box));
  const g = el('div', 'grade3'), lst = (l, rot) => { const u = el('ul', 'lista'); if (!l.length) u.append(el('li', '', 'Nada em comum entre os robôs em piora.')); for (const x of l.slice(0, 8)) { const li = el('li', '', `${rot ? rot(x.chave) : x.chave}`); li.append(el('small', '', `${x.n} de ${x.de} robôs em piora`)); u.append(li); } return u; };
  g.append(cartao('Estratégias em comum', '', lst(c.comum.estrategias)), cartao('Ativos em comum', '', lst(c.comum.ativos, k => ATIVOS[k] || k)), cartao('Horários com perda em comum', '', lst(c.comum.horas)));
  p.append(g);
  p.append(cartao('Início da piora', c.simultaneo.n >= 3 ? `${c.simultaneo.n} robôs na mesma janela de 6 h` : 'sem início simultâneo relevante', tabela([{ t: 'Robô', v: x => linkDiag(x.id, x.nome) }, { t: 'Piora detectada a partir de', v: x => dataHora(x.t) }], c.inicios)));
};
DIAGS.estrutura = async p => {
  const [e, esc, ap, cc] = await Promise.all([api('diagnostico/experimentos-estrutura'), api('diagnostico/escalacao'), api('diagnostico/aprovacoes'), api('diagnostico/candidatas-corte')]);
  p.append(kpis([['Objetivo ativo', esc.objetivo === 'lucro' ? 'Lucro' : 'Acerto', esc.objetivo === 'lucro' ? 'expectativa e fator de lucro' : 'taxa de acerto (original)', ''],
    ['Titulares', `${esc.titulares.length}/${esc.vagas}`, 'operam com o dinheiro simulado', esc.titulares.length ? 'up' : ''],
    ['Em treino', String(esc.robos.length - esc.titulares.length), 'operações virtuais, sem dinheiro', ''],
    ['Trocas de versão (7 dias)', String(ap.versoes.trocas), `${ap.versoes.resumo.passariamNoRigor} passariam no rigor atual`, '']]));
  if (e.calculando) p.append(cartao('Comparativo de estrutura', 'calculando', el('p', 'sub', e.texto)));
  else p.append(cartao('Comparativo de estrutura', 'regra atual de cada robô · só muda tempo gráfico e saída por sinal · backtest fora da amostra com velas reais',
    el('p', 'sub', e.metodo), tabela([{ t: 'Classe', v: x => classe(x.classe) }, { t: 'Combinação', v: x => `${x.tf} min · ${x.saiSinal ? 'com' : 'sem'} saída por sinal` }, { t: 'Op. fora', v: x => `${x.operacoesFora} (${x.mediaOperacoesFora}/robô)` },
      { t: 'Acerto fora', v: x => pc(x.acertoFora) }, { t: 'Expectativa/op', v: x => x.expForaPct == null ? '—' : x.expForaPct.toFixed(3).replace('.', ',') + '%' }, { t: 'Lucro nos 2 trechos', v: x => `${x.robosLucroNosDoisTrechos}/${x.robos}` },
      { t: 'Passam no rigor (acerto · lucro)', v: x => `${x.passamRigorAcerto} · ${x.passamRigorLucro}` }, { t: 'Melhor que o atual', v: x => x.melhorQueAtualEm || '—' }, { t: 'Leitura', v: x => x.leitura }], e.resumo)));
  p.append(cartao('Escalação', 'quem opera com dinheiro simulado e o que falta para os outros', tabela([{ t: '', v: x => x.titular ? '★' : '' }, { t: 'Robô', v: x => `${x.nome} v${x.versao}` }, { t: 'Ao vivo', v: x => `${x.vivo.n} op (${x.vivo.reais} reais, ${x.vivo.virtuais} treino)` }, { t: 'Acerto', v: x => pc(x.vivo.acerto) }, { t: 'Expectativa', v: x => (x.vivo.media * 100).toFixed(3).replace('.', ',') + '%' }, { t: 't', v: x => x.vivo.t.toFixed(2) }, { t: 'O que falta', v: x => x.motivos.join('; ') || 'nada' }], [...esc.robos].sort((a, b) => (b.titular - a.titular) || (b.vivo.t - a.vivo.t)))));
  p.append(cartao('Candidatas a corte', cc.criterio, tabela([{ t: 'Classe', v: x => classe(x.classe) }, { t: 'Robô', v: x => x.nome }, { t: 'Ativo', v: x => x.ativo }, { t: 'Família', v: x => x.familia }, { t: 'Operações', v: x => String(x.n) }, { t: 'Líquido', v: x => 'US$ ' + x.liquido }, { t: 't', v: x => String(x.t) }, { t: 'Corte?', v: x => x.corte ? 'candidata' : '—' }], cc.itens.slice(0, 30))));
  p.append(cartao('Como as aprovações foram feitas (7 dias)', ap.criterioAtual, el('p', 'sub', `Ideias: ${ap.ideias.testadas} testadas, ${ap.ideias.aprovadas} aprovadas com mediana de ${ap.ideias.aprovadasResumo.medianaOps} operações (${ap.ideias.aprovadasResumo.medianaFora} fora da amostra); ${ap.ideias.aprovadasResumo.passariamNoRigor} passariam no rigor atual. Versões: ${ap.versoes.trocas} trocas, mediana de ${ap.versoes.resumo.medianaOps} operações (${ap.versoes.resumo.medianaFora} fora da amostra); ${ap.versoes.resumo.passariamNoRigor} passariam.`)));
};
DIAGS.tecnico = async p => {
  const d = await diag(), a = d.auditoria;
  p.append(kpis(Object.entries(a.contagem).reverse().map(([k, n]) => [k, String(n), 'achados', n && (k === 'Crítico' || k === 'Importante') ? 'dn' : ''])));
  p.append(cartao('Achados da auditoria técnica', 'data · robô · descrição · evidência · gravidade', tabela([{ t: 'Gravidade', v: x => el('span', 'sev ' + SEVC[x.severidade], x.severidade) }, { t: 'Data', v: x => dataHora(x.t) }, { t: 'Robô', v: x => x.robo || 'geral' }, { t: 'Descrição', v: x => x.descricao }, { t: 'Evidência', v: x => { const s = el('span', '', x.evidencia); if (x.ops?.length) { s.append(document.createTextNode(' ')); for (const id of x.ops) { const l = el('a', '', '↗'); l.href = '#/op/' + encodeURIComponent(id); l.title = id; s.append(l, document.createTextNode(' ')); } } return s; } }], a.achados)));
  const g = el('div', 'grade'), ul = l => { const u = el('ul', 'lista'); for (const x of l) u.append(el('li', '', x)); return u; };
  g.append(cartao('O que foi verificado', '', ul(a.verificados)), cartao('O que não dá para verificar aqui', 'sem integração real, nada é simulado', ul(a.naoVerificavel)));
  p.append(g);
};
DIAGS.mercado = async p => {
  const d = await diag(), m = d.mercado;
  p.append(cartao('Mudanças detectadas', 'últimas 24 h × período anterior disponível', ...m.mudancas.map(afirmacao), el('p', 'sub', 'Volume: ' + m.volume)));
  const g = el('div', 'grade');
  for (const [k, a] of Object.entries(m.ativos)) {
    if (!a.suficiente) { g.append(cartao(ATIVOS[k] || k, '', el('p', 'gVazio', `Só ${a.n} velas: insuficiente para medir o regime.`))); continue; }
    const tab = tabela([{ t: 'Bloco de 4 h', v: b => dataHora(b.t) }, { t: 'Regime', v: b => b.rotulo + (b.choque ? ' · choque de volatilidade' : '') }, { t: 'Retorno', v: b => pct(b.ret), c: b => cls(b.ret), dir: 1 }, { t: 'Vol. 1 min', v: b => pc(b.vol, 3), dir: 1 }, { t: 'Romp. falsos', v: b => `${b.falsos}/${b.rompimentos}`, dir: 1 }], [...a.blocos].reverse().slice(0, 12));
    g.append(cartao(ATIVOS[k] || k, `${a.blocos.length} blocos de 4 h · ${dataHora(a.de)} a ${dataHora(a.ate)}`, grafico(b => linha(b, a.blocos.map(x => ({ x: x.t, y: x.vol * 100 })), { fy: v => num(v, 3) + '%', rotulo: 'volatilidade por bloco' })), tab));
  }
  p.append(g);
  p.append(cartao('Correlação entre ativos', 'retornos de 5 min', tabela([{ t: 'Par', v: c => `${c.a} × ${c.b}` }, { t: 'Antes', v: c => c.anterior == null ? '—' : num(c.anterior), dir: 1 }, { t: 'Últimas 24 h', v: c => c.recente == null ? '—' : num(c.recente), dir: 1 }, { t: '', v: c => c.mudou ? 'mudou' : '', c: c => c.mudou ? 'dn' : '' }], m.correlacao)));
};
DIAGS.laboratorio = async p => {
  const d = await api('diagnostico/laboratorio'), dg = await diag(), trava = !token();
  const f = el('div', 'form'), lr = el('label'), sr = el('select'); lr.append(document.createTextNode('Robô'), sr);
  for (const r of [...dg.robos].sort((a, b) => ({ degradando: 0, atencao: 1 }[a.situacao] ?? 2) - ({ degradando: 0, atencao: 1 }[b.situacao] ?? 2))) { const o = el('option', '', `${r.nome} — ${SIT[r.situacao][0]}`); o.value = r.id; sr.append(o); }
  const lt = el('label'), st = el('select'); lt.append(document.createTextNode('Experimento'), st); for (const [k, t] of Object.entries(d.tipos)) { const o = el('option', '', t.nome); o.value = k; o.title = t.justificativa; st.append(o); }
  const just = el('span'); lt.append(just); const upd = () => just.textContent = d.tipos[st.value].justificativa; st.onchange = upd; upd();
  f.append(lr, lt);
  const b = el('button', 'ouro', 'Rodar experimento isolado'); b.disabled = trava; b.onclick = async () => { b.disabled = true; b.textContent = 'Rodando backtest…'; try { const r = await acao('diagnostico/experimento', { robo: sr.value, tipo: st.value }); toast(`${r.id} concluído.`); rota(); } finally { b.disabled = false; b.textContent = 'Rodar experimento isolado'; } };
  const ac = el('div', 'acoes'); ac.append(b); if (trava) ac.append(el('span', 'trava', 'Informe o token em Configurações para rodar experimentos.'));
  p.append(cartao('Laboratório de recuperação', 'isolado da produção: a regra em uso pelo robô não muda', el('p', 'sub', 'Cada variante ganha uma versão identificável. Backtest com o custo atual, validação em dois trechos fora da amostra e, se aprovada, acompanhamento em dados novos (sombra) antes de qualquer promoção — que exige autorização e fica registrada.'), f, ac));
  if (!d.experimentos.length) p.append(el('p', 'gVazio', 'Nenhum experimento rodado ainda.'));
  for (const e of d.experimentos) {
    const rows = [{ versao: `original v${e.original.versao}`, mudanca: '—', ...e.antes, custo: e.dados.custoPorLado }, ...e.variantes.map(v => ({ versao: v.versao, mudanca: v.mudanca, ...v.depois, custo: v.custoPorLado, aprovada: v.aprovada, conclusao: v.conclusao, v }))];
    const tab = tabela([{ t: 'Versão', v: x => x.versao }, { t: 'Mudança', v: x => x.mudanca }, { t: 'Custo/lado', v: x => pc(x.custo, 2), dir: 1 }, { t: 'Treino', v: x => pct(x.retTreino), c: x => cls(x.retTreino), dir: 1 }, { t: 'Fora B', v: x => pct(x.retForaB), c: x => cls(x.retForaB), dir: 1 }, { t: 'Fora C', v: x => pct(x.retForaC), c: x => cls(x.retForaC), dir: 1 },
      { t: 'Operações', v: x => `${x.trades} (${x.tradesFora} fora)`, dir: 1 }, { t: 'Acerto', v: x => pc(x.acerto, 0), dir: 1 }, { t: 'PF fora', v: x => `${pf(x.pfForaB)} / ${pf(x.pfForaC)}`, dir: 1 }, { t: 'Queda máx.', v: x => pc(x.quedaMax), dir: 1 }], rows);
    const concl = el('ul', 'lista'); for (const v of e.variantes) { const li = el('li', '', `${v.versao}: ${v.conclusao}`); if (v.aprovada && !trava) { const bp = el('button', '', 'Verificar promoção em paper…'); bp.onclick = async () => { const mot = prompt('Exige ensaio prospectivo da mesma versão nos dois dias. Motivo da promoção (fica na auditoria). Depois digite PROMOVER na próxima caixa.'); if (!mot) return; if (prompt('Digite PROMOVER para confirmar') !== 'PROMOVER') return; await acao('diagnostico/promover', { experimento: e.id, versao: v.versao, motivo: mot, confirmar: 'PROMOVER' }); toast('Versão promovida e registrada.'); rota(); }; li.append(document.createTextNode(' '), bp); } concl.append(li); }
    const som = el('ul', 'lista'); for (const s of e.acompanhamento || []) som.append(el('li', '', s.pronto ? `${s.versao} em sombra há ${s.minutos} min: experimental ${pct(s.experimental.ret)} (${s.experimental.trades} op.) × original ${pct(s.original.ret)} (${s.original.trades} op.)` : `${s.versao}: ${s.texto}`));
    const cui = el('details'); cui.append(el('summary', '', 'Dados, período e cuidados (sobreajuste, custos, qualidade dos dados)')); const ul = el('ul', 'lista'); for (const x of [`Ativo ${e.dados.ativo}, ${e.dados.velas} velas de 1 min, de ${dataHora(e.dados.de)} a ${dataHora(e.dados.ate)}. ${e.dados.metodo}.`, `Regra original: ${e.original.regra}`, ...e.cuidados]) ul.append(el('li', '', x)); cui.append(ul);
    p.append(cartao(`${e.id} · ${e.nome} · ${e.roboNome}`, `${dataHora(e.criadoEm)} · ${e.justificativa}`, tab, concl, (e.acompanhamento || []).length ? som : el('span'), cui));
  }
};
DIAGS.versoes = async (p, id) => {
  const dg = await diag(); id ||= dg.robos.find(r => r.situacao === 'degradando')?.id || dg.robos[0]?.id;
  const s = el('select'); for (const r of dg.robos) { const o = el('option', '', r.nome); o.value = r.id; if (r.id === id) o.selected = true; s.append(o); } s.onchange = () => location.hash = '#/diagnostico/versoes:' + s.value;
  const d = await api('diagnostico/versoes/' + id), trava = !token();
  const linhas = d.versoes.map(v => ({ ...v, m: v.metricas }));
  p.append(cartao(`Comparador de versões — ${d.nome}`, `versão atual v${d.atual}: ${d.regra || ''}`, s, tabela([
    { t: 'Versão', v: v => `v${v.versao}${v.atual ? ' (atual)' : ''}` }, { t: 'Operações', v: v => String(v.m.n), dir: 1 }, { t: 'Resultado', v: v => sgn(v.m.liquido), c: v => cls(v.m.liquido), dir: 1 }, { t: 'Rentab.', v: v => pct(v.m.liquido / 1000), dir: 1 },
    { t: 'Acerto', v: v => pc(v.m.acerto, 0), dir: 1 }, { t: 'PF', v: v => pf(v.m.profitFactor), dir: 1 }, { t: 'DD máx.', v: v => pc(v.m.ddMax), dir: 1 }, { t: 'Consistência (t)', v: v => num(v.m.tstat), dir: 1 }, { t: 'Custos', v: v => usd(v.m.taxas), dir: 1 },
    { t: 'Fora da amostra (backtest)', v: v => v.backtest ? `${pct(v.backtest.retB)} / ${pct(v.backtest.retC)}` : '—', dir: 1 }, { t: 'Estabilidade (1ª × 2ª metade)', v: v => v.estabilidade ? `${sgn(v.estabilidade.primeiraMetade)} → ${sgn(v.estabilidade.segundaMetade)}` : '—', dir: 1 },
    { t: '', v: v => { if (v.atual || !v.temGenoma) return v.temGenoma ? '' : 'regra não registrada'; const b = el('button', '', 'Restaurar…'); b.disabled = trava; b.onclick = async () => { const mot = prompt(`Motivo para restaurar a v${v.versao} (fica na auditoria):`); if (!mot) return; if (prompt('Digite RESTAURAR para confirmar') !== 'RESTAURAR') return; await acao('diagnostico/restaurar', { robo: id, versao: v.versao, motivo: mot, confirmar: 'RESTAURAR' }); toast('Versão restaurada como nova versão e registrada.'); rota(); }; return b; } },
  ], linhas), el('p', 'sub', 'Restaurar cria uma NOVA versão com a regra antiga (nada é apagado) e exige token, motivo e confirmação. O estudo mantém a regra e compara candidatas em simulação.')));
  p.append(cartao('Registro de versões', '', listaEventos(d.eventos)));
};
DIAGS.supervisor = async p => {
  const d = await diag();
  p.append(cartao('Supervisor independente', 'cruza as conclusões dos módulos e questiona as que não se sustentam', ...d.supervisor.map(afirmacao)));
};
DIAGS.relatorio = async p => {
  const hist = await api('diagnostico/relatorios'), s = el('select'), o0 = el('option', '', 'Hoje (parcial, não guardado)'); o0.value = ''; s.append(o0);
  for (const e of hist.itens) { const o = el('option', '', 'Dia ' + e.dados.dia); o.value = e.dados.dia; s.append(o); }
  const box = el('div'); p.append(cartao('Analista Executivo de Desempenho', 'relatório diário gerado só com dados verificáveis e guardado no livro imutável', s, box));
  const mostrar = async () => {
    box.textContent = ''; const r = s.value ? hist.itens.find(e => e.dados.dia === s.value).dados : await api('diagnostico/relatorio'), x = r.situacao;
    box.append(el('p', 'sub', `${r.dia} · ${r.aviso}`), kpis([['Operações', String(x.operacoes)], ['Resultado', sgn(x.liquido), '', cls(x.liquido)], ['Acerto', pc(x.acerto)], ['Custos', usd(x.custos)], ['Profit factor', pf(x.profitFactor)], ['Drawdown', pc(x.drawdown)]]));
    const lista = (t, l, f) => { const u = el('ul', 'lista'); if (!l?.length) u.append(el('li', 'fraco', 'Nada no período.')); for (const i of l || []) u.append(el('li', '', f(i))); return cartao(t, '', u); };
    const g = el('div', 'grade3');
    g.append(lista('Melhores robôs', r.melhores, i => `${i.nome}: ${sgn(i.liquido)} em ${i.n} op.`), lista('Piores robôs', r.piores, i => `${i.nome}: ${sgn(i.liquido)} em ${i.n} op.`), lista('Robôs degradando', r.degradando, i => `${i.nome}${i.desde ? ' desde ' + dataHora(i.desde) : ''}`),
      lista('Estratégias degradando', r.estrategiasDegradando, i => `${i.nome}: ${sgn(i.antes)} → ${sgn(i.depois)} por operação`), lista('Problemas técnicos', r.problemasTecnicos, i => `${i.severidade}: ${i.descricao}`), lista('Mudanças de mercado', r.mercado, i => i.texto),
      lista('Operações fora do padrão', r.atipicas, i => `${i.robo} ${i.ativo}: ${sgn(i.resultado)} (${pct(i.pct)})`), lista('Riscos', r.riscos, i => `${dataHora(i.t)} ${i.resumo}`), lista('Experimentos', r.experimentos, i => `${dataHora(i.t)} ${i.resumo}`),
      lista('Melhorias aprovadas', r.aprovadas, i => `${dataHora(i.t)} ${i.resumo}`), lista('Melhorias reprovadas', r.reprovadas, i => `${dataHora(i.t)} ${i.resumo}`), lista('Recomendações', r.recomendacoes, i => `${i.robo}: ${i.nome} — ${i.problema}`));
    box.append(g, cartao('Notas do supervisor', '', ...(r.supervisor || []).map(afirmacao)));
  };
  s.onchange = mostrar; await mostrar();
};
DIAGS.tempo = async (p, t) => {
  const quando = t ? +t : Date.now() - 3600e3;
  const i = el('input'); i.type = 'datetime-local'; const loc = new Date(quando - new Date(quando).getTimezoneOffset() * 60000); i.value = loc.toISOString().slice(0, 16);
  const b = el('button', 'ouro', 'Reconstruir'); b.onclick = () => { const v = new Date(i.value).getTime(); if (v) location.hash = '#/diagnostico/tempo:' + v; };
  const f = el('div', 'filtros'); f.append(i, b);
  const d = await api('diagnostico/linha-do-tempo?t=' + quando);
  p.append(cartao('Linha do tempo', `estado do escritório em ${dataHora(d.t)}`, f, el('p', 'sub', d.limites)));
  p.append(kpis([['Operações fechadas até então', String(d.total.n)], ['Resultado acumulado', sgn(d.total.liquido), '', cls(d.total.liquido)], ['Acerto', pc(d.total.acerto)], ['Posições abertas no momento', String(d.robos.filter(r => r.posicao).length)], ['Emergência', d.emergencia.ativa ? 'ATIVA' : 'inativa', '', d.emergencia.ativa ? 'dn' : '']]));
  p.append(cartao('Robôs naquele momento', '', tabela([{ t: 'Robô', v: r => bolaNome(r.nome, r.cor) }, { t: 'Estado', v: r => r.estado + (r.motivo ? ' — ' + r.motivo : '') }, { t: 'Versão', v: r => r.versao == null ? '—' : 'v' + r.versao }, { t: 'Acumulado', v: r => `${sgn(r.acumulado)} (${r.operacoes} op.)`, c: r => cls(r.acumulado), dir: 1 },
    { t: 'Posição', v: r => r.posicao ? `${r.posicao.ativo} desde ${dataHora(r.posicao.desde)} (terminou ${sgn(r.posicao.resultadoFinal)})` : '—' }], d.robos)));
  const g = el('div', 'grade'); g.append(cartao('Eventos nas 6 h anteriores', '', listaEventos(d.eventos)), cartao('Operações fechadas ±2 h', '', tabelaOps(d.operacoesPerto))); p.append(g);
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
