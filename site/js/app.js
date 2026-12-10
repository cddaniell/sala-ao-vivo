// Interface da sala: recebe o estado ao vivo do servidor (SSE) e desenha cada seção.
import { $, el, T, usd, sgn, pct, cls, num, ago, hora, NM, NOME_LONGO, precoFmt, iniciais, sparkline } from './formato.js';

let S = null, modo = 'ambas', foco = 0, sel = null, fichaId = null, ultimoSinal = 0, cena = null, bib = null, areaBib = 'todas', mercadoElite = 'BTC';
const robos = () => Array.isArray(S?.robos) ? S.robos : [];
const rb = id => robos().find(r => r.id === id);
const pessoa = id => rb(id) || (S?.reporteres || []).find(r => r.id === id) || (S?.pesquisa?.pessoas || []).find(r => r.id === id);
const COR_AREA = { classicos: '#f5c542', tecnica: '#60a5fa', quant: '#a78bfa', risco: '#fb7185', ia: '#34d399', psicologia: '#f472b6', macro: '#fbbf24', cripto: '#22d3ee' };

/* ---------- resultado do dia e mensagem ---------- */
function totais() {
  const hoje = (S?.dias || []).find(d => d.d === S.hoje), f = hoje?.pl || 0, a = robos().reduce((s, r) => s + (+r.aberto || 0), 0);
  return { f, a, t: f + a, trades: hoje?.trades || 0, ganhos: hoje?.ganhos || 0 };
}
const ontemISO = () => new Date(Date.now() - 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
function hud() {
  if (!S) return;
  const t = totais(), v = modo === 'fechadas' ? t.f : modo === 'abertas' ? t.a : t.t;
  const b = $('plGrande'); b.textContent = sgn(v); b.className = 'num ' + cls(v);
  $('plRotulo').textContent = modo === 'fechadas' ? 'fechado hoje' : modo === 'abertas' ? 'em aberto agora' : 'hoje';
  const h = +new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' });
  const ds = S.dias || [], ont = ds.filter(d => d.d < S.hoje).at(-1);
  let m = `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}. `;
  if (ont) m += `${ont.d === ontemISO() ? 'Ontem' : 'No último dia'} a sala fechou em ${sgn(ont.pl)} com ${ont.trades} operações. `;
  m += `Hoje: ${t.trades} operações, ${sgn(t.f)} fechado e ${sgn(t.a)} em aberto.`;
  if (S.eventoAgora) m += ` Evento forte agora: ${S.eventoAgora}.`;
  $('msg').textContent = m;
  const ch = $('barrasDias'); ch.textContent = ''; const mx = Math.max(1, ...ds.map(d => Math.abs(d.pl)));
  ds.forEach(d => { const x = el('div'); x.style.height = Math.max(4, Math.abs(d.pl) / mx * 100) + '%'; x.style.background = d.pl >= 0 ? 'linear-gradient(var(--up),#0f6b4c)' : 'linear-gradient(#7f1d2d,var(--dn))'; x.dataset.t = `${d.d.slice(8)}/${d.d.slice(5, 7)}: ${sgn(d.pl)} · ${d.trades} operações`; ch.append(x); });
  if (!ds.length) ch.append(el('span', 'vazio meta', 'O gráfico aparece na primeira operação fechada.'));
  const hd = $('diaHoje'); hd.textContent = sgn(t.f); hd.className = 'num ' + cls(t.f);
}

/* ---------- cotações ---------- */
function cotacoes() {
  for (const box of $('cotacoes').children) {
    const m = box.dataset.m, v = S?.precos?.[m], b = box.querySelector('b'); if (!v) continue;
    const o = +b.dataset.v || v; b.textContent = precoFmt(m, v); b.className = 'num ' + (v > o ? 'up' : v < o ? 'dn' : ''); b.dataset.v = v;
    const vs = S.velas?.[m]; if (vs?.length) sparkline(box.querySelector('canvas'), vs.slice(-120), vs.at(-1) >= vs[Math.max(0, vs.length - 120)] ? '#34d399' : '#fb7185');
  }
  const ok = Date.now() - ultimoSinal < 15000, l = $('aovivo');
  l.className = 'aovivo' + (ok ? '' : ' off'); l.textContent = ok ? (S?.fonte === 'simulação' ? 'simulação' : 'ao vivo') : 'sem conexão';
}

/* ---------- KPIs ---------- */
function kpis() {
  const rs = robos(), pat = rs.reduce((s, r) => s + r.patrimonio, 0), ini = (S.inicial || 1000) * rs.length;
  const ac = rs.reduce((s, r) => s + r.acertos, 0), er = rs.reduce((s, r) => s + r.erros, 0), t = totais();
  const lider = [...rs].sort((a, b) => b.patrimonio - a.patrimonio)[0];
  const itens = [
    ['Patrimônio da sala', usd(pat, 0), `${pct(pat / ini - 1)} desde o início`, cls(pat - ini)],
    ['Resultado de hoje', sgn(t.t), `${t.trades} operações · ${t.trades ? Math.round(t.ganhos / t.trades * 100) : 0}% com lucro`, cls(t.t)],
    [S.meta?.objetivo === 'lucro' ? 'Acerto · objetivo: lucro' : 'Acerto · meta 90%', ac + er ? Math.round(ac / (ac + er) * 100) + '%' : '—', `${ac} lucros · ${er} prejuízos${S.meta?.naMeta?.length ? ` · na meta: ${S.meta.naMeta.join(', ')}` : ''}`, ac + er ? (ac / (ac + er) >= 0.9 ? 'up' : '') : ''],
    ['Líder', lider ? lider.nome : '—', lider ? `${usd(lider.patrimonio)} · ${lider.estrategia.split(' (')[0]}` : '', ''],
    ['Estudos feitos', String(S.estudos || 0), `próximo em ${S.proximoEstudoMin ?? '—'} min`, ''],
    ['Pesquisa', (S.pesquisa?.testes || 0).toLocaleString('pt-BR') + ' testes', `${S.pesquisa?.aprovadas || 0} ideias aprovadas · ${(S.memoria?.operacoes || 0).toLocaleString('pt-BR')} operações na memória`, ''],
  ];
  const K = $('kpis'); K.textContent = '';
  for (const [a, b, c, k] of itens) { const d = el('div', 'kpi'); d.append(el('small', '', a), el('b', 'num ' + k, b), el('span', '', c)); K.append(d); }
}

/* ---------- salas ---------- */
const sala = n => (S?.andares || []).find(a => a.n === n);
const nomeSala = n => n === 'a1' ? 'Andares 04 a 07 · Operadores' : n === 'a0' ? 'Andares 01 a 03 · Pesquisa, notícias e biblioteca' : n === 'lounge' ? 'Terraço · Descanso' : n === 'placar' ? 'Sala de Resultados' : n === 'reuniao' ? 'Sala de Reunião' : n === 'bib' ? 'Biblioteca' : n === 'dan' ? 'Sala do Fundador' : sala(n)?.nome || '';
const contagem = a => a.pesquisa ? `${a.pesquisadores} pesquisadores · ${S.pesquisa?.aprovadas || 0} ideias aprovadas` : a.noticias ? `${a.reporteres} repórteres lendo notícias` : `${a.operando} operando · ${a.analisando || 0} analisando · ${a.vendoNoticias || 0} nas notícias · ${a.aguardando} aguardando${a.semSinal ? ' · ' + a.semSinal + ' sem sinal' : ''}`;
function andaresUI() {
  const A = S?.andares || [];
  const C = $('cardsAndares'); C.textContent = '';
  A.forEach(a => {
    const b = el('button', 'andar'), v = a.hoje + a.aberto; b.style.setProperty('--ac', a.cor);
    const ro = el('div', 'rostos'); [...robos(), ...(S.reporteres || []), ...(S.pesquisa?.pessoas || [])].filter(r => r.andar === a.n).forEach(r => { const i = el('i', '', iniciais(r.nome)); i.style.setProperty('--c', r.cor); i.title = `${r.nome} · ${r.cargo || ''}`; ro.append(i); });
    b.append(el('div', 'n', `${a.simbolo}  ${a.moeda ? NOME_LONGO[a.moeda] : a.noticias ? 'NOTÍCIAS' : a.pesquisa ? 'IDEIAS NOVAS' : 'TODOS OS MERCADOS'}`), el('h3', '', a.nome), el('div', 'v num ' + (a.noticias || a.pesquisa ? '' : cls(v)), a.noticias ? `${(S.reporteres || []).reduce((s, r) => s + r.enviadas, 0)} entregas` : a.pesquisa ? `${(S.pesquisa?.testes || 0).toLocaleString('pt-BR')} testes` : sgn(v)), el('p', '', contagem(a)), ro);
    b.onclick = () => { focar(a.n); scrollTo({ top: 0, behavior: 'smooth' }); }; C.append(b);
  });
  const fs = $('andarSel');
  if (!fs.childElementCount) [[0, '⌂', 'Torre inteira'], ['a1', '↑', 'Andares 04 a 07: operadores'], ...A.filter(a => a.moeda || a.n === 4).map(a => [a.n, a.simbolo, a.nome]), ['dan', '♛', 'Sala do Fundador'], ['placar', '▤', 'Sala de Resultados'], ['a0', '↓', 'Andares 01 a 03: pesquisa, notícias e biblioteca'], ...A.filter(a => !a.moeda && a.n !== 4).map(a => [a.n, a.simbolo, a.nome]), ['bib', '❦', 'Biblioteca'], ['lounge', '☕', 'Terraço · Descanso'], ['reuniao', '▣', 'Sala de Reunião']].forEach(([n, sb, nome]) => {
    const b = el('button', '', sb); b.dataset.n = n; b.title = nome; b.setAttribute('aria-label', nome); const a = sala(n); if (a) b.style.setProperty('--ac', a.cor); b.onclick = () => focar(n); fs.append(b); });
  fs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.n) === String(foco)));
  const a = sala(foco);
  $('andarNome').textContent = foco ? nomeSala(foco) : 'Escritório';
  $('andarInfo').textContent = a ? contagem(a) : foco === 'dan' ? `Dan · Fundador · ${S.fundador?.equipe || 0} pessoas na equipe` : foco === 'lounge' ? `${robos().filter(r => r.atividade === 'noticias' && !(r.qtd > 0)).length} vendo notícias agora` : foco === 'a1' ? `${robos().length} operadores · elevador no núcleo da torre` : foco === 'a0' ? `${(S.pesquisa?.pessoas || []).length} pesquisadores · ${(S.reporteres || []).length} repórteres · biblioteca e sala de reunião` : foco === 'placar' ? 'linha do dia de cada sala, no telão' : foco === 'reuniao' ? `meta: 90% de acerto · ${S.pesquisa?.aprovadas || 0} ideias aprovadas` : foco === 'bib' ? `${(S.pesquisa?.pessoas || []).filter(p => p.atividade === 'lendo').length} pesquisadores lendo agora` : `${robos().length} operadores · ${(S.reporteres || []).length} repórteres · ${(S.pesquisa?.pessoas || []).length} pesquisadores · 1 fundador`;
  document.querySelectorAll('.abas button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === (foco === 'dan' ? 'dan' : foco ? '' : 'tudo')));
}

/* ---------- barra lateral do 3D: todas as salas com nome e valores ---------- */
function lado() {
  const L = $('ladoSalas'); if (!L || !S) return;
  const t = totais(), tot = $('ladoTotal'); tot.textContent = sgn(t.t); tot.className = 'num ' + cls(t.t);
  const e = S.escalacao; $('ladoEsc').textContent = e ? (e.vagas > 0 ? `${e.titulares.length}/${e.vagas} titulares operando · ${robos().length - e.titulares.length} em treino` : 'todos operam') : '';
  L.textContent = '';
  const linha = (n, simbolo, nome, valor, k, sub, cor) => {
    const li = el('li'), b = el('button'); b.style.setProperty('--ac', cor || 'var(--ouro)'); if (String(n) === String(foco)) b.setAttribute('aria-current', 'true');
    const tt = el('span', 'nm'); tt.append(el('i', '', simbolo), el('b', '', nome)); b.append(tt, el('em', 'num ' + (k || ''), valor), el('small', '', sub));
    b.onclick = () => focar(n); li.append(b); L.append(li);
  };
  for (const a of (S.andares || []).filter(a => a.moeda || a.n === 4)) {
    const rs = robos().filter(r => r.andar === a.n), v = a.hoje + a.aberto, tit = rs.filter(r => r.titular).length;
    linha(a.n, a.simbolo, a.nome.replace(/^Sala (do |da )?/, ''), sgn(v), cls(v), `${usd(a.patrimonio, 0)} · ${a.operando} em posição · ★ ${tit}/${rs.length}`, a.cor);
  }
  const d = S.fundador; if (d) { const v = (d.hoje || 0) + (d.aberto || 0); linha('dan', '♛', 'Fundador', sgn(v), cls(v), `${usd(d.patrimonio, 0)} na empresa`, '#f5c542'); }
  for (const a of (S.andares || []).filter(a => !a.moeda && a.n !== 4)) linha(a.n, a.simbolo, a.nome.replace(/^Sala /, ''), a.pesquisa ? `${(S.pesquisa?.aprovadas || 0)} ideias` : `${(S.reporteres || []).reduce((s, r) => s + r.enviadas, 0)} entregas`, '', a.pesquisa ? `${(S.pesquisa?.testes || 0).toLocaleString('pt-BR')} testes` : `${(S.reporteres || []).length} repórteres`, a.cor);
}

/* ---------- pausa por notícia (banner no palco 3D) ---------- */
const minutos = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
function pausaBanner() {
  const B = $('pausaBanner'), p = S?.pausaNoticia; if (!B) return;
  B.textContent = ''; B.className = 'pausaBanner';
  if (!p || !p.ligada) { B.hidden = true; return; }
  const linha = (cl, titulo, texto, extra) => { B.hidden = false; B.classList.add(cl); const ic = el('i', '', cl === 'ativa' ? 'II' : cl === 'aviso' ? '!' : '?'); const t = el('div'); t.append(el('b', '', titulo), el('span', '', texto)); if (extra) t.append(el('small', '', extra)); B.append(ic, t); };
  if (p.ativa) {
    const abertos = robos().filter(r => r.qtd > 0).map(r => `${r.nome} (${NM[r.moedaPos]})`);
    linha('ativa', p.liberada ? 'Pausa por notícia · liberada pela administração' : 'Pausado pela notícia',
      `${p.evento.titulo} (EUA) · entradas novas paradas até ${p.ateHora} · faltam ${minutos(p.ate - Date.now())}`,
      p.liberada ? `Liberada: ${p.liberada.motivo}` : `${abertos.length ? 'Posições abertas seguem as próprias regras: ' + abertos.join(', ') : 'Nenhuma posição aberta'} · calendário conferido há ${p.calendario.idadeMin} min`);
    if (!p.liberada) { const a = el('a', 'lib', 'Liberar (admin) ▸'); a.href = 'central.html'; a.title = 'A liberação exige o token da administração e um motivo, e fica registrada no livro'; B.append(a); }
  } else if (!p.calendario.ok) linha('semcal', 'Calendário indisponível', 'A pausa por notícia não consegue agir até o calendário voltar.', p.calendario.idadeMin != null ? `Última leitura há ${minutos(p.calendario.idadeMin * 60000)}` : 'Ainda sem leitura');
  else if (p.proxima && p.proxima.emMin <= 60) linha('aviso', `Próxima pausa em ${minutos(p.proxima.inicio - Date.now())}`, `${p.proxima.titulo} (EUA) às ${hora(p.proxima.t)}`, `A sala para as entradas novas ${p.janela.antesMin} min antes e volta ${p.janela.depoisMin} min depois`);
  else B.hidden = true;
}

/* ---------- linha do dia: resultado de hoje por sala ---------- */
function linhaDia() {
  const C = $('linhaDia'), F = $('linhaDiaTotal'); if (!C) return; C.textContent = ''; F.textContent = '';
  const tot = { f: 0, a: 0, n: 0, g: 0, tit: 0, rs: 0 };
  for (const a of (S.andares || []).filter(a => a.moeda || a.n === 4)) {
    const rs = robos().filter(r => r.andar === a.n), n = rs.reduce((s, r) => s + (r.fechadasHoje || 0), 0), g = rs.reduce((s, r) => s + Math.round((r.acertoHoje || 0) * (r.fechadasHoje || 0)), 0), tit = rs.filter(r => r.titular).length;
    Object.assign(tot, { f: tot.f + a.hoje, a: tot.a + a.aberto, n: tot.n + n, g: tot.g + g, tit: tot.tit + tit, rs: tot.rs + rs.length });
    const tr = el('tr'); tr.style.setProperty('--ac', a.cor); tr.onclick = () => { focar(a.n); scrollTo({ top: 0, behavior: 'smooth' }); };
    const nm = el('td', 'sala'); nm.append(el('i', '', a.simbolo), a.nome.replace(/^Sala (do |da )?/, ''));
    tr.append(nm, el('td', 'num ' + cls(a.hoje), sgn(a.hoje)), el('td', 'num ' + cls(a.aberto), sgn(a.aberto)), el('td', 'num ' + cls(a.hoje + a.aberto), sgn(a.hoje + a.aberto)), el('td', 'num', String(n)), el('td', 'num', n ? Math.round(g / n * 100) + '%' : '—'), el('td', 'num', `${tit}/${rs.length}`));
    C.append(tr);
  }
  const tr = el('tr'); tr.append(el('td', 'sala', 'Escritório'), el('td', 'num ' + cls(tot.f), sgn(tot.f)), el('td', 'num ' + cls(tot.a), sgn(tot.a)), el('td', 'num ' + cls(tot.f + tot.a), sgn(tot.f + tot.a)), el('td', 'num', String(tot.n)), el('td', 'num', tot.n ? Math.round(tot.g / tot.n * 100) + '%' : '—'), el('td', 'num', `${tot.tit}/${tot.rs}`)); F.append(tr);
  $('linhaDiaSub').textContent = `${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })} · toque numa sala para ir até ela`;
}

/* ---------- quem opera com o dinheiro da conta × quem treina sem dinheiro ---------- */
function operaTreina() {
  const O = $('operando'), Tr = $('treinando'); if (!O) return; O.textContent = ''; Tr.textContent = ''; $('operandoTotal').textContent = ''; $('treinoTotal').textContent = '';
  const salaNome = r => (sala(r.andar)?.nome || '').replace(/^Sala (do |da )?/, '');
  const agora = r => r.qtd > 0 ? `com ${NM[r.moedaPos] || r.moedaPos}` : r.treino?.aberta ? `treino em ${NM[r.treino.aberta.m] || r.treino.aberta.m}` : r.atividade === 'noticias' ? 'notícias' : 'analisando';
  const linha = (r, cels) => { const tr = el('tr'); tr.style.setProperty('--ac', r.cor); tr.onclick = () => escolher(r.id, true); const n = el('td', 'sala'); n.append(el('i', '', '●'), r.nome); if (r.provisorio) { const pv = el('span', 'prov', 'provisório'); pv.title = 'Ninguém passou no rigor ainda: está entre os melhores do último semestre (operações reais + treino)'; n.append(pv); } tr.append(n, el('td', '', salaNome(r)), el('td', '', agora(r)), ...cels); return tr; };
  const tit = robos().filter(r => r.titular), tre = robos().filter(r => !r.titular);
  let f = 0, a = 0, n = 0;
  for (const r of tit) { f += r.plHoje || 0; a += r.aberto || 0; n += r.fechadasHoje || 0; O.append(linha(r, [el('td', 'num ' + cls(r.plHoje), sgn(r.plHoje || 0)), el('td', 'num ' + cls(r.aberto), r.qtd > 0 ? sgn(r.aberto) : '—'), el('td', 'num', String(r.fechadasHoje || 0))])); }
  if (!tit.length) { const tr = el('tr'), td = el('td', 'vazio', 'Ninguém agora. Só opera com o dinheiro da conta quem passa no rigor: backtest com 30+ operações e 10+ operações ao vivo acertando mais de 50%. Enquanto ninguém passa, operam como provisórios os melhores do treino com 3+ operações e resultado positivo no último semestre; ainda não há nenhum assim. Os outros treinam ao lado, sem dinheiro.'); td.colSpan = 6; tr.append(td); O.append(tr); }
  else { const tr = el('tr'); tr.append(el('td', 'sala', 'Total'), el('td'), el('td'), el('td', 'num ' + cls(f), sgn(f)), el('td', 'num ' + cls(a), sgn(a)), el('td', 'num', String(n))); $('operandoTotal').append(tr); }
  $('operandoSub').textContent = `${tit.length} de ${S.escalacao?.vagas ?? 10} vagas${S.escalacao?.provisorios?.length ? ` · ${S.escalacao.provisorios.length} provisório(s): ninguém passou no rigor ainda, operam os melhores do último semestre (resultado positivo)` : ''}`;
  let th = 0, ts = 0, nh = 0, ns = 0;
  for (const r of [...tre].sort((x, y) => (y.treino?.semanaUsd || 0) - (x.treino?.semanaUsd || 0))) { const t = r.treino || {}; th += t.hojeUsd || 0; ts += t.semanaUsd || 0; nh += t.hojeN || 0; ns += t.semanaN || 0;
    Tr.append(linha(r, [el('td', 'num ' + cls(t.hojeUsd), t.hojeN ? `${sgn(t.hojeUsd)} · ${t.hojeN}` : '—'), el('td', 'num ' + cls(t.semanaUsd), t.semanaN ? `${sgn(t.semanaUsd)} · ${t.semanaN}` : '—'), el('td', 'num', t.semanaAcerto == null ? '—' : Math.round(t.semanaAcerto * 100) + '%')])); }
  const tr = el('tr'); tr.append(el('td', 'sala', 'Total'), el('td'), el('td'), el('td', 'num ' + cls(th), `${sgn(th)} · ${nh}`), el('td', 'num ' + cls(ts), `${sgn(ts)} · ${ns}`), el('td')); $('treinoTotal').append(tr);
  $('treinoSub').textContent = `${tre.length} operadores · operações virtuais, mesmo preço, taxa e regras; o valor não entra no caixa`;
}

/* ---------- etapas: laboratório → reserva → titular ---------- */
const NOME_ETAPA = { laboratorio: 'Lab', reserva: 'Reserva', titular: '★ Titular', provisorio: '☆ Provisório', observacao: 'Observação', pausado: 'Pausado', desativado: 'Desativado' };
function etapasUI() {
  const E = $('etapasCols'); if (!E) return; E.textContent = '';
  const cols = [['laboratorio'], ['reserva'], ['titular', 'provisorio'], ['observacao', 'pausado', 'desativado']];
  for (const ks of cols) {
    const rs = robos().filter(r => ks.includes(r.etapa)), info = S.etapas?.[ks[0]] || {}, c = el('div', 'etapa ' + ks[0]);
    const h = el('h3'); h.append(ks[0] === 'observacao' ? 'Fora da escalação' : info.nome || ks[0], el('em', 'num', String(rs.length))); c.append(h, el('p', 'sub', ks[0] === 'titular' && rs.some(r => r.etapa === 'provisorio') ? S.etapas?.provisorio?.desc || '' : ks.length > 1 ? 'Observação, pausados e desativados: treinam sem dinheiro ou estão desligados.' : info.desc || ''));
    if (!rs.length) c.append(el('p', 'vazio', 'Ninguém aqui agora.'));
    const lista = el('div', 'etLista'); c.append(lista);
    rs.sort((a, b) => (b.aoVivo?.n || 0) - (a.aoVivo?.n || 0)).forEach(r => {
      const b = el('button', 'etRobo' + (r.etapa === 'provisorio' ? ' prov' : '')); b.style.setProperty('--c', r.cor); b.onclick = () => escolher(r.id, true);
      const t = el('span', 'nm'); t.append(el('b', '', r.nome), el('small', '', `${sala(r.andar)?.simbolo || ''} ${sala(r.andar)?.nome.replace('Sala ', '') || ''} · v${r.versao}${ks.length > 1 && r.etapa !== ks[0] ? ' · ' + NOME_ETAPA[r.etapa] : ''}`));
      const n = Math.min(r.aoVivo?.n || 0, 10), br = el('div', 'barra'), i = el('i'); i.style.width = n * 10 + '%'; br.append(i); br.title = `${r.aoVivo?.n || 0} operações ao vivo na versão atual (mínimo 10)`;
      b.append(t, br, el('p', '', r.etapa === 'titular' || r.etapa === 'provisorio' ? `Ao vivo: ${r.aoVivo?.n || 0} op · ${Math.round((r.aoVivo?.acerto || 0) * 100)}% acerto · fator ${num(r.aoVivo?.pf || 0, 2)}` : T(r.faltaTitular?.[0] || '')));
      lista.append(b);
    });
    E.append(c);
  }
}

/* ---------- equipe (organograma) ---------- */
function equipe() {
  const O = $('org'); O.textContent = '';
  const cartao = (nome, cargo, cor, extra, id) => { const d = el(id ? 'button' : 'div', 'pessoa'); d.style.setProperty('--c', cor); const av = el('span', 'av', iniciais(nome)); av.style.setProperty('--c', cor);
    const t = el('span'); t.append(el('b', '', nome), el('small', '', cargo)); d.append(av, t); if (extra) d.append(el('em', 'num ' + (extra.k || ''), extra.t)); if (id) d.onclick = () => escolher(id, true); return d; };
  const d = S.fundador, topo = el('div', 'nivel raiz'); const vd = (d?.hoje || 0) + (d?.aberto || 0);
  topo.append(cartao('Dan', 'Fundador · todos respondem a ele', '#f5c542', { t: sgn(vd), k: cls(vd) })); O.append(topo);
  const grupos = [['Diretoria', [0]], ['Gerência', [1]], ['Analistas Sênior', [2]], ['Analistas', [3]], ['Estagiários (começando)', [4]]];
  for (const [nome, nv] of grupos) {
    const rs = robos().filter(r => nv.includes(r.nivel)).sort((a, b) => b.patrimonio - a.patrimonio); if (!rs.length) continue;
    const g = el('div', 'nivel'); g.append(el('div', 'k', nome));
    const l = el('div', 'linha'); rs.forEach(r => { const res = r.patrimonio - (S.inicial || 1000); l.append(cartao(r.nome, `${r.cargo} · ${sala(r.andar)?.simbolo || ''} ${sala(r.andar)?.nome.replace('Sala ', '') || ''}`, r.cor, { t: sgn(res), k: cls(res) }, r.id)); }); g.append(l); O.append(g);
  }
  const rp = S.reporteres || []; if (rp.length) { const g = el('div', 'nivel'); g.append(el('div', 'k', 'Redação de Notícias')); const l = el('div', 'linha'); rp.forEach(r => l.append(cartao(r.nome, `${r.cargo} · ${r.temas.map(t => NM[t] || 'economia').join(', ')}`, r.cor, { t: `${r.enviadas} ${r.enviadas === 1 ? 'entrega' : 'entregas'}` }))); g.append(l); O.append(g); }
  const pq = S.pesquisa?.pessoas || []; if (pq.length) { const g = el('div', 'nivel'); g.append(el('div', 'k', 'Centro de Pesquisa')); const l = el('div', 'linha'); pq.forEach(r => l.append(cartao(r.nome, `${r.cargo} · ${r.perfil}`, r.cor, { t: `${r.aprovadas} ${r.aprovadas === 1 ? 'aprovada' : 'aprovadas'}` }))); g.append(l); O.append(g); }
}

/* ---------- centro de pesquisa ---------- */
function pesquisa() {
  const P = S.pesquisa; if (!P) return; const m = S.meta || {};
  const M = $('pqMeta'); M.textContent = '';
  const barra = (rot, v, sub) => { const d = el('div', 'mt'); const pc = v == null ? 0 : Math.round(v * 100); d.append(el('small', '', rot), el('b', 'num ' + (v != null && v >= m.alvo ? 'up' : ''), v == null ? '—' : pc + '%'));
    const b = el('i'); const f = el('span'); f.style.width = Math.min(100, pc) + '%'; b.append(f); const alvo = el('u'); alvo.style.left = Math.round((m.alvo || 0.9) * 100) + '%'; b.append(alvo); d.append(b, el('span', 'fraco', sub)); return d; };
  M.append(barra('Acerto de hoje', m.hoje, 'operações fechadas hoje'), barra('Acerto da semana', m.semana, 'últimos 7 dias'), barra('Acerto desde o início', m.geral, `${m.operacoes || 0} operações`),
    (() => { const d = el('div', 'mt txt'); d.append(el('small', '', 'Meta do escritório'), el('b', '', m.objetivo === 'lucro' ? 'Lucro líquido' : '90% de acerto'), el('span', 'fraco', m.objetivo === 'lucro' ? 'expectativa positiva e fator de lucro ≥ 1,3 fora da amostra; acerto alto sozinho não basta.' : 'sem perder dinheiro no total: a nota de cada regra soma o lucro e a taxa de acerto, e a ideia só passa se ganhar nos trechos que nunca viu.')); return d; })());
  const pl = (n, um, v) => `${n} ${n === 1 ? um : v}`;
  $('pqSub').textContent = `${P.testes.toLocaleString('pt-BR')} testes · ${pl(P.aprovadas, 'aprovada', 'aprovadas')} · ${pl(P.reprovadas, 'reprovada', 'reprovadas')} · ${pl(P.errosNaFila, 'erro', 'erros')} na fila para estudar`;
  const G = $('pqGente'); G.textContent = '';
  for (const p of P.pessoas) {
    const c = el('article', 'pq'); c.style.setProperty('--c', p.cor);
    const cab = el('div', 'cab'); const av = el('span', 'av', iniciais(p.nome)); av.style.setProperty('--c', p.cor); const t = el('div'); t.append(el('b', '', p.nome), el('small', '', `${p.cargo} · ${p.perfil}`)); cab.append(av, t, el('em', 'num', `${p.aprovadas}✔ ${p.reprovadas}✖`)); c.append(cab);
    for (const h of p.ativas) { const x = el('div', 'hip'); x.append(el('span', '', h.titulo)); const b = el('i'); const f = el('span'); f.style.width = Math.round(h.rodada / h.max * 100) + '%'; b.append(f); x.append(b, el('small', 'fraco', `teste ${h.rodada}/${h.max} · acerto ${Math.round(h.inicio * 100)}% → ${Math.round(h.acerto * 100)}% · nota ${pct(h.nota)}`)); c.append(x); }
    const cad = el('ul', 'cad'); p.caderno.slice(0, 3).forEach(n => cad.append(el('li', '', n.texto))); c.append(cad);
    G.append(c);
  }
  const I = $('pqIdeias'); I.textContent = '';
  if (!P.ideias.length) I.append(el('p', 'vazio', 'Ainda testando as primeiras ideias. Cada uma passa por 14 testes antes do veredito.'));
  for (const x of P.ideias.slice(0, 10)) { const d = el('div', 'ideia'); const t = el('div'); t.append(el('b', '', x.titulo), el('small', 'fraco', `${x.autorNome} · ${x.origem}`.slice(0, 140)));
    d.append(t, el('em', 'num ' + (x.acerto >= 0.9 ? 'up' : ''), `${Math.round(x.acerto * 100)}%`), el('span', 'fraco', `nota ${pct(x.nota)} · ${x.trades} operações${x.adotadas?.length ? ' · usada por ' + x.adotadas.join(', ') : ''}`)); I.append(d); }
  const D = $('pqDicas'); D.textContent = '';
  if (!P.dicas.length) D.append(el('p', 'vazio', 'Nenhuma dica na fila agora.'));
  for (const x of P.dicas) { const d = el('div', 'dicaNet ' + x.status); d.append(el('b', '', x.fonte), el('span', '', T(x.texto).slice(0, 120)), el('small', '', `${x.familia}${x.moeda ? ' · ' + (NM[x.moeda] || x.moeda) : ''} · ${x.status}${x.resultado ? ': ' + x.resultado : ''}`)); D.append(d); }
}

/* ---------- placar ---------- */
const SIT = { operando: ['op', 'operando'], analisando: ['an', 'analisando'], noticias: ['nt', 'vendo notícias'], aguardando: ['ag', 'aguardando'], 'sem sinal': ['ss', 'sem sinal'] };
function placar() {
  const tb = $('placarCorpo'); tb.textContent = '';
  const hs = ['Operador', 'Cargo', 'Sala', 'Estratégia', 'Situação', 'Patrimônio', 'Em aberto', 'Acerto hoje', 'Acerto total', 'Payoff', 'Expectativa', 'Versão'];
  const pcAc = x => x == null ? '—' : Math.round(x * 100) + '%';
  [...robos()].sort((a, b) => b.patrimonio - a.patrimonio).forEach(r => {
    const tr = el('tr', r.id === fichaId ? 'sel' : ''), res = r.patrimonio - (S.inicial || 1000);
    const cel = [null, r.cargo || '', `${sala(r.andar)?.simbolo || ''} ${(sala(r.andar)?.nome || '').replace('Sala ', '')}`, r.estrategia.split(' (')[0], null, usd(r.patrimonio), r.qtd > 0 ? sgn(r.aberto) : '—', r.fechadasHoje ? `${pcAc(r.acertoHoje)} (${r.fechadasHoje})` : '—', pcAc(r.taxaAcerto), r.payoff == null ? '—' : r.payoff.toFixed(2).replace('.', ','), r.expectativa == null ? '—' : sgn(r.expectativa), 'v' + r.versao];
    cel.forEach((v, i) => {
      const td = el('td', i > 4 ? 'num' : ''); td.dataset.l = hs[i];
      if (i === 0) { const a = el('span', 'av', iniciais(r.nome)); a.style.setProperty('--c', r.cor); td.append(a, el('b', '', r.nome)); }
      else if (i === 4) { const [k, t] = r.freio && !(r.qtd > 0) ? ['ss', 'parado'] : SIT[r.situacao] || SIT.aguardando; const e = el('span', 'etq ' + k, r.qtd > 0 ? `${t} · ${NM[r.moedaPos]}` : t); if (r.freio) e.title = r.freio; td.append(e); }
      else td.textContent = v;
      if (i === 3 || i === 1) td.classList.add('fraco');
      if (i === 5 && cls(res)) td.classList.add(cls(res));
      if (i === 6 && r.qtd > 0 && cls(r.aberto)) td.classList.add(cls(r.aberto));
      if (i === 9 && r.payoff != null) td.classList.add(r.payoff >= 1.5 ? 'up' : r.payoff < 1 ? 'dn' : 'fraco');
      if (i === 10 && r.expectativa != null && cls(r.expectativa)) td.classList.add(cls(r.expectativa));
      tr.append(td);
    });
    tr.onclick = () => escolher(r.id, true); tb.append(tr);
  });
}

/* ---------- ficha, cérebro, histórico, lições ---------- */
function medidor(v, cor) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('width', 64); s.setAttribute('height', 64); s.setAttribute('viewBox', '0 0 64 64');
  const c = (r, st, w, d) => { const e = document.createElementNS(ns, 'circle'); e.setAttribute('cx', 32); e.setAttribute('cy', 32); e.setAttribute('r', r); e.setAttribute('fill', 'none'); e.setAttribute('stroke', st); e.setAttribute('stroke-width', w); if (d) { e.setAttribute('stroke-dasharray', d); e.setAttribute('transform', 'rotate(-90 32 32)'); e.setAttribute('stroke-linecap', 'round'); } return e; };
  const L = 2 * Math.PI * 26; s.append(c(26, '#262a38', 7), c(26, cor, 7, `${L * Math.max(0, Math.min(1, v))} ${L}`));
  const t = document.createElementNS(ns, 'text'); t.setAttribute('x', 32); t.setAttribute('y', 37); t.setAttribute('text-anchor', 'middle'); t.setAttribute('fill', '#eef0f6'); t.setAttribute('font-family', 'Sora'); t.setAttribute('font-weight', 700); t.setAttribute('font-size', 14); t.textContent = Math.round(v * 100) + '%'; s.append(t);
  return s;
}
function ficha() {
  const r = rb(fichaId) || robos()[0]; if (!r) return; fichaId = r.id;
  const F = $('ficha'), C = $('cerebro'), H = $('historico'), L = $('licoes');
  for (const x of [F, C, H, L]) { x.style.setProperty('--c', r.cor); x.textContent = ''; }
  const av = el('span', 'av', iniciais(r.nome)); av.style.setProperty('--c', r.cor);
  const h3 = el('h3'); h3.append(av, `${r.nome} · v${r.versao}`);
  F.append(h3, el('p', 'sub', `${r.cargo || ''} · ${sala(r.andar)?.nome || ''} · ${r.perfil}`));
  if (r.fala) F.append(el('p', 'fala', '"' + r.fala + '"'));
  const mini = el('div', 'mini');
  [['Patrimônio', usd(r.patrimonio), cls(r.patrimonio - (S.inicial || 1000))], ['Em aberto', r.qtd > 0 ? sgn(r.aberto) : '—', cls(r.aberto)], ['Acerto hoje', r.fechadasHoje ? `${Math.round(r.acertoHoje * 100)}% de ${r.fechadasHoje}` : '—', ''], ['Acerto total', r.taxaAcerto == null ? '—' : Math.round(r.taxaAcerto * 100) + '%', ''], ['Payoff', r.payoff == null ? '—' : r.payoff.toFixed(2).replace('.', ','), r.payoff == null ? '' : r.payoff >= 1.5 ? 'up' : r.payoff < 1 ? 'dn' : ''], ['Expectativa', r.expectativa == null ? '—' : sgn(r.expectativa), cls(r.expectativa || 0)]]
    .forEach(([a, b, k]) => { const d = el('div'); d.append(el('small', '', a), el('b', 'num ' + k, b)); mini.append(d); });
  const rr = r.resultados || {};
  const res = el('div', 'mini res');
  [['Hoje', sgn(rr.dia || 0), cls(rr.dia || 0)], ['7 dias', sgn(rr.semana || 0), cls(rr.semana || 0)], ['30 dias', sgn(rr.mes || 0), cls(rr.mes || 0)], ['Desde o início', sgn(rr.desdeInicio || 0), cls(rr.desdeInicio || 0)],
    ['Operações (30 d)', String(rr.n30 || 0), ''], ['Acerto (30 d)', rr.acerto30 == null ? '—' : Math.round(rr.acerto30 * 100) + '%', ''], ['Pior queda (30 d)', rr.piorQueda30 ? '−' + usd(rr.piorQueda30) : usd(0), rr.piorQueda30 ? 'dn' : '']]
    .forEach(([a, b, k]) => { const d = el('div'); d.append(el('small', '', a), el('b', 'num ' + k, b)); res.append(d); });
  F.append(el('div', 'k', 'Resultado (livro de registros, sem operações importadas)'), res);
  if ((rr.n30 || 0) < 30) F.append(el('p', 'aviso', `Amostra pequena (${rr.n30 || 0} operações em 30 dias): o resultado ainda não prova nada.`));
  const et = el('div', 'etapaFicha'); et.append(el('em', 'selo ' + (r.etapa || ''), NOME_ETAPA[r.etapa] || r.etapa || '—'));
  if (r.etapa !== 'titular' && r.etapa !== 'provisorio' && r.faltaTitular?.length) { const ul = el('ul'); r.faltaTitular.forEach(m => ul.append(el('li', '', T(m)))); et.append(el('span', '', 'Falta para virar titular:'), ul); }
  else if (r.etapa === 'provisorio') et.append(el('span', '', `Provisório: opera com o dinheiro simulado da conta porque ninguém passou no rigor ainda e o treino dele está entre os melhores`));
  else if (r.etapa === 'titular') et.append(el('span', '', `Opera com o dinheiro simulado da conta · ao vivo ${r.aoVivo?.n || 0} op, ${Math.round((r.aoVivo?.acerto || 0) * 100)}% de acerto`));
  F.append(el('div', 'k', 'Etapa'), et);
  F.append(mini, el('div', 'k', 'Agora'), el('p', '', T(r.atividadeDet ? (r.atividadeDet.startsWith('pausado pela notícia') ? r.atividadeDet : `${SIT[r.situacao]?.[1] || r.situacao}: ${r.atividadeDet}`) : r.status)));
  { const seg = s => s == null ? '—' : s < 90 ? `${s} s` : `${Math.round(s / 60)} min`, dec = r.atividadeT ? Math.round((Date.now() - r.atividadeT) / 1000) : null, sem = r.precoIdadeS != null && r.precoIdadeS > 120;
    F.append(el('p', 'idade' + (sem ? ' dn' : ''), `Situação desde ${seg(dec)} atrás · preço de ${NM[r.moedaPos || r.genoma?.moeda] || ''} de ${seg(r.precoIdadeS)} atrás${sem ? ' (sem sinal)' : ''}`)); }
  if (r.porqueEntrou?.length) { const ul = el('ul', 'porque'); r.porqueEntrou.forEach(x => ul.append(el('li', '', T(x)))); F.append(el('div', 'k', 'Por que entrou'), ul); }
  if (r.freio) F.append(el('div', 'k', 'Freio de risco'), el('p', 'dn', T(r.freio)));
  F.append(el('div', 'k', 'Regra atual'), el('p', '', T(r.regras)));
  const cart = r.qtd > 0 ? `${(+r.qtd).toFixed(6)} ${NM[r.moedaPos]} comprado a ${precoFmt(r.moedaPos, r.custo)} · em aberto ${sgn(r.aberto)} (${pct(r.abertoPct)}) · caixa ${usd(r.caixa)}` : `Sem posição aberta · caixa ${usd(r.caixa)}`;
  F.append(el('div', 'k', 'Carteira'), el('p', 'num', cart)); F.lastChild.style.whiteSpace = 'normal';
  if (bib && r.base?.length) { const rf = el('div', 'refs'); r.base.forEach(id => { const x = bib.referencias.find(b => b.id === id); if (x) rf.append(el('span', '', `${x.autor.split(' (')[0]} (${x.ano})`)); }); F.append(el('div', 'k', 'Baseado em'), rf); }

  // cérebro
  const c = r.cerebro || {};
  C.append(el('h3', '', `Cérebro de ${r.nome}`), el('p', 'sub', 'Regressão logística que aprende, com cada operação simulada e real, em que situações os sinais da regra costumam dar certo. Abaixo do limite de confiança, ele veta a entrada.'));
  if (!c.n) C.append(el('p', 'vazio', 'Ainda não treinado. O primeiro treino acontece no próximo estudo.'));
  else {
    const md = el('div', 'medidor'); md.append(medidor(c.acerto || 0, c.acerto >= 0.55 ? '#34d399' : c.acerto >= 0.45 ? '#fbbf24' : '#fb7185'));
    const p = el('p'); p.append('Acerta ', el('b', '', Math.round((c.acerto || 0) * 100) + '%'), ' das previsões em operações que não viu no treino. Treinado com ', el('b', '', String(c.n)), ` operações (${c.reais || 0} reais aprendidas na hora).`);
    if (c.ultimaChance != null) p.append(' Último sinal: ', el('b', '', Math.round(c.ultimaChance * 100) + '% de chance'), '.');
    if (r.genoma?.confianca > 0.01) p.append(` Exige ${Math.round(r.genoma.confianca * 100)}% para entrar.`);
    md.append(p); C.append(md);
    C.append(el('div', 'k', 'Peso de cada situação'));
    const ps = el('div', 'pesos'), mx = Math.max(0.5, ...c.pesos.slice(1).map(x => Math.abs(x.w)));
    c.pesos.slice(1).forEach(x => { const d = el('div', 'peso'), br = el('div', 'barra'), i = el('i'); const f = Math.abs(x.w) / mx * 50;
      i.style.background = x.w >= 0 ? 'var(--up)' : 'var(--dn)'; i.style.left = x.w >= 0 ? '50%' : (50 - f) + '%'; i.style.width = f + '%'; br.append(i);
      d.append(el('span', '', x.nome), br, el('b', 'num ' + cls(x.w), (x.w > 0 ? '+' : '') + num(x.w, 2))); ps.append(d); });
    C.append(ps);
    if (c.aprendizados?.length) { C.append(el('div', 'k', 'O que aprendeu')); const ul = el('ul'); c.aprendizados.forEach(t => ul.append(el('li', '', t))); C.append(ul); }
  }

  // histórico de operações
  H.append(el('h3', '', 'Últimas operações'));
  const hs = (r.historico || []).slice().reverse();
  if (!hs.length) H.append(el('p', 'vazio', 'Nenhuma operação fechada ainda.'));
  else {
    const t = el('table', 'ops'), th = el('thead'), tr0 = el('tr'); ['Quando', 'Mercado', 'Entrada', 'Saída', 'Resultado'].forEach(x => tr0.append(el('th', '', x))); th.append(tr0); t.append(th);
    const tb = el('tbody');
    hs.forEach(o => { const tr = el('tr'); tr.style.cursor = 'default'; tr.title = `Saiu por ${o.motivo}${o.chance != null ? ` · cérebro dava ${Math.round(o.chance * 100)}%` : ''}`;
      tr.append(el('td', 'fraco', hora(o.fechou)), el('td', '', `${NM[o.m]} · ${o.motivo}`), el('td', 'num', precoFmt(o.m, o.entrada)), el('td', 'num', precoFmt(o.m, o.saida)));
      const td = el('td', 'num ' + cls(o.res), `${sgn(o.res)} (${pct(o.pct)})`); tr.append(td); tb.append(tr); });
    t.append(tb); const w = el('div', 'rolagem'); w.style.maxHeight = '360px'; w.append(t); H.append(w);
  }
  if (r.nota) H.append(el('p', 'meta', `No último estudo: nota ${pct(r.nota.nota)} (média de 3 trechos), ${r.nota.trades} operações simuladas, ${Math.round(r.nota.acerto * 100)}% de acerto.`));
  if (r.nota && r.nota.trades6m >= 20) H.append(el('p', 'meta', `Teste de 6 meses (velas de 1 h): ${pct(r.nota.ret6m)} em ${r.nota.trades6m} operações, ${Math.round(r.nota.acerto6m * 100)}% de acerto. Premia regra que aguenta o semestre, não só os 7 dias.`));

  // lições
  L.append(el('h3', '', `O que ${r.nome} aprendeu`));
  const ls = (r.licoes || []).slice().reverse();
  if (!ls.length) L.append(el('p', 'vazio', 'As lições aparecem depois das primeiras operações e estudos.'));
  ls.forEach(x => { const d = el('div', 'licao'); d.append(el('time', '', ago(x.t)), el('span', '', T(x.texto))); L.append(d); });
  if (r.ultimoEstudo && r.ultimoEstudo !== ls[0]?.texto) L.append(el('div', 'k', 'Último estudo'), el('p', '', T(r.ultimoEstudo)));
  // inteligência de 6 meses da moeda do robô e quantos estudos dele estão guardados no livro
  const mo = r.genoma?.moeda, ig = buscaCache('ig:' + mo, `/api/inteligencia?m=${mo}`), eg = buscaCache('eg:' + r.id, `/api/estudos?robo=${r.id}&por=1`);
  L.append(el('div', 'k', `Semestre de ${NM[mo] || mo} (estudado de hora em hora)`));
  if (!ig) L.append(el('p', 'vazio', 'Carregando…'));
  else if (!ig.frases) L.append(el('p', 'vazio', 'O estudo dos 6 meses ainda não rodou (começa ~1 min depois de ligar e baixa o semestre em velas de 1 h).'));
  else { const ul = el('ul', 'semestre'); ig.frases.forEach(f => ul.append(el('li', '', T(f)))); L.append(ul); }
  if (eg) L.append(el('p', 'meta', `${eg.total} estudos de ${r.nome} guardados no livro nos últimos ${eg.dias} dias (nada é apagado).`));
}
const CACHE_API = {};
function buscaCache(k, url, ms = 10 * 60000) {
  const c = CACHE_API[k];
  if (!c || (Date.now() - c.t > ms && !c.indo)) { CACHE_API[k] = { t: Date.now(), v: c?.v, indo: true };
    fetch(url).then(r => r.json()).then(v => { CACHE_API[k] = { t: Date.now(), v }; if (fichaId) ficha(); }).catch(() => { CACHE_API[k].indo = false; }); }
  return CACHE_API[k].v;
}

/* ---------- conhecimento: hall da fama e famílias ---------- */
function conhecimento() {
  const es = $('eliteSel');
  if (!es.childElementCount) (S.moedas || ['BTC', 'ETH', 'XAU']).map(m => [m, NOME_LONGO[m].replace(' (XAUUSD)', '')]).forEach(([m, n]) => { const b = el('button', '', n); b.dataset.m = m; b.onclick = () => { mercadoElite = m; conhecimento(); }; es.append(b); });
  es.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mercadoElite));
  const E = $('elite'); E.textContent = '';
  const lista = S.elite?.[mercadoElite] || [];
  if (!lista.length) E.append(el('p', 'vazio', 'O hall da fama começa a ser preenchido no primeiro estudo (precisa de 5 h de dados).'));
  lista.forEach((e, i) => { const d = el('div', 'elite'), r = pessoa(e.robo);
    const nome = el('span'); nome.append(el('b', '', e.estrategia.split(' (')[0]), el('span', 'fraco', ` · descoberta por ${r?.nome || e.robo}`));
    d.append(el('em', '', String(i + 1)), nome, el('b', 'num ' + cls(e.nota), pct(e.nota)), el('p', '', `${Math.round((e.acerto || 0) * 100)}% de acerto · ${e.regra}`)); E.append(d); });
  const F = $('familias'); F.textContent = '';
  for (const [m, n] of (S.moedas || ['BTC', 'ETH', 'XAU']).map(m => [m, NOME_LONGO[m]])) {
    const fs = S.familias?.[m] || []; if (!fs.length) continue;
    const g = el('div', 'famgrupo'); g.append(el('div', 'k', n));
    [...fs].sort((a, b) => b.g / (b.g + b.p || 1) - a.g / (a.g + a.p || 1)).slice(0, 5).forEach(f => { const d = el('div', 'fam'), tot = f.g + f.p, taxa = tot ? f.g / tot : 0, br = el('div', 'barra'), i = el('i'); i.style.width = taxa * 100 + '%'; br.append(i);
      d.append(el('span', '', f.nome.split(' (')[0]), br, el('b', 'num', Math.round(taxa * 100) + '%')); g.append(d); });
    F.append(g);
  }
  if (!F.childElementCount) F.append(el('p', 'vazio', 'Aparece depois do primeiro estudo.'));
  const R = $('relatorio'), rel = S.relatorio;
  R.textContent = rel ? `Último estudo ${ago(new Date(rel.t).toISOString())}: ${rel.horas} h de dados, ${rel.variacoes || robos().length * 64} variações testadas em ${num(rel.segundos)} s. Melhor: ${rb(rel.lider)?.nome || '—'}. ${rel.mudaram.length ? 'Evoluíram: ' + rel.mudaram.join(', ') + '.' : 'Ninguém mudou de regra.'}` : 'O primeiro estudo acontece quando houver 5 h de preços guardados.';
}

/* ---------- mercado ---------- */
function calendario() {
  const C = $('calendario'); C.textContent = ''; const cs = S?.calendario || [];
  if (!S?.calendarioOk && !cs.length) { C.append(el('p', 'vazio', 'Calendário indisponível agora. Os operadores seguem sem ele.')); return; }
  if (!cs.length) C.append(el('p', 'vazio', 'Sem eventos relevantes por perto.'));
  let dia = '';
  for (const e of cs) {
    const d = new Date(e.t).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
    if (d !== dia) { dia = d; C.append(el('p', 'k', d)); }
    const row = el('div'); if (Math.abs(new Date(e.t) - Date.now()) < 20 * 60000) row.className = 'agora';
    const i = el('i'); i.style.background = e.impacto === 'alto' ? 'var(--dn)' : 'var(--aviso)';
    const tx = el('span'); tx.append(T(e.titulo), el('small', '', `  ${e.pais}`));
    row.append(el('span', 'num', hora(e.t)), i, tx, el('small', '', e.previsao ? `prev. ${e.previsao}` : '')); C.append(row);
  }
}
function noticias() {
  const H = $('humor'); H.textContent = '';
  [...(S?.moedas || ['BTC', 'ETH', 'XAU']), 'MACRO'].map(k => [k, NOME_LONGO[k].replace(' (XAUUSD)', '')]).forEach(([k, n]) => {
    const v = +(S?.humor?.[k]) || 0, c = el('div'), m = el('div', 'regua'), i = el('i');
    i.style.background = v >= 0 ? 'var(--up)' : 'var(--dn)'; i.style.left = v >= 0 ? '50%' : (50 + v * 50) + '%'; i.style.width = Math.abs(v) * 50 + '%'; m.append(i);
    c.append(el('small', '', n), el('b', 'num ' + (v > 0.1 ? 'up' : v < -0.1 ? 'dn' : ''), (v > 0 ? '+' : '') + num(v, 2)), m); H.append(c);
  });
  const N = $('noticias'); N.textContent = ''; const ns = (S?.noticias || []).slice(-25).reverse();
  if (!ns.length) N.append(el('p', 'vazio', 'Lendo as primeiras notícias...'));
  for (const n of ns) {
    const ok = T(n.link).startsWith('https://'), a = el(ok ? 'a' : 'div', 'n'); if (ok) { a.href = n.link; a.target = '_blank'; a.rel = 'noopener'; }
    const v = +n.nota || 0, ch = el('span', 'chip num', (v > 0 ? '+' : '') + num(v, 1));
    ch.style.background = v > 0.1 ? 'rgba(52,211,153,.14)' : v < -0.1 ? 'rgba(251,113,133,.14)' : 'rgba(255,255,255,.05)'; ch.style.color = v > 0.1 ? 'var(--up)' : v < -0.1 ? 'var(--dn)' : 'var(--fraco)';
    const tx = el('div'); tx.append(el('div', 'tt', T(n.resumo || n.titulo)), el('div', 'meta', `${T(n.fonte)} · ${(n.temas || []).map(t => NM[t] || 'economia').join(', ')} · ${ago(n.t)}${n.ia ? ' · lida pela IA' : ''}`));
    a.append(ch, tx); N.append(a);
  }
}
function diario() {
  const D = $('diarioLista'); D.textContent = ''; const dd = (S?.diario || []).slice(-40).reverse();
  if (!dd.length) D.append(el('p', 'vazio', 'O diário começa agora.'));
  for (const e of dd) { const row = el('div'), p = el('span'), r = pessoa(e.robo); if (r) { const n = el('b', '', r.nome + ': '); n.style.color = r.cor; p.append(n); } p.append(T(e.texto)); row.append(el('time', '', hora(e.t)), p); D.append(row); }
}

/* ---------- biblioteca ---------- */
async function carregarBiblioteca() {
  try { bib = await (await fetch('api/biblioteca')).json(); } catch { return; }
  biblioteca(); if (S) ficha();
}
function biblioteca() {
  if (!bib) return;
  $('bibSub').textContent = `${bib.referencias.length} obras clássicas e modernas`;
  const F = $('bibFiltro'); F.textContent = '';
  [['todas', 'Todas'], ...Object.entries(bib.areas)].forEach(([k, n]) => { const b = el('button', '', n); b.setAttribute('aria-pressed', k === areaBib); b.onclick = () => { areaBib = k; biblioteca(); }; F.append(b); });
  const L = $('livros'); L.textContent = '';
  bib.referencias.filter(x => areaBib === 'todas' || x.area === areaBib).sort((a, b) => a.ano - b.ano).forEach(x => {
    const d = el('article', 'livro'); d.style.setProperty('--ac', COR_AREA[x.area] || '#f5c542');
    d.append(el('div', 'ano', `${x.ano} · ${bib.areas[x.area]}`), el('h4', '', x.obra), el('div', 'autor', x.autor), el('p', '', x.ideia), el('p', 'apl', 'Na sala: ' + x.aplicado));
    if (x.usadaPor?.length) d.append(el('div', 'usa', 'Usada agora por: ' + x.usadaPor.join(', ')));
    L.append(d);
  });
  const N = $('novos'); N.textContent = '';
  $('novosSub').textContent = bib.atualizada ? `arXiv · atualizado ${ago(bib.atualizada)}` : 'arXiv · aguardando a primeira leitura';
  if (!bib.estudosNovos.length) N.append(el('p', 'vazio', 'Os estudos novos aparecem depois da primeira leitura do arXiv (precisa de internet na VPS).'));
  bib.estudosNovos.forEach(e => {
    const ok = T(e.link).startsWith('https://'), a = el(ok ? 'a' : 'div', 'novo'); if (ok) { a.href = e.link; a.target = '_blank'; a.rel = 'noopener'; }
    const tg = el('div', 'tags'); (e.familias || []).forEach(f => tg.append(el('span', 'f', bib.familias[f]?.nome.split(' (')[0] || f))); (e.temas || []).forEach(t => tg.append(el('span', '', t)));
    a.append(el('b', '', e.titulo), el('span', 'meta', `${(e.autores || []).join(', ')} · ${ago(e.t)}`), tg); N.append(a);
  });
}

/* ---------- navegação ---------- */
function render() { hud(); cotacoes(); kpis(); pausaBanner(); andaresUI(); linhaDia(); operaTreina(); etapasUI(); lado(); equipe(); pesquisa(); placar(); ficha(); conhecimento(); calendario(); noticias(); diario(); cena?.atualizar();
  $('subMarca').textContent = `${robos().length} operadores · ${(S.reporteres || []).length} repórteres · ${(S.pesquisa?.pessoas || []).length} pesquisadores · dinheiro fictício`; }
function escolher(id, rolar) {
  if (!rb(id)) { if (id === 'dan') focar('dan'); return; }
  sel = fichaId = id; ficha(); placar(); cena?.marcar(id);
  if (rolar) $('operador').scrollIntoView({ behavior: 'smooth' });
}
function limpar() { if (!sel) return; sel = null; cena?.marcar(); }
addEventListener('keydown', e => { if (e.key === 'Escape') limpar(); });
function focar(n) { foco = n || 0; andaresUI(); lado(); cena?.focar(foco); }
{ const lb = $('ladoBtn'), ld = $('lado'), abrir = v => { ld.classList.toggle('fechado', !v); lb.setAttribute('aria-expanded', String(v)); try { localStorage.setItem('ladoAberto', v ? '1' : '0'); } catch {} };
  let ini = null; try { ini = localStorage.getItem('ladoAberto'); } catch {}
  abrir(ini == null ? innerWidth >= 760 : ini === '1'); lb.onclick = () => abrir(ld.classList.contains('fechado')); }
document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { modo = b.dataset.m; document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b)); hud(); });
document.querySelectorAll('.abas button').forEach(b => b.onclick = () => focar(b.dataset.v === 'dan' ? 'dan' : 0));
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('on'), 4200); }
// destaca a seção visível na barra de navegação
const links = [...document.querySelectorAll('.secoes a')];
const vigia = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
links.forEach(a => { const s = document.querySelector(a.getAttribute('href')); if (s) vigia.observe(s); });

/* ---------- conexão ao vivo ---------- */
function conectar() {
  const es = new EventSource('api/ao-vivo');
  es.addEventListener('estado', e => {
    const d = JSON.parse(e.data);
    // pacote leve (a cada 5 s): mantém os campos pesados do último pacote completo (chega a cada minuto)
    if (d.leve && S) { const ant = new Map((S.robos || []).map(r => [r.id, r]));
      for (const r of d.robos) { const a = ant.get(r.id); if (a) for (const k in a) if (!(k in r)) r[k] = a[k]; }
      for (const k in S) if (!(k in d)) d[k] = S[k]; }
    S = d; ultimoSinal = Date.now(); render(); });
  es.addEventListener('precos', e => {
    const d = JSON.parse(e.data); if (!S) return; Object.assign(S.precos, d); ultimoSinal = Date.now(); cotacoes();
    for (const r of robos()) if (r.qtd > 0 && S.precos[r.moedaPos]) { const p = S.precos[r.moedaPos]; r.aberto = r.qtd * p * 0.999 - r.qtd * r.custo / 0.999; r.abertoPct = p * 0.998001 / r.custo - 1; }
    hud(); lado(); cena?.atualizarBaloes();
  });
  es.addEventListener('acao', e => {
    const d = JSON.parse(e.data), r = rb(d.robo); cena?.acao(d);
    if (r && d.tipo === 'venda') toast(`${r.nome} fechou ${NM[d.moeda]}: ${sgn(d.res)} (${pct(d.pct)}) · ${d.motivo}`);
  });
  es.addEventListener('alerta', e => { // um repórter levou notícia para uma sala
    const d = JSON.parse(e.data), rp = (S?.reporteres || []).find(x => x.id === d.de); if (!rp) return;
    rp.entrega = { sala: d.sala, nota: d.nota, t: Date.now() }; rp.atividade = 'entregando'; rp.atividadeDet = `levando para a ${nomeSala(d.sala)}: ${T(d.titulo).slice(0, 80)}`;
    for (const r of robos()) if (r.andar === d.sala && !(r.qtd > 0)) { r.atividade = 'noticias'; r.atividadeDet = `${T(d.titulo).slice(0, 90)} (via ${rp.nome})`; }
    toast(`${rp.nome} levou notícia para a ${nomeSala(d.sala)}: ${T(d.titulo).slice(0, 90)}`); cena?.atualizar();
  });
  es.addEventListener('ideia', e => { const d = JSON.parse(e.data), p = pessoa(d.autor); toast(`${p?.nome || 'Pesquisa'}: ${d.texto}`); });
  es.onerror = () => cotacoes();
}
conectar(); setInterval(cotacoes, 5000); carregarBiblioteca(); setInterval(carregarBiblioteca, 10 * 60000);

/* ---------- cena 3D (carregada à parte: se falhar, o resto da página funciona) ---------- */
const api = { estado: () => S, selecionado: () => sel, escolher: id => escolher(id, false), focar, limpar };
import('./cena.js').then(async m => { cena = await m.criarCena($('palco'), api); $('carregando').classList.add('fora'); if (S) cena.atualizar(); })
  .catch(err => { console.error(err); $('carregando').classList.add('fora'); $('palco').append(el('div', 'falha', 'Este aparelho não conseguiu abrir a cena 3D. O resto da página funciona normalmente.')); });
