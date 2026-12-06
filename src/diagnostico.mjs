// Central de Diagnóstico: análise das operações REGISTRADAS no livro para descobrir por que um robô perde.
// Funções puras (recebem os dados, devolvem o diagnóstico) para poderem ser testadas sem servidor.
// Regra de honestidade: toda afirmação leva uma classe —
//   'fato'         número tirado direto do livro ou do código (verificável),
//   'evidencia'    padrão observado com teste estatístico a favor,
//   'hipotese'     explicação plausível que ainda precisa ser validada,
//   'insuficiente' não há dados para concluir.
// Nada aqui altera robôs, estratégias ou limites: o diagnóstico só lê.
import { resumir, wilson, AMOSTRA_MIN } from './metricas.mjs';

const H = 3600e3, DIA = 24 * H;
export const media = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
export const desvio = a => { if (a.length < 2) return 0; const m = media(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const mediana = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const r4 = x => Math.round(x * 1e4) / 1e4, r2 = x => Math.round(x * 100) / 100;
const pctTxt = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d).replace('.', ',') + '%';
const usdTxt = x => (x < 0 ? '−' : '') + 'US$ ' + Math.abs(x).toFixed(2).replace('.', ',');
const horaBR = t => +new Date(t).toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' });
const dataTxt = t => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/* ================= estatística ================= */
// função de distribuição da normal padrão (Abramowitz & Stegun 7.1.26)
export function normal(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}
// teste t de Welch (médias de duas amostras com variâncias diferentes). p bilateral pela aproximação de Bailey para a t de Student.
export function welch(a, b) {
  if (a.length < 2 || b.length < 2) return null;
  const va = desvio(a) ** 2 / a.length, vb = desvio(b) ** 2 / b.length, se = Math.sqrt(va + vb);
  if (!(se > 0)) return null;
  const t = (media(b) - media(a)) / se, df = (va + vb) ** 2 / ((va ** 2) / (a.length - 1) + (vb ** 2) / (b.length - 1));
  const z = t * (1 - 1 / (4 * df)) / Math.sqrt(1 + t * t / (2 * df));
  return { t, df, p: 2 * (1 - normal(Math.abs(z))), dif: media(b) - media(a) };
}
// gerador pseudoaleatório com semente (resultados reproduzíveis)
function rng(seed = 7) { let s = seed >>> 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Ponto de mudança: em que operação o resultado médio piorou mais (estatística t mínima entre "antes" e "depois").
// Como o ponto é escolhido olhando os dados, o p-valor comum seria otimista demais; por isso usamos um teste
// de permutação da MESMA busca (embaralha a ordem 300 vezes e vê quantas vezes o acaso produz uma piora igual ou maior).
function melhorCorte(xs, m) {
  const n = xs.length, pre = [0], pre2 = [0];
  for (const x of xs) { pre.push(pre.at(-1) + x); pre2.push(pre2.at(-1) + x * x); }
  let melhor = null;
  for (let k = m; k <= n - m; k++) {
    const na = k, nb = n - k, ma = pre[k] / na, mb = (pre[n] - pre[k]) / nb;
    const sa = Math.max(0, (pre2[k] - na * ma * ma) / (na - 1)), sb = Math.max(0, (pre2[n] - pre2[k] - nb * mb * mb) / (nb - 1));
    const se = Math.sqrt(sa / na + sb / nb); if (!(se > 0)) continue;
    const t = (mb - ma) / se;
    if (!melhor || t < melhor.t) melhor = { k, t, antes: ma, depois: mb };
  }
  return melhor;
}
export function pontoDeMudanca(xs, { permutacoes = 300, seed = 7 } = {}) {
  const n = xs.length, m = Math.max(5, Math.floor(n * 0.1));
  if (n < 2 * m || n < 12) return null;
  const obs = melhorCorte(xs, m); if (!obs) return null;
  const r = rng(seed), a = [...xs]; let pior = 0;
  for (let i = 0; i < permutacoes; i++) {
    for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; }
    const c = melhorCorte(a, m); if (c && c.t <= obs.t) pior++;
  }
  return { ...obs, p: (pior + 1) / (permutacoes + 1), n };
}
// Probabilidade de aparecer, em n operações, uma sequência de L ou mais perdas seguidas, se a chance de perder for q (cálculo exato).
export function chanceSequencia(n, L, q) {
  if (L <= 0) return 1; if (L > n) return 0; if (q <= 0) return 0; if (q >= 1) return 1;
  let est = new Array(L).fill(0); est[0] = 1; // est[j] = prob. de estar com j perdas seguidas e ainda sem ter chegado a L
  for (let i = 0; i < n; i++) {
    const nv = new Array(L).fill(0); let tot = 0;
    for (let j = 0; j < L; j++) { tot += est[j]; if (j + 1 < L) nv[j + 1] += est[j] * q; }
    nv[0] = tot * (1 - q); est = nv;
  }
  return 1 - est.reduce((s, x) => s + x, 0);
}
export function pearson(a, b) {
  const n = a.length; if (n < 3) return null;
  const ma = media(a), mb = media(b); let sab = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; sa += x * x; sb += y * y; }
  return sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : null;
}

/* ================= peças do diagnóstico ================= */
const item = (classe, texto, extra = {}) => ({ classe, texto, ...extra });
export function grupos(ops, chave, rotulo = k => k) {
  const g = new Map();
  for (const o of ops) { const k = typeof chave === 'function' ? chave(o) : o[chave]; if (k == null) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(o); }
  return [...g.entries()].map(([k, l]) => {
    const xs = l.map(o => o.resultado), m = media(xs), dp = desvio(xs);
    return { chave: k, rotulo: rotulo(k), n: l.length, liquido: r2(xs.reduce((s, x) => s + x, 0)), acerto: l.filter(o => o.resultado > 0).length / l.length, media: m, t: l.length > 1 && dp > 0 ? m / (dp / Math.sqrt(l.length)) : 0, custos: r2(l.reduce((s, o) => s + (o.taxas || 0), 0)) };
  });
}
// custo total da operação (taxas + slippage) e movimento bruto do preço, quando o prontuário tem os dados
function custosDe(o) {
  const d = o.dados || {}, c = d.custos;
  if (!c) return null;
  const slip = c.slippage ?? 0, taxas = (c.taxaEntrada ?? 0) + (c.taxaSaida ?? 0);
  return { slip, taxas, total: slip + taxas, movimento: d.resultado?.movimentoPrecoPct ?? null, custoPct: d.resultado?.movimentoPrecoPct != null ? d.resultado.movimentoPrecoPct - (d.resultado.pct ?? o.resultado_pct) : null };
}

/* ---------- diagnóstico individual: responde as 9 perguntas com evidências ---------- */
// ctx: { agora, ops (todas, leves, ordem de saída), detalhes (Map id → prontuário completo), eventos (do período), cfg: {taxa, slippage, inicial}, outros (resumo dos demais robôs por regime) }
export function diagnosticarRobo(robo, ctx) {
  const { agora = Date.now(), cfg = {} } = ctx;
  const ops = ctx.ops.filter(o => o.robo === robo.id).sort((a, b) => a.saida_t - b.saida_t);
  const det = o => ctx.detalhes?.get(o.id);
  const total = resumir(ops, cfg.inicial || 1000);
  const corte = agora - DIA;
  let recentes = ops.filter(o => o.saida_t >= corte), base = ops.filter(o => o.saida_t < corte), janela = 'últimas 24 h';
  if (recentes.length < 5 && ops.length >= 15) { recentes = ops.slice(-10); base = ops.slice(0, -10); janela = 'últimas 10 operações'; }
  const mR = resumir(recentes, cfg.inicial || 1000), mB = resumir(base, cfg.inicial || 1000);
  const perguntas = [];
  const ids = l => l.slice(0, 6).map(o => o.id);

  // 1. o que está acontecendo
  if (!ops.length) perguntas.push({ id: 'oque', pergunta: 'O que está acontecendo?', ...item('insuficiente', 'Nenhuma operação registrada no livro para este robô.') });
  else {
    const piores = [...recentes].sort((a, b) => a.resultado - b.resultado).filter(o => o.resultado < 0);
    perguntas.push({ id: 'oque', pergunta: 'O que está acontecendo?', ...item('fato',
      `Nas ${janela}: ${mR.n} operações, resultado ${usdTxt(mR.liquido)}, acerto ${mR.n ? Math.round(mR.acerto * 100) + '%' : '—'}, expectativa ${usdTxt(mR.expectativa)} por operação.` +
      (mB.n ? ` Antes disso: ${mB.n} operações, ${usdTxt(mB.liquido)}, acerto ${Math.round(mB.acerto * 100)}%, expectativa ${usdTxt(mB.expectativa)}.` : ' Não há histórico anterior para comparar.'),
      { ops: ids(piores), evidencias: piores.slice(0, 3).map(o => `${o.id}: ${usdTxt(o.resultado)} (${o.ativo}, ${o.motivo})`) }) });
  }

  // 2. quando começou a piorar
  const xs = ops.map(o => o.resultado_pct ?? 0), pm = pontoDeMudanca(xs);
  let inicio = null;
  if (!pm) perguntas.push({ id: 'quando', pergunta: 'Quando começou a piorar?', ...item('insuficiente', `São necessárias pelo menos 12 operações para localizar um ponto de mudança (há ${ops.length}).`) });
  else {
    const o = ops[pm.k]; inicio = o.saida_t;
    const sig = pm.p < 0.05 && pm.depois < pm.antes;
    perguntas.push({ id: 'quando', pergunta: 'Quando começou a piorar?', ...item(sig ? 'evidencia' : 'hipotese',
      sig ? `A partir de ${dataTxt(o.saida_t)} (operação ${pm.k + 1} de ${pm.n}): resultado médio por operação caiu de ${pctTxt(pm.antes, 3)} para ${pctTxt(pm.depois, 3)}. Teste de permutação: p = ${pm.p.toFixed(3)} (só ${Math.round(pm.p * 100)}% das ordens embaralhadas pioram tanto).`
        : `O ponto de maior piora fica em ${dataTxt(o.saida_t)} (${pctTxt(pm.antes, 3)} → ${pctTxt(pm.depois, 3)} por operação), mas o teste de permutação dá p = ${pm.p.toFixed(2)}: a mudança pode ser acaso.`,
      { ops: ids(ops.slice(pm.k)), dados: { k: pm.k, p: pm.p, antes: pm.antes, depois: pm.depois, t: o.saida_t } }) });
  }

  // 3. o que mudou (mudanças registradas perto do início, e diferenças entre os dois períodos)
  const ref = inicio || corte, evs = (ctx.eventos || []).filter(e => e.t >= ref - 12 * H && e.t <= agora && (!e.robo || e.robo === robo.id));
  const mudancas = evs.filter(e => ['versao-estrategia', 'controle', 'risco-limites', 'risco-pausa', 'servidor-iniciado', 'emergencia-ativada', 'emergencia-desativada'].includes(e.tipo));
  const difs = [];
  const antesP = inicio ? ops.filter(o => o.saida_t < inicio) : base, depoisP = inicio ? ops.filter(o => o.saida_t >= inicio) : recentes;
  const mix = (l, k) => { const g = {}; for (const o of l) g[o[k]] = (g[o[k]] || 0) + 1; return Object.entries(g).sort((a, b) => b[1] - a[1]).map(([x, n]) => `${x} ${Math.round(n / l.length * 100)}%`).slice(0, 3).join(', '); };
  if (antesP.length >= 3 && depoisP.length >= 3) {
    if (mix(antesP, 'ativo') !== mix(depoisP, 'ativo')) difs.push(`ativos: antes ${mix(antesP, 'ativo')}; depois ${mix(depoisP, 'ativo')}`);
    if (mix(antesP, 'estrategia') !== mix(depoisP, 'estrategia')) difs.push(`estratégia: antes ${mix(antesP, 'estrategia')}; depois ${mix(depoisP, 'estrategia')}`);
    const capA = media(antesP.map(o => o.capital || 0)), capD = media(depoisP.map(o => o.capital || 0));
    if (capA > 0 && Math.abs(capD / capA - 1) > 0.2) difs.push(`tamanho médio da posição: US$ ${capA.toFixed(0)} → US$ ${capD.toFixed(0)}`);
    const durA = mediana(antesP.map(o => o.duracao_s || 0)), durD = mediana(depoisP.map(o => o.duracao_s || 0));
    if (durA > 0 && (durD / durA > 2 || durD / durA < 0.5)) difs.push(`duração mediana: ${Math.round(durA / 60)} min → ${Math.round(durD / 60)} min`);
    const impA = antesP.filter(o => o.importada).length, impD = depoisP.filter(o => o.importada).length;
    if (impA && !impD) difs.push(`as ${impA} operações do período anterior vieram do histórico antigo (antes do livro), quando o sistema não cobrava slippage: a comparação antes/depois mistura dois modelos de custo`);
  }
  const versoes = [...new Set(depoisP.map(o => o.versao))].filter(v => v != null), versoesAntes = [...new Set(antesP.map(o => o.versao))].filter(v => v != null);
  if (versoes.some(v => !versoesAntes.includes(v))) difs.push(`versões da regra usadas depois: ${versoes.join(', ')} (antes: ${versoesAntes.join(', ') || '—'})`);
  perguntas.push({ id: 'mudou', pergunta: 'O que mudou?', ...item(mudancas.length || difs.length ? 'fato' : 'insuficiente',
    mudancas.length || difs.length ? `Registros perto do início da piora: ${mudancas.length ? mudancas.slice(-6).map(e => `${dataTxt(e.t)} ${e.resumo}`).join(' · ') : 'nenhuma mudança registrada'}. ${difs.length ? 'Diferenças entre os períodos: ' + difs.join('; ') + '.' : ''} Ligar uma dessas mudanças à piora é hipótese até ser testada.`
      : 'Nenhuma mudança de versão, controle, limite ou reinício registrada perto da piora, e os períodos não diferem em ativo, estratégia, tamanho ou duração.',
    { evidencias: mudancas.slice(-6).map(e => `${e.tipo} · ${dataTxt(e.t)}`), dados: { diferencas: difs } }) });

  // 4. condições de mercado que prejudicaram
  const porRegime = grupos(ops.filter(o => o.regime), 'regime').filter(g => g.n >= 3).sort((a, b) => a.media - b.media);
  const ruim = porRegime.find(g => g.n >= 8 && g.t <= -2), fraco = porRegime.find(g => g.media < 0);
  if (!porRegime.length) perguntas.push({ id: 'mercado', pergunta: 'Quais condições de mercado prejudicaram?', ...item('insuficiente', 'As operações ainda não têm regime de mercado registrado suficiente (precisa de 3+ por regime).') });
  else {
    const g = ruim || fraco;
    let txt = g ? `Pior regime: "${g.chave}" — ${g.n} operações, ${usdTxt(g.liquido)}, acerto ${Math.round(g.acerto * 100)}%, t = ${g.t.toFixed(2)}.` : 'Nenhum regime com resultado médio negativo.';
    const outro = g && ctx.outros?.[g.chave];
    if (g && outro && outro.n >= 10) txt += ` Os outros robôs no mesmo regime: ${outro.n} operações, média ${usdTxt(outro.media)} por operação${outro.media > 0 ? ' — positivo, então o regime sozinho não explica a perda deste robô' : ' — também negativo, o que sugere condição de mercado comum'}.`;
    const opsRuim = g ? ops.filter(o => o.regime === g.chave && o.resultado < 0) : [];
    perguntas.push({ id: 'mercado', pergunta: 'Quais condições de mercado prejudicaram?', ...item(ruim ? 'evidencia' : g ? 'hipotese' : 'fato', txt, { ops: ids(opsRuim), dados: { porRegime: porRegime.slice(0, 8) } }) });
  }

  // 5. excesso de operações
  const diasDe = l => l.length < 2 ? 1 : Math.max(1 / 24, (l.at(-1).saida_t - l[0].entrada_t) / DIA);
  const freqR = recentes.length / diasDe(recentes), freqB = base.length ? base.length / diasDe(base) : null;
  const dets = ops.map(det).filter(Boolean);
  const semChance = dets.filter(d => { const c = custosDe(d); return c && c.movimento != null && Math.abs(c.movimento) < Math.abs(c.custoPct || 0); });
  const over = freqB && freqR > 1.5 * freqB && freqR >= 10;
  perguntas.push({ id: 'excesso', pergunta: 'Está operando em excesso?', ...item(over ? 'evidencia' : recentes.length < 5 ? 'insuficiente' : 'fato',
    `Frequência: ${freqR.toFixed(1).replace('.', ',')} operações/dia nas ${janela}${freqB != null ? ` contra ${freqB.toFixed(1).replace('.', ',')}/dia antes` : ''}.` +
    (dets.length ? ` ${semChance.length} de ${dets.length} operações com prontuário (${Math.round(semChance.length / dets.length * 100)}%) tiveram movimento de preço menor que o próprio custo — nem acertando a direção dava para pagar a operação.` : '') +
    (over ? ' O ritmo subiu mais de 50%: indício de excesso de operações.' : ''),
    { ops: semChance.slice(0, 6).map(d => d.id), dados: { freqRecente: freqR, freqBase: freqB, semChance: semChance.length, comProntuario: dets.length } }) });

  // 6. entrada ou saída em momento ruim
  const perdasD = dets.filter(d => d.resultado < 0);
  const devolveu = perdasD.filter(d => { const e = d.dados?.evolucao, c = custosDe(d); return e && c && (e.mfe || 0) > Math.abs(c.custoPct || 0) * 1.5; });
  const stopRapido = perdasD.filter(d => d.motivo === 'stop' && (d.duracao_s || 0) < 180);
  const posStop = (ctx.eventos || []).filter(e => e.tipo === 'pos-saida' && e.robo === robo.id && e.dados?.minutos === 60);
  const voltou = posStop.filter(e => { const o = ops.find(x => x.id === e.op); return o && o.motivo === 'stop' && e.dados.desdeEntrada > 0; });
  const stops = ops.filter(o => o.motivo === 'stop').length;
  perguntas.push({ id: 'timing', pergunta: 'Está entrando ou saindo em momentos ruins?', ...item(perdasD.length < 5 ? 'insuficiente' : (devolveu.length + stopRapido.length) / perdasD.length > 0.4 ? 'evidencia' : 'fato',
    perdasD.length ? `Das ${perdasD.length} perdas com prontuário: ${devolveu.length} chegaram a estar no lucro (acima do custo) e terminaram no prejuízo (saída tardia); ${stopRapido.length} bateram o stop em menos de 3 minutos (entrada em ponto ruim ou stop curto demais).` +
      (stops ? ` Depois de ${voltou.length} dos ${stops} stops acompanhados por 60 min, o preço voltou acima da entrada.` : '') : 'Sem perdas com prontuário completo para analisar o momento da entrada e da saída.',
    { ops: [...devolveu, ...stopRapido].slice(0, 6).map(d => d.id), dados: { devolveu: devolveu.length, stopRapido: stopRapido.length, voltou: voltou.length } }) });

  // 7. problemas de execução e custos
  const comCusto = dets.map(d => ({ d, c: custosDe(d) })).filter(x => x.c);
  const slipTot = comCusto.reduce((s, x) => s + x.c.slip, 0), taxTot = comCusto.reduce((s, x) => s + x.c.taxas, 0);
  const viraria = comCusto.filter(x => x.d.resultado < 0 && x.d.resultado + x.c.slip > 0);
  const perdasC = comCusto.filter(x => x.d.resultado < 0);
  const liqC = comCusto.reduce((s, x) => s + x.d.resultado, 0);
  const diverg = comCusto.filter(x => { const e = x.d.dados?.entrada; return e?.precoMercado > 0 && e?.precoExecutado > 0 && Math.abs(e.precoExecutado / e.precoMercado - 1 - (e.slippagePct ?? cfg.slippage ?? 0)) > 0.0005; });
  const bloq = (ctx.eventos || []).filter(e => e.tipo === 'ordem-bloqueada' && e.robo === robo.id);
  perguntas.push({ id: 'execucao', pergunta: 'Há problemas de execução ou de custo?', ...item(!comCusto.length ? 'insuficiente' : viraria.length >= 3 && viraria.length / Math.max(1, perdasC.length) >= 0.25 ? 'evidencia' : 'fato',
    comCusto.length ? `Em ${comCusto.length} operações com custo registrado: taxas ${usdTxt(taxTot)} e slippage simulado ${usdTxt(slipTot)}, contra resultado líquido de ${usdTxt(liqC)}${liqC < 0 && slipTot + taxTot > 0 ? ` (os custos equivalem a ${Math.round((slipTot + taxTot) / Math.abs(liqC) * 100)}% do prejuízo)` : ''}. ${viraria.length} das ${perdasC.length} perdas teriam fechado no positivo sem o slippage. ${diverg.length ? diverg.length + ' operações com preço executado diferente do esperado pelo modelo.' : 'Preço executado bate com o modelo de execução em todas.'} ${bloq.length ? bloq.length + ' bloqueios do motor de risco registrados.' : ''}`
      : 'Sem operações com custos detalhados no prontuário (operações antigas importadas não têm esse dado).',
    { ops: viraria.slice(0, 6).map(x => x.d.id), dados: { slippage: r2(slipTot), taxas: r2(taxTot), liquido: r2(liqC), viraria: viraria.length, perdas: perdasC.length, divergencias: diverg.length, bloqueios: bloq.length } }) });

  // 8. alterações recentes de parâmetros e versões
  const porVersao = grupos(ops, 'versao', v => 'v' + v).sort((a, b) => a.chave - b.chave);
  const ultV = porVersao.at(-1), antV = porVersao.slice(0, -1).filter(g => g.n >= AMOSTRA_MIN).sort((a, b) => b.t - a.t)[0];
  const versEv = (ctx.eventos || []).filter(e => e.tipo === 'versao-estrategia' && e.robo === robo.id);
  perguntas.push({ id: 'alteracoes', pergunta: 'Houve alterações recentes nos parâmetros?', ...item(versEv.length ? 'fato' : porVersao.length ? 'fato' : 'insuficiente',
    `${versEv.length} troca(s) de versão registradas no período${versEv.length ? ': ' + versEv.slice(-3).map(e => `${dataTxt(e.t)} ${e.resumo}`).join(' · ') : ''}.` +
    (ultV ? ` Versão atual v${ultV.chave}: ${ultV.n} operações, ${usdTxt(ultV.liquido)}.` : '') +
    (antV && ultV && antV.chave !== ultV.chave ? ` Melhor versão anterior com amostra: v${antV.chave} (${antV.n} operações, ${usdTxt(antV.liquido)}, t = ${antV.t.toFixed(2)}).` : ''),
    { dados: { porVersao } }) });

  // 9. significância: piora real ou sequência normal de perdas?
  const qBase = mB.n >= AMOSTRA_MIN ? 1 - mB.acerto : (total.n ? 1 - total.acerto : null);
  let seqAtual = 0; for (let i = ops.length - 1; i >= 0 && ops[i].resultado <= 0; i--) seqAtual++;
  const pSeq = qBase != null && total.perdasSeguidas ? chanceSequencia(ops.length, total.perdasSeguidas, qBase) : null;
  const wt = welch(base.map(o => o.resultado_pct ?? 0), recentes.map(o => o.resultado_pct ?? 0));
  const icR = wilson(mR.vencedoras, mR.n), icB = wilson(mB.vencedoras, mB.n);
  let sigTxt, sigClasse;
  if (ops.length < AMOSTRA_MIN) { sigClasse = 'insuficiente'; sigTxt = `Só ${ops.length} operações: pouco para distinguir piora real de azar.`; }
  else {
    const sig = (pm && pm.p < 0.05 && pm.depois < pm.antes) || (wt && wt.p < 0.05 && wt.dif < 0);
    sigClasse = sig ? 'evidencia' : 'fato';
    sigTxt = (sig ? 'A piora é estatisticamente significativa (improvável de ser só uma sequência normal de perdas).' : 'A piora NÃO é estatisticamente significativa: é compatível com uma sequência normal de perdas para este robô.') +
      (wt ? ` Comparação recente × anterior: diferença de ${pctTxt(wt.dif, 3)} por operação, p = ${wt.p.toFixed(3)}.` : '') +
      (mR.n && mB.n ? ` Acerto recente ${Math.round(mR.acerto * 100)}% (IC 95% ${Math.round(icR[0] * 100)}–${Math.round(icR[1] * 100)}%) × anterior ${Math.round(mB.acerto * 100)}% (${Math.round(icB[0] * 100)}–${Math.round(icB[1] * 100)}%)${icR[1] < icB[0] ? ': os intervalos não se sobrepõem' : ': os intervalos se sobrepõem'}.` : '') +
      (pSeq != null ? ` Maior sequência de perdas: ${total.perdasSeguidas}; com a taxa de perda de ${Math.round(qBase * 100)}% a chance de isso acontecer em ${ops.length} operações é ${Math.round(pSeq * 100)}%.` : '');
  }
  perguntas.push({ id: 'significancia', pergunta: 'É uma piora real ou uma sequência normal de perdas?', ...item(sigClasse, sigTxt, { dados: { welch: wt, chanceSequencia: pSeq, sequenciaAtual: seqAtual, permutacao: pm?.p ?? null } }) });

  // situação resumida
  const significativa = perguntas.find(p => p.id === 'significancia').classe === 'evidencia';
  const situacao = !ops.length ? 'sem-dados' : ops.length < AMOSTRA_MIN ? 'amostra-pequena' : significativa ? 'degradando' : mR.liquido < 0 ? 'atencao' : 'estavel';
  return {
    id: robo.id, nome: robo.nome, cor: robo.cor, estrategia: robo.estrategia, situacao, janela, inicioPiora: inicio,
    metricas: { total, recente: mR, anterior: mB },
    porHora: grupos(ops, o => horaBR(o.entrada_t || o.saida_t), h => String(h).padStart(2, '0') + 'h').sort((a, b) => a.chave - b.chave),
    porAtivo: grupos(ops, 'ativo').sort((a, b) => a.liquido - b.liquido),
    porEstrategia: grupos(ops, 'estrategia').sort((a, b) => a.liquido - b.liquido),
    porRegime: porRegime, porMotivo: grupos(ops, 'motivo').sort((a, b) => a.liquido - b.liquido), porCategoria: grupos(ops.filter(o => o.categoria), 'categoria').sort((a, b) => b.n - a.n),
    porVersao, custos: perguntas.find(p => p.id === 'execucao').dados, seqAtual,
    perguntas,
  };
}

/* ---------- investigação coletiva e mapa de correlação ---------- */
export function coletivo(diags, ops, { agora = Date.now(), dias = 7, robos = [] } = {}) {
  const de = agora - dias * DIA, rec = ops.filter(o => o.saida_t >= de);
  const ids = diags.filter(d => d.metricas.total.n >= 5).map(d => d.id);
  // séries horárias de resultado por robô
  const serie = new Map(ids.map(id => [id, new Map()]));
  for (const o of rec) { const s = serie.get(o.robo); if (!s) continue; const b = Math.floor(o.saida_t / H); s.set(b, (s.get(b) || 0) + o.resultado); }
  const matriz = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = serie.get(ids[i]), b = serie.get(ids[j]), baldes = [...new Set([...a.keys(), ...b.keys()])];
    const ambos = baldes.filter(k => a.has(k) && b.has(k)).length;
    if (ambos < 6) continue;
    const r = pearson(baldes.map(k => a.get(k) || 0), baldes.map(k => b.get(k) || 0));
    if (r != null) matriz.push({ a: ids[i], b: ids[j], r: r4(r), n: baldes.length, ambos });
  }
  const meta = id => robos.find(r => r.id === id) || {};
  const degr = diags.filter(d => d.situacao === 'degradando' || d.situacao === 'atencao');
  // o que os robôs em piora têm em comum
  const contar = f => { const g = {}; for (const d of degr) for (const k of f(d)) g[k] = (g[k] || 0) + 1; return Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ chave: k, n, de: degr.length })); };
  const comum = {
    estrategias: contar(d => [meta(d.id).estrategia].filter(Boolean)),
    ativos: contar(d => d.porAtivo.filter(g => g.n >= 2).map(g => g.chave)),
    horas: contar(d => d.porHora.filter(g => g.liquido < 0 && g.n >= 2).map(g => g.rotulo)),
    estilos: contar(d => [meta(d.id).estilo].filter(Boolean)),
  };
  // início da piora simultâneo?
  const inicios = diags.filter(d => d.situacao === 'degradando' && d.inicioPiora).map(d => ({ id: d.id, nome: d.nome, t: d.inicioPiora })).sort((a, b) => a.t - b.t);
  let janelaMax = { n: 0 };
  for (const x of inicios) { const n = inicios.filter(y => y.t >= x.t && y.t < x.t + 6 * H).length; if (n > janelaMax.n) janelaMax = { n, de: x.t, ate: x.t + 6 * H }; }
  const ativos = diags.filter(d => d.metricas.total.n >= AMOSTRA_MIN);
  const pioraram = ativos.filter(d => d.metricas.recente.n && d.metricas.anterior.n && d.metricas.recente.expectativa < d.metricas.anterior.expectativa && d.metricas.recente.liquido < 0);
  const frac = ativos.length ? pioraram.length / ativos.length : 0;
  const conclusoes = [];
  if (!ativos.length) conclusoes.push(item('insuficiente', 'Ainda não há robôs com 10+ operações para comparar.'));
  else {
    conclusoes.push(item('fato', `${pioraram.length} de ${ativos.length} robôs com amostra pioraram no período recente e estão no prejuízo (${Math.round(frac * 100)}%).`));
    conclusoes.push(item(frac >= 0.6 ? 'evidencia' : frac >= 0.3 ? 'hipotese' : 'fato', frac >= 0.6 ? 'A falha é GENERALIZADA: atinge a maioria dos robôs, de estilos diferentes. Causas comuns (custo, execução, dados ou mercado) são mais prováveis que defeito em uma estratégia isolada.'
      : frac >= 0.3 ? 'A falha atinge parte relevante dos robôs: pode haver uma causa comum, a confirmar.' : 'A falha parece INDIVIDUAL: concentrada em poucos robôs.'));
    if (janelaMax.n >= 3) conclusoes.push(item('evidencia', `${janelaMax.n} robôs começaram a piorar dentro da mesma janela de 6 h (${dataTxt(janelaMax.de)} a ${dataTxt(janelaMax.ate)}): mudança simultânea.`));
    const altas = matriz.filter(m => m.r >= 0.5);
    if (altas.length) conclusoes.push(item('fato', `${altas.length} pares de robôs com correlação de resultados horários ≥ 0,5 — operam de forma parecida e tendem a ganhar e perder juntos.`));
    const est = comum.estrategias[0];
    if (est && degr.length >= 3 && est.n / degr.length >= 0.6) conclusoes.push(item('hipotese', `${est.n} dos ${degr.length} robôs em piora usam a estratégia "${est.chave}": a lógica dessa família pode estar inadequada ao mercado atual.`));
  }
  conclusoes.push(item('fato', 'Todos os robôs usam a mesma fonte de preços e o mesmo modelo de execução simulada (taxa + slippage): um problema nessas peças afeta todos ao mesmo tempo.'));
  return { matriz, ids, nomes: Object.fromEntries(ids.map(id => [id, diags.find(d => d.id === id)?.nome])), comum, inicios, simultaneo: janelaMax, fracaoPiorou: frac, pioraram: pioraram.map(d => d.id), conclusoes };
}

/* ---------- detector de mudança de mercado (a partir das velas de 1 min) ---------- */
// Sem volume: a fonte de preços entrega só preço. Isso é dito na tela em vez de inventar.
export function mercado(velasPorMoeda, { agora = Date.now(), bloco = 4 * H } = {}) {
  const ativos = {};
  const ret5 = {};
  for (const [m, v] of Object.entries(velasPorMoeda)) {
    if (!v || v.length < 120) { ativos[m] = { suficiente: false, n: v?.length || 0 }; continue; }
    const blocos = new Map();
    for (let i = 1; i < v.length; i++) { const k = Math.floor(v[i].t / bloco); if (!blocos.has(k)) blocos.set(k, []); blocos.get(k).push(i); }
    const lista = [];
    for (const [k, is] of blocos) {
      if (is.length < 30) continue;
      const rs = is.map(i => Math.log(v[i].c / v[i - 1].c)), vol = desvio(rs);
      const ini = v[is[0] - 1].c, fim = v[is.at(-1)].c, caminho = rs.reduce((s, x) => s + Math.abs(x), 0), er = caminho > 0 ? Math.abs(Math.log(fim / ini)) / caminho : 0;
      const alta = Math.max(...is.map(i => v[i].a ?? v[i].c)), baixa = Math.min(...is.map(i => v[i].b ?? v[i].c));
      const planas = is.filter(i => (v[i].a ?? v[i].c) === (v[i].b ?? v[i].c)).length / is.length;
      // rompimentos falsos: nova máxima de 60 min que em até 15 min volta abaixo da máxima anterior
      let romp = 0, falsos = 0;
      for (const i of is) {
        if (i < 61) continue;
        let mx = -Infinity; for (let j = i - 60; j < i; j++) mx = Math.max(mx, v[j].a ?? v[j].c);
        if ((v[i].c) > mx && v[i - 1].c <= mx) { romp++; let volta = false; for (let j = i + 1; j < Math.min(v.length, i + 16); j++) if (v[j].c < mx) { volta = true; break; } if (volta) falsos++; }
      }
      lista.push({ t: k * bloco, n: is.length, ret: fim / ini - 1, vol, er, amplitude: alta / baixa - 1, planas, rompimentos: romp, falsos });
    }
    lista.sort((a, b) => a.t - b.t);
    const vols = lista.map(b => b.vol), medVol = mediana(vols) || 0;
    for (let i = 0; i < lista.length; i++) {
      const b = lista[i];
      b.tendencia = b.er >= 0.3 ? (b.ret > 0 ? 'alta' : 'baixa') : 'lateral';
      b.volatilidade = medVol ? (b.vol > 1.5 * medVol ? 'alta' : b.vol < 0.67 * medVol ? 'baixa' : 'normal') : 'normal';
      b.choque = i > 0 && lista[i - 1].vol > 0 && (b.vol / lista[i - 1].vol > 2 || b.vol / lista[i - 1].vol < 0.5);
      b.rotulo = `${b.tendencia === 'lateral' ? 'lateral' : 'tendência de ' + b.tendencia} · volatilidade ${b.volatilidade}`;
    }
    const rec = lista.filter(b => b.t >= agora - DIA), ant = lista.filter(b => b.t < agora - DIA);
    const resumo = l => l.length ? { vol: media(l.map(b => b.vol)), er: media(l.map(b => b.er)), falsos: l.reduce((s, b) => s + b.falsos, 0), rompimentos: l.reduce((s, b) => s + b.rompimentos, 0), planas: media(l.map(b => b.planas)), lateral: l.filter(b => b.tendencia === 'lateral').length / l.length } : null;
    ativos[m] = { suficiente: true, n: v.length, de: v[0].t, ate: v.at(-1).t, blocos: lista, recente: resumo(rec), anterior: resumo(ant), choques: lista.filter(b => b.choque).map(b => b.t) };
    // retornos de 5 min para correlação entre ativos
    const r5 = new Map(); for (let i = 5; i < v.length; i += 5) r5.set(Math.floor(v[i].t / 300000), Math.log(v[i].c / v[i - 5].c)); ret5[m] = r5;
  }
  // correlação entre ativos: últimas 24 h × antes
  const ms = Object.keys(ret5), corr = [];
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
    const a = ret5[ms[i]], b = ret5[ms[j]], ks = [...a.keys()].filter(k => b.has(k)), lim = Math.floor((agora - DIA) / 300000);
    const kr = ks.filter(k => k >= lim), ka = ks.filter(k => k < lim);
    const rr = kr.length >= 30 ? pearson(kr.map(k => a.get(k)), kr.map(k => b.get(k))) : null, ra = ka.length >= 30 ? pearson(ka.map(k => a.get(k)), ka.map(k => b.get(k))) : null;
    corr.push({ a: ms[i], b: ms[j], recente: rr == null ? null : r4(rr), anterior: ra == null ? null : r4(ra), mudou: rr != null && ra != null && Math.abs(rr - ra) >= 0.3 });
  }
  const mudancas = [];
  for (const [m, a] of Object.entries(ativos)) {
    if (!a.suficiente || !a.recente || !a.anterior) continue;
    const rv = a.anterior.vol > 0 ? a.recente.vol / a.anterior.vol : 1;
    if (rv > 1.4) mudancas.push(item('fato', `${m}: volatilidade das últimas 24 h ${Math.round((rv - 1) * 100)}% MAIOR que antes.`, { ativo: m }));
    if (rv < 0.7) mudancas.push(item('fato', `${m}: volatilidade das últimas 24 h ${Math.round((1 - rv) * 100)}% MENOR que antes — movimentos menores dificultam pagar os custos.`, { ativo: m }));
    if (a.recente.lateral - a.anterior.lateral > 0.3) mudancas.push(item('fato', `${m}: mercado mais lateral nas últimas 24 h (${Math.round(a.recente.lateral * 100)}% dos blocos de 4 h, antes ${Math.round(a.anterior.lateral * 100)}%).`, { ativo: m }));
    const fr = a.recente.rompimentos ? a.recente.falsos / a.recente.rompimentos : null, fa = a.anterior.rompimentos ? a.anterior.falsos / a.anterior.rompimentos : null;
    if (fr != null && fa != null && a.recente.rompimentos >= 5 && fr - fa > 0.2) mudancas.push(item('fato', `${m}: rompimentos falsos subiram para ${Math.round(fr * 100)}% (antes ${Math.round(fa * 100)}%).`, { ativo: m }));
    if (a.recente.planas - a.anterior.planas > 0.15) mudancas.push(item('fato', `${m}: mais velas sem variação (${Math.round(a.recente.planas * 100)}%): sinal de liquidez menor ou de falha na fonte de preços.`, { ativo: m }));
  }
  for (const c of corr) if (c.mudou) mudancas.push(item('fato', `Correlação ${c.a}×${c.b} mudou de ${c.anterior.toFixed(2)} para ${c.recente.toFixed(2)} nas últimas 24 h.`));
  if (!mudancas.length) mudancas.push(item('fato', 'Nenhuma mudança forte de volatilidade, tendência, rompimentos ou correlação entre as últimas 24 h e o período anterior disponível.'));
  return { ativos, correlacao: corr, mudancas, volume: 'indisponível: a fonte de preços (Coinbase/Binance via ticker) fornece só preço, sem volume negociado; mudanças de volume não podem ser medidas.' };
}

/* ---------- auditoria técnica ---------- */
const SEV = ['Informativo', 'Atenção', 'Importante', 'Crítico'];
export function auditoriaTecnica({ agora = Date.now(), velas = {}, ultimoTick = {}, ops = [], detalhes = new Map(), eventos = [], cfg = {} }) {
  const achados = [];
  const add = (sev, descricao, evidencia, extra = {}) => achados.push({ t: extra.t || agora, severidade: sev, nivel: SEV.indexOf(sev), descricao, evidencia, robo: extra.robo || null, ops: extra.ops || [] });
  // 1) dados de mercado
  for (const [m, v] of Object.entries(velas)) {
    if (!v?.length) { add('Importante', `${m}: sem velas de preço`, 'nenhuma vela carregada'); continue; }
    const rec = v.filter(x => x.t >= agora - DIA);
    let gaps = 0, maiorGap = 0, dup = 0, ruins = 0;
    for (let i = 1; i < rec.length; i++) { const d = rec[i].t - rec[i - 1].t; if (d === 0) dup++; else if (d > 60000) { gaps += d / 60000 - 1; maiorGap = Math.max(maiorGap, d / 60000); } }
    for (const x of rec) { const a = x.a ?? x.c, b = x.b ?? x.c; if (!(x.c > 0) || a < Math.max(x.o ?? x.c, x.c) - 1e-12 || b > Math.min(x.o ?? x.c, x.c) + 1e-12 || a < b) ruins++; }
    if (dup) add('Importante', `${m}: ${dup} velas duplicadas nas últimas 24 h`, 'mesma hora de abertura registrada duas vezes');
    if (gaps > 30) add(maiorGap > 60 ? 'Importante' : 'Atenção', `${m}: ${Math.round(gaps)} minutos sem vela nas últimas 24 h (maior buraco ${Math.round(maiorGap)} min)`, 'velas incompletas: indicadores calculados sobre buracos ficam distorcidos');
    if (ruins) add('Crítico', `${m}: ${ruins} velas com máxima/mínima inconsistentes`, 'máxima menor que o fechamento ou mínima maior');
    const t = ultimoTick[m] || 0;
    if (t && agora - t > 5 * 60000) add('Crítico', `${m}: cotação parada há ${Math.round((agora - t) / 60000)} min`, `último preço em ${dataTxt(t)}`);
    else if (t && agora - t > 60000) add('Atenção', `${m}: último preço há ${Math.round((agora - t) / 1000)} s`, 'atraso na fonte de preços');
  }
  // 2) livro: duplicadas, sobreposições, conta do resultado, custos
  const porRobo = new Map(); for (const o of ops) { if (!porRobo.has(o.robo)) porRobo.set(o.robo, []); porRobo.get(o.robo).push(o); }
  for (const [robo, l] of porRobo) {
    l.sort((a, b) => (a.entrada_t || 0) - (b.entrada_t || 0));
    const vistos = new Map();
    for (const o of l) { const k = `${o.ativo}:${o.entrada_t}`; if (vistos.has(k)) add('Crítico', `Operação duplicada (${o.robo_nome || robo})`, `${vistos.get(k)} e ${o.id} têm o mesmo ativo e a mesma hora de entrada`, { robo, ops: [vistos.get(k), o.id], t: o.saida_t }); else vistos.set(k, o.id); }
    for (let i = 1; i < l.length; i++) if (!l[i].importada && !l[i - 1].importada && l[i].entrada_t < l[i - 1].saida_t - 1000) add('Importante', `Posições sobrepostas (${l[i].robo_nome || robo})`, `${l[i].id} abriu antes de ${l[i - 1].id} fechar — o robô só pode ter uma posição por vez`, { robo, ops: [l[i - 1].id, l[i].id], t: l[i].saida_t });
  }
  const taxa = cfg.taxa ?? 0.001;
  let difs = 0, semCusto = 0;
  for (const d of detalhes.values()) {
    if (d.importada) continue;
    const bruto = d.qtd * d.saida_preco * (1 - taxa), calc = bruto - (d.capital || 0);
    if (d.qtd > 0 && d.capital > 0 && Math.abs(calc - d.resultado) > Math.max(0.02, Math.abs(d.resultado) * 0.01)) { difs++; if (difs <= 5) add('Crítico', `Resultado registrado não bate com o recalculado (${d.robo_nome})`, `${d.id}: registrado ${usdTxt(d.resultado)}, recalculado ${usdTxt(calc)} (qtd × preço de saída × (1 − taxa) − capital)`, { robo: d.robo, ops: [d.id], t: d.saida_t }); }
    if (!d.dados?.custos) semCusto++;
    const ind = d.dados?.entrada?.regime?.indicadores;
    if (ind && Object.values(ind).some(x => typeof x === 'number' && !Number.isFinite(x))) add('Atenção', `Indicador inválido na entrada (${d.robo_nome})`, `${d.id}: indicador com valor não numérico no momento da entrada`, { robo: d.robo, ops: [d.id], t: d.saida_t });
  }
  if (difs > 5) add('Crítico', `${difs} operações com resultado divergente do recalculado`, 'só as 5 primeiras foram listadas');
  if (semCusto) add('Atenção', `${semCusto} operações sem custos detalhados`, 'o prontuário não traz taxas e slippage separados');
  const imp = ops.filter(o => o.importada).length;
  if (imp) add('Informativo', `${imp} operações vieram do histórico antigo (antes do livro de registros)`, 'o sistema antigo não aplicava slippage e não guardava custos: comparar o desempenho antigo com o atual mistura modelos de custo diferentes');
  const semTaxa = ops.filter(o => !o.importada && !(o.taxas > 0)).length;
  if (semTaxa) add('Importante', `${semTaxa} operações novas com custo zero`, 'toda operação deveria pagar taxa: custo não contabilizado');
  // 3) eventos: falhas, reinícios, bloqueios
  const iniciados = eventos.filter(e => e.tipo === 'servidor-iniciado'), parados = eventos.filter(e => e.tipo === 'servidor-parado');
  for (const e of iniciados) { const ant = eventos.filter(x => x.t < e.t && (x.tipo === 'servidor-iniciado' || x.tipo === 'servidor-parado')).at(-1); if (ant && ant.tipo === 'servidor-iniciado') add('Importante', 'Reinício sem desligamento limpo', `servidor iniciado em ${dataTxt(e.t)} sem registro de desligamento antes: queda, falta de energia ou processo encerrado à força`, { t: e.t }); }
  const ini24 = iniciados.filter(e => e.t >= agora - DIA).length;
  if (ini24 >= 3) add('Atenção', `${ini24} reinícios do servidor nas últimas 24 h`, 'cada reinício recarrega os preços e pode interromper o acompanhamento das posições', { t: agora });
  for (const e of iniciados.filter(e => e.dados?.slippage != null)) { const ant = iniciados.filter(x => x.t < e.t && x.dados?.slippage != null).at(-1); if (ant && (ant.dados.slippage !== e.dados.slippage || ant.dados.taxa !== e.dados.taxa)) add('Importante', 'Modelo de custo mudou entre reinícios', `slippage ${ant.dados.slippage} → ${e.dados.slippage}, taxa ${ant.dados.taxa} → ${e.dados.taxa} em ${dataTxt(e.t)}`, { t: e.t }); }
  const erros = eventos.filter(e => e.tipo === 'admin-erro' || e.tipo === 'erro');
  if (erros.length) add('Atenção', `${erros.length} erros registrados no período`, erros.slice(-3).map(e => e.resumo).join(' · '), { t: erros.at(-1).t });
  const bloq = eventos.filter(e => e.tipo === 'ordem-bloqueada' && e.t >= agora - DIA);
  if (bloq.length >= 20) add('Informativo', `${bloq.length} ordens bloqueadas pelo motor de risco nas últimas 24 h`, 'bloqueios são proteção, não falha; muitos bloqueios indicam limites sendo atingidos com frequência', { t: agora });
  void parados;
  achados.sort((a, b) => b.nivel - a.nivel || b.t - a.t);
  return { achados, contagem: Object.fromEntries(SEV.map(s => [s, achados.filter(a => a.severidade === s).length])), verificados: ['velas duplicadas, buracos e máxima/mínima inconsistentes', 'cotação parada', 'operações duplicadas e posições sobrepostas', 'resultado registrado × recalculado', 'custos ausentes ou zerados', 'indicadores não numéricos na entrada', 'preço executado × modelo de execução (no diagnóstico de cada robô)', 'reinícios sem desligamento limpo', 'mudança do modelo de custo entre reinícios', 'erros registrados'], naoVerificavel: ['ordens rejeitadas pela corretora e falhas de API de execução: não há corretora conectada (paper trading com execução simulada)', 'volume e livro de ofertas: a fonte de preços não fornece'] };
}

/* ---------- recomendações (nunca aumentam risco) ---------- */
export const OPCOES = { manter: 'Manter', reduzir: 'Reduzir exposição', suspender: 'Suspender novas entradas', revisar: 'Revisar indicadores ou parâmetros', investigar: 'Investigar problema técnico', testar: 'Testar alternativa no laboratório', reverter: 'Reverter para versão anterior validada', coletar: 'Manter e coletar mais dados' };
export function recomendar(d, achados = []) {
  const p = id => d.perguntas.find(x => x.id === id);
  const tec = achados.filter(a => a.robo === d.id && a.nivel >= 2);
  const out = [];
  const rec = (opcao, problema, evidencia, causa, confianca, acao, riscos, validacao) => out.push({ opcao, nome: OPCOES[opcao], problema, evidencia, causa, confianca, acao, riscos, validacao, exigeAutorizacao: opcao !== 'manter' && opcao !== 'coletar' });
  const exec = p('execucao'), excesso = p('excesso'), alt = p('alteracoes');
  if (tec.length) rec('investigar', `${tec.length} achado(s) técnico(s) importantes ou críticos ligados a este robô`, tec.slice(0, 3).map(a => a.descricao).join('; '), 'Hipótese: erro de dados ou de registro distorce o resultado.', 'alta', 'Corrigir a falha técnica antes de qualquer conclusão sobre a estratégia.', 'Concluir sobre a estratégia com dados errados.', 'Recalcular as operações afetadas e repetir o diagnóstico.');
  if (d.situacao === 'sem-dados' || d.situacao === 'amostra-pequena') { rec('coletar', `Só ${d.metricas.total.n} operações`, 'amostra abaixo de 10 operações', 'Informação insuficiente.', 'baixa', 'Não mudar nada; acompanhar até ter amostra.', 'Agir sobre ruído.', 'Repetir o diagnóstico com 10+ operações.'); return out; }
  const custoForte = exec?.classe === 'evidencia', semChance = excesso?.dados?.comProntuario ? excesso.dados.semChance / excesso.dados.comProntuario : 0;
  if (custoForte || semChance > 0.3) rec('revisar', 'Os custos por operação (taxa + slippage) consomem o ganho', `${exec?.dados?.viraria ?? 0} de ${exec?.dados?.perdas ?? 0} perdas virariam ganho sem slippage; ${Math.round(semChance * 100)}% das operações moveram menos que o custo`,
    'Hipótese: alvo e stop pequenos demais para o custo atual de ida e volta; a regra foi otimizada quando o custo simulado era menor.', d.metricas.total.n >= 30 ? 'média' : 'baixa',
    'Testar no laboratório uma versão experimental com alvo maior e menos operações (sem tocar na regra em produção).', 'Alvos maiores reduzem a taxa de acerto; pode piorar em mercado lateral.', 'Backtest com o custo atual + teste fora da amostra + acompanhamento em paper antes de qualquer troca.');
  if (excesso?.classe === 'evidencia') rec('reduzir', 'Ritmo de operações subiu mais de 50%', excesso.texto, 'Hipótese: o robô passou a entrar em sinais mais fracos.', 'média', 'Limitar operações por dia ou aumentar o intervalo mínimo entre operações (controle do robô).', 'Perder boas oportunidades.', 'Comparar expectativa por operação nos próximos dias.');
  if (d.situacao === 'degradando') {
    const vs = alt?.dados?.porVersao || [], atual = vs.at(-1), boa = vs.slice(0, -1).filter(v => v.n >= 10 && v.t > 1).sort((a, b) => b.t - a.t)[0];
    if (boa && atual && atual.media < 0) rec('reverter', `A versão atual (v${atual.chave}) perde; a v${boa.chave} teve resultado positivo e consistente`, `v${atual.chave}: ${atual.n} op., ${usdTxt(atual.liquido)} · v${boa.chave}: ${boa.n} op., ${usdTxt(boa.liquido)}, t = ${boa.t.toFixed(2)}`,
      'Hipótese: a última troca de versão piorou a regra.', boa.n >= 30 ? 'média' : 'baixa', 'Comparar as versões no comparador e, se confirmado, restaurar a anterior com autorização (fica registrado).', 'O mercado mudou e a versão antiga também pode não servir mais.', 'Backtest das duas versões no mesmo período recente + paper trading.');
    const dd = d.metricas.recente.ddMax;
    rec(dd >= 0.05 ? 'suspender' : 'reduzir', 'Piora estatisticamente significativa', p('significancia').texto, 'A causa exata depende das hipóteses acima; enquanto não validadas, reduzir a perda.', 'média',
      dd >= 0.05 ? 'Colocar em modo observação (registra sinais sem abrir posições) até a causa ser validada. Posições abertas continuam sendo geridas pelas regras atuais.' : 'Reduzir o capital máximo por operação do robô.',
      'Se a piora for temporária, deixa de capturar a recuperação.', 'Acompanhar os sinais em observação: se a expectativa voltar a ser positiva com 20+ sinais, reativar com autorização.');
    rec('testar', 'Buscar uma variação melhor sem tocar na produção', 'piora significativa confirmada', 'Hipótese a testar no laboratório.', 'baixa', 'Rodar experimentos isolados (custos, alvo maior, menos operações).', 'Sobreajuste ao passado recente.', 'Exigir lucro nos trechos fora da amostra e número mínimo de operações.');
  } else if (d.situacao === 'atencao') rec('manter', 'Resultado recente negativo, mas sem piora estatisticamente significativa', p('significancia').texto, 'Compatível com uma sequência normal de perdas.', 'média', 'Manter sem mudanças e reavaliar com mais operações.', 'Se a piora for real, ela continua até a próxima avaliação (os limites de risco seguem valendo).', 'Repetir o diagnóstico diariamente.');
  else if (!out.length) rec('manter', 'Desempenho estável', 'sem piora significativa', '—', 'média', 'Manter.', '—', 'Acompanhamento diário.');
  return out;
}

/* ---------- supervisor independente: confronta as conclusões dos módulos ---------- */
export function supervisionar({ diags, col, merc, aud }) {
  const notas = [];
  const add = (classe, texto, origem, questiona = null) => notas.push({ classe, texto, origem, questiona });
  const crit = aud.achados.filter(a => a.nivel === 3);
  if (crit.length) add('fato', `${crit.length} achado(s) técnico(s) crítico(s). Enquanto não forem corrigidos, conclusões sobre estratégia ficam em suspenso: podem ser efeito de dado errado.`, 'auditoria técnica');
  // regime atribuído × outros robôs no mesmo regime
  for (const d of diags) {
    const q = d.perguntas.find(p => p.id === 'mercado');
    if (q?.classe === 'evidencia' && /positivo, então o regime sozinho não explica/.test(q.texto)) add('hipotese', `${d.nome}: o diagnóstico aponta o regime de mercado, mas outros robôs lucraram no mesmo regime. A causa provável é a regra deste robô, não o mercado.`, 'diagnóstico individual', 'condição de mercado');
    const rs = d.perguntas.find(p => p.id === 'significancia');
    if (d.situacao === 'degradando' && d.metricas.total.n < 30) add('insuficiente', `${d.nome}: piora significativa com só ${d.metricas.total.n} operações — confiança limitada.`, 'diagnóstico individual', 'significância');
    void rs;
  }
  // causa comum × causas individuais
  const comCusto = diags.filter(d => d.perguntas.find(p => p.id === 'execucao')?.classe === 'evidencia');
  if (col.fracaoPiorou >= 0.5 && comCusto.length >= Math.max(3, diags.length * 0.3)) add('evidencia', `A piora é generalizada (${Math.round(col.fracaoPiorou * 100)}% dos robôs) e em ${comCusto.length} robôs o slippage sozinho transforma perdas em ganhos. Uma causa comum de custo é mais provável do que ${comCusto.length} defeitos independentes.`, 'investigação coletiva + execução');
  else if (col.fracaoPiorou >= 0.5) add('hipotese', 'A piora é generalizada, mas sem evidência forte de custo: verificar mercado e dados como causa comum.', 'investigação coletiva');
  const mudouMerc = merc.mudancas.some(m => !/^Nenhuma mudança/.test(m.texto));
  if (col.fracaoPiorou >= 0.5 && !mudouMerc) add('hipotese', 'Muitos robôs pioraram mas o detector não encontrou mudança forte de mercado nas últimas 24 h: a causa mais provável é interna (custos, execução, versões).', 'detector de mercado', 'mudança de mercado');
  if (mudouMerc && col.fracaoPiorou < 0.3) add('fato', 'O mercado mudou, mas a maioria dos robôs não piorou: a mudança de mercado não explica sozinha as perdas individuais.', 'detector de mercado', 'mudança de mercado');
  if (aud.achados.some(a => /histórico antigo/.test(a.descricao))) add('fato', 'Parte do histórico veio do sistema antigo, que não cobrava slippage. Toda comparação "antes × depois" desse histórico superestima a piora: uma parte da diferença é só a mudança de contabilidade do custo.', 'auditoria técnica', 'comparação antes × depois');
  // recomendações agressivas nunca passam
  add('fato', 'Nenhuma recomendação aumenta risco, tamanho de posição ou frequência para recuperar prejuízo (sem martingale). Toda ação exige autorização e fica registrada.', 'regras da central');
  if (!notas.some(n => n.classe !== 'fato')) add('insuficiente', 'Ainda não há conflitos ou conclusões para questionar com os dados atuais.', 'supervisor');
  return notas;
}
