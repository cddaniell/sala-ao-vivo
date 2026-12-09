// Centro de Pesquisa: 8 pesquisadores que não operam. Cada um toca até 2 ideias ao mesmo tempo:
// monta a hipótese (de um erro, de um livro, de uma dica, do hall da fama...), testa variações rodada a rodada
// no histórico com validação fora da amostra (walk-forward), anota cada teste no caderno e, no fim, dá o veredito.
// Ideia aprovada vai para o quadro de ideias e para o hall da fama, e os operadores testam no próximo estudo.
// Terminou uma, já começa outra.
import { CFG, MOEDAS, PESQUISADORES, ROBOS, ANDARES, ESTILOS, NOME_MOEDA, limitesDe } from './config.mjs';
import { S, diario, emitir } from './estado.mjs';
import { Indicadores } from './indicadores.mjs';
import { mutar, cruzar, aleatorio, normalizar, descreve, diferencas, chaveGenoma, FAMILIAS } from './estrategias.mjs';
import { avaliar } from './estudo.mjs';
import { REFERENCIAS, BASE_FAMILIA } from './biblioteca.mjs';
import { pct, num, sorteio, agoraISO, log } from './util.mjs';
import { registrarEvento } from './livro.mjs';
import { reprovacoes, descricaoRigor, acertoFora } from './rigor.mjs';

const LIVRE = { ...ESTILOS.livre, moedas: MOEDAS };
const POR_VEZ = 2; // ideias ao mesmo tempo por pesquisador
const nomeFam = f => FAMILIAS[f]?.nome.split(' (')[0] || f;
const pausa = () => new Promise(r => setImmediate(r));

let cache = { t: 0, I: {} };
function indicadores() {
  if (Date.now() - cache.t > 10 * 60000) {
    const I = {};
    for (const m of MOEDAS) if (S.velas[m].length >= CFG.minimoVelasEstudo) I[m] = new Indicadores(S.velas[m].slice(-CFG.velasEstudo));
    cache = { t: Date.now(), I };
  }
  return cache.I;
}

export function prepararPesquisa() {
  const P = (S.pesquisa ||= {});
  P.testes ||= 0; P.aprovadas ||= 0; P.reprovadas ||= 0; P.seq ||= 0;
  P.ideias ||= []; P.erros ||= []; P.dicas ||= []; P.vistas ||= [];
  P.pessoas ||= {};
  for (const b of PESQUISADORES) {
    const p = (P.pessoas[b.id] ||= { id: b.id, testes: 0, aprovadas: 0, reprovadas: 0, ativas: [], caderno: [], entrega: null, lendoAte: 0 });
    Object.assign(p, { nome: b.nome, genero: b.genero, cor: b.cor, foco: b.foco, perfil: b.perfil });
  }
  for (const id of Object.keys(P.pessoas)) if (!PESQUISADORES.some(b => b.id === id)) delete P.pessoas[id];
}

const anotar = (p, h, texto) => {
  const n = { t: agoraISO(), ideia: h?.titulo || '', texto };
  p.caderno.push(n); if (p.caderno.length > 40) p.caderno.shift();
  if (h) { h.notas.push(n); if (h.notas.length > 20) h.notas.shift(); }
};
// nota usada para comparar duas versões: o resultado manda; o acerto pesa mais para quem caça precisão
const pontos = (av, foco) => av.nota + (foco === 'precisao' ? 0.012 : 0.003) * av.acerto * Math.min(1, av.trades / 8);
const melhorou = (n, o, foco) => pontos(n, foco) > pontos(o, foco) + 0.0002 && n.b >= o.b - 0.0006 && n.c >= o.c - 0.0006;
const prontaOu = (m, I) => I[m] ? m : sorteio(Object.keys(I));
const robosDe = I => S.robos.filter(r => I[r.genoma.moeda]);
const nomeRobo = id => S.robos.find(r => r.id === id)?.nome || id;

// Monta uma hipótese nova de acordo com o foco do pesquisador.
function novaHipotese(p, I) {
  const prontos = robosDe(I), moedas = Object.keys(I);
  let g = null, titulo = '', origem = '', para = null, lim = LIVRE, dica = null, ler = false;
  const foco = p.foco;
  if (foco === 'erros') {
    const e = P().erros.shift(), r = e && S.robos.find(x => x.id === e.robo && I[x.genoma.moeda]);
    const alvo = r || [...prontos].sort((a, b) => (a.acertos / (a.operacoes || 1)) - (b.acertos / (b.operacoes || 1)))[0];
    if (alvo) { g = alvo.genoma; para = alvo.id; lim = { ...limitesDe(alvo.id), moedas: limitesDe(alvo.id).moedas.filter(m => I[m]) };
      titulo = r ? `Consertar o erro ${alvo.genero === 'f' ? 'da' : 'do'} ${alvo.nome} em ${NOME_MOEDA[e.m] || e.m}` : `Subir o acerto ${alvo.genero === 'f' ? 'da' : 'do'} ${alvo.nome}`;
      origem = r ? `perda de ${pct(e.pct)} (${e.motivo}${e.diag ? '; pesou contra: ' + e.diag : ''})` : 'quem menos acerta no escritório'; }
  } else if (foco === 'precisao') {
    const elite = moedas.flatMap(m => S.elite[m] || []), base = elite.length && Math.random() < 0.6 ? sorteio(elite).g : sorteio(prontos)?.genoma;
    if (base) { g = normalizar({ ...base, p: { ...base.p }, confianca: Math.max(base.confianca || 0, 0.62), alvo: Math.min(base.alvo, Math.max(0.12, base.stop * 0.6)) }, LIVRE);
      titulo = `Versão de alta precisão: ${nomeFam(g.estrategia)} em ${NOME_MOEDA[g.moeda]}`; origem = `meta de ${num(CFG.metaAcerto * 100, 0)}% de acerto`; }
  } else if (foco === 'dicas' && P().dicas.some(d => d.status === 'na fila')) {
    dica = P().dicas.find(d => d.status === 'na fila'); dica.status = 'testando'; dica.por = p.nome;
    const m = prontaOu(dica.moeda || sorteio(moedas), I);
    g = aleatorio(LIVRE, m, dica.familia, sorteio(prontos)?.genoma || S.robos[0].genoma);
    titulo = `Dica de ${dica.fonte}: ${nomeFam(dica.familia)} em ${NOME_MOEDA[m]}`; origem = `"${dica.texto.slice(0, 90)}"`; ler = true;
  } else if (foco === 'literatura' || foco === 'dicas') {
    const novos = (S.estudosNovos || []).filter(e => e.familias.length);
    if (novos.length && Math.random() < 0.5) {
      const e = sorteio(novos.slice(0, 40)), f = sorteio(e.familias);
      g = aleatorio(LIVRE, sorteio(moedas), f, sorteio(prontos)?.genoma || S.robos[0].genoma);
      titulo = `Artigo novo: ${nomeFam(f)} em ${NOME_MOEDA[g.moeda]}`; origem = `arXiv: "${e.titulo.slice(0, 80)}"`;
    } else {
      const f = sorteio(Object.keys(BASE_FAMILIA)), idRef = sorteio(BASE_FAMILIA[f]), ref = REFERENCIAS.find(x => x.id === idRef);
      g = aleatorio(LIVRE, sorteio(moedas), f, sorteio(prontos)?.genoma || S.robos[0].genoma);
      titulo = `${ref ? ref.autor.split(' (')[0] : 'Livro'}: ${nomeFam(f)} em ${NOME_MOEDA[g.moeda]}`; origem = ref ? `${ref.obra} (${ref.ideia ? ref.ano + "): " + ref.ideia.replace(/\.$/, "") : ref.ano + ")"}` : 'biblioteca';
    }
    ler = true;
  } else if (foco === 'noticias') {
    const r = sorteio(prontos);
    if (r) { g = normalizar({ ...r.genoma, p: { ...r.genoma.p }, noticias: 0.5 + Math.random() * 1.5, veto: -0.6 + Math.random() * 0.7, pausa: Math.random() < 0.5 ? 1 : 0 }, LIVRE);
      titulo = `Notícias na regra ${r.genero === 'f' ? 'da' : 'do'} ${r.nome}`; origem = `humor das notícias e calendário em ${NOME_MOEDA[g.moeda]}`; }
  } else if (foco === 'hall') {
    const m = sorteio(moedas.filter(x => (S.elite[x] || []).length)), e = m && S.elite[m][0];
    if (e) { g = e.g; titulo = `Melhorar a nº 1 do hall da fama de ${NOME_MOEDA[m]}`; origem = `${nomeFam(e.g.estrategia)}, acerto ${num((e.acerto || 0) * 100, 0)}%`; }
  } else if (foco === 'novas') {
    const m = sorteio(['SOL', 'DOGE', 'BNB'].filter(x => I[x])) || sorteio(moedas);
    const f = sorteio(Object.keys(FAMILIAS));
    g = aleatorio(LIVRE, m, f, sorteio(prontos)?.genoma || S.robos[0].genoma);
    titulo = `Regra nova para ${NOME_MOEDA[m]}: ${nomeFam(f)}`; origem = 'moeda nova no escritório';
  } else if (foco === 'mistura') {
    const a = sorteio(prontos), b = sorteio(prontos.filter(x => x.andar !== a?.andar));
    if (a && b) { g = cruzar(a.genoma, b.genoma, LIVRE); titulo = `Misturar ${a.nome} com ${b.nome}`; origem = `${nomeFam(a.genoma.estrategia)} + ${nomeFam(b.genoma.estrategia)}`; }
  }
  if (!g) { const m = sorteio(moedas), f = sorteio(Object.keys(FAMILIAS)); g = aleatorio(LIVRE, m, f, S.robos[0].genoma); titulo = `Ideia livre: ${nomeFam(f)} em ${NOME_MOEDA[m]}`; origem = 'exploração'; }
  g = normalizar({ ...g, p: { ...g.p }, moeda: prontaOu(g.moeda, I) }, lim.moedas?.length ? lim : LIVRE);
  const av = avaliar(g, I[g.moeda]);
  const h = { id: ++P().seq, titulo, origem, foco, g, av, ref: av, rodada: 0, max: CFG.testesPorIdeia, melhorias: 0, para, lim, dica: dica ? dica.id : null, notas: [], t: Date.now() };
  anotar(p, h, `Comecei: ${titulo}. Origem: ${origem}. Ponto de partida: acerto ${num(av.acerto * 100, 0)}%, nota ${pct(av.nota)}, ${av.trades} operações.`);
  if (ler) p.lendoAte = Date.now() + 40000;
  return h;
}

function rodar(p, h, I) {
  const forca = 0.32 * (1 - h.rodada / h.max) + 0.06;
  const fixa = h.dica != null; // dica: testa a família que a dica sugeriu, sem trocar
  const c = mutar(h.g, h.lim, forca, () => fixa ? h.g.estrategia : sorteio(h.lim.familias));
  if (!I[c.moeda]) c.moeda = h.g.moeda;
  const n = avaliar(c, I[c.moeda]);
  h.rodada++; p.testes++; P().testes++;
  if (melhorou(n, h.av, h.foco)) {
    anotar(p, h, `Teste ${h.rodada}: ${diferencas(h.g, c) || 'ajuste fino'}. Acerto ${num(h.av.acerto * 100, 0)}% → ${num(n.acerto * 100, 0)}%, nota ${pct(h.av.nota)} → ${pct(n.nota)}.`);
    h.g = c; h.av = n; h.melhorias++;
  }
}

function veredito(p, h) {
  const a = h.av, dica = h.dica != null ? P().dicas.find(d => d.id === h.dica) : null;
  const motivos = reprovacoes(a);
  if (h.para && a.nota <= h.ref.nota) motivos.push('não superou a regra atual');
  const ok = !motivos.length;
  const resumo = `acerto ${num(a.acerto * 100, 0)}% (fora da amostra ${num(acertoFora(a) * 100, 0)}% em ${a.tradesFora}), nota ${pct(a.nota)}, ${a.trades} operações, ${h.rodada} testes (${h.melhorias} melhoraram)`;
  if (dica) { dica.status = ok ? 'aprovada' : 'reprovada'; dica.resultado = ok ? resumo : motivos.join('; '); }
  // experimento registrado no livro: hipótese, versão de partida × versão final, resultados fora da amostra e benchmark
  registrarEvento('experimento', { ator: p.id, robo: h.para || null, resumo: `${ok ? 'APROVADA' : 'REPROVADA'}: ${h.titulo} (${p.nome})`, dados: { aprovada: ok, motivos, titulo: h.titulo, origem: h.origem, foco: h.foco, pesquisador: p.nome,
    moeda: h.g.moeda, estrategia: h.g.estrategia, rodadas: h.rodada, melhorias: h.melhorias, inicio: h.ref, final: a, regra: descreve(h.g), genoma: h.g,
    criterios: descricaoRigor() + '; se for para um robô, superar a regra atual' } });
  if (!ok) {
    p.reprovadas++; P().reprovadas++;
    anotar(p, h, `Reprovada: ${motivos.join('; ')}. Guardei o que aprendi e vou para a próxima.`);
    return;
  }
  p.aprovadas++; P().aprovadas++;
  const ideia = { bhB: a.bhB, bhC: a.bhC, retB: a.retB, retC: a.retC, quedaMax: a.quedaMax, id: h.id, titulo: h.titulo, origem: h.origem, autor: p.id, autorNome: p.nome, g: h.g, regra: descreve(h.g), estrategia: nomeFam(h.g.estrategia), moeda: h.g.moeda,
    nota: a.nota, acerto: a.acerto, trades: a.trades, tradesFora: a.tradesFora, acertoFora: acertoFora(a), b: a.b, c: a.c, testes: h.rodada, revisoes: [], para: h.para, adotadas: [], precisao: a.acerto >= CFG.metaAcerto, t: Date.now() };
  const k = chaveGenoma(h.g);
  P().ideias = [ideia, ...P().ideias.filter(x => chaveGenoma(x.g) !== k)].sort((x, y) => pontos(y, 'precisao') - pontos(x, 'precisao')).slice(0, 40);
  (S.elite[h.g.moeda] ||= []).push({ g: h.g, nota: a.nota, acerto: a.acerto, robo: p.id, t: Date.now() });
  anotar(p, h, `Aprovada! ${resumo}. Mandei para ${h.para ? nomeRobo(h.para) : 'a ' + (ANDARES.find(x => x.moeda === h.g.moeda)?.nome || 'sala')} e para o hall da fama.`);
  const sala = h.para ? S.robos.find(r => r.id === h.para)?.andar : ANDARES.find(x => x.moeda === h.g.moeda)?.n;
  if (sala) p.entrega = { sala, titulo: h.titulo, t: Date.now(), ate: Date.now() + 45000 };
  const texto = `Ideia aprovada: ${h.titulo} (${resumo}).${h.para ? ` ${nomeRobo(h.para)} testa no próximo estudo.` : ''}`;
  diario(p.id, texto);
  emitir('ideia', { autor: p.id, titulo: h.titulo, acerto: a.acerto, nota: a.nota, sala, texto });
}

let rodando = false;
export async function pesquisar() {
  if (rodando || !S.pesquisa) return; rodando = true;
  try {
    const I = indicadores(); if (!Object.keys(I).length) return;
    for (const b of PESQUISADORES) {
      const p = P().pessoas[b.id];
      while (p.ativas.length < POR_VEZ) p.ativas.push(novaHipotese(p, I));
      for (const h of p.ativas) { if (!I[h.g.moeda]) h.rodada = h.max; else rodar(p, h, I); await pausa(); }
      for (const h of p.ativas.filter(h => h.rodada >= h.max)) veredito(p, h);
      p.ativas = p.ativas.filter(h => h.rodada < h.max);
      // terminou uma? já começa a próxima
      while (p.ativas.length < POR_VEZ) p.ativas.push(novaHipotese(p, I));
    }
    revisarIdeias(I);
  } catch (e) { log('Erro na pesquisa:', e.stack || e.message); } finally { rodando = false; }
}
const P = () => S.pesquisa;

// Revisão das ideias aprovadas: a cada hora cada ideia é reavaliada nos dados mais novos com o mesmo rigor.
// Ideia que deixou de passar sai do quadro (fica registrada no livro com o motivo). Aprovação não é vitalícia.
let ultimaRevisao = 0;
export function revisarIdeias(I = indicadores(), forcar = false) {
  if (!S.pesquisa || (!forcar && Date.now() - ultimaRevisao < 3600e3)) return null;
  ultimaRevisao = Date.now();
  const mantidas = [], revogadas = [];
  for (const x of P().ideias) {
    if (!I[x.g.moeda]) { mantidas.push(x); continue; }
    const a = avaliar(x.g, I[x.g.moeda]), mot = reprovacoes(a);
    const rev = { t: Date.now(), trades: a.trades, tradesFora: a.tradesFora, acertoFora: acertoFora(a), retB: a.retB, retC: a.retC, ok: !mot.length };
    (x.revisoes ||= []).push(rev); x.revisoes = x.revisoes.slice(-12);
    if (mot.length) revogadas.push({ x, mot, a }); else { Object.assign(x, { nota: a.nota, acerto: a.acerto, trades: a.trades, tradesFora: a.tradesFora, acertoFora: acertoFora(a), b: a.b, c: a.c }); mantidas.push(x); }
  }
  for (const { x, mot, a } of revogadas) registrarEvento('ideia-revisada', { ator: 'revisão', robo: x.para || null, resumo: `REVOGADA: ${x.titulo} — ${mot[0]}`, dados: { titulo: x.titulo, autor: x.autorNome, aprovadaEm: x.t, motivos: mot, avaliacao: a, criterios: descricaoRigor() } });
  P().ideias = mantidas;
  P().ultimaRevisao = { t: Date.now(), revisadas: mantidas.length + revogadas.length, mantidas: mantidas.length, revogadas: revogadas.length };
  if (revogadas.length) log(`Revisão de ideias: ${revogadas.length} revogadas, ${mantidas.length} mantidas`);
  return P().ultimaRevisao;
}

// Erro de um operador: vai para a fila da pesquisadora de erros.
export function registrarErro(r, op, diag) {
  if (!S.pesquisa) return;
  P().erros.push({ robo: r.id, m: op.m, pct: op.pct, motivo: op.motivo, diag, t: Date.now() });
  if (P().erros.length > 30) P().erros.shift();
}

// Resumo para o site.
export function resumoPesquisa() {
  const P = S.pesquisa; if (!P) return null;
  const agora = Date.now();
  const pessoas = PESQUISADORES.map(b => {
    const p = P.pessoas[b.id], h = p.ativas[0], ent = p.entrega && p.entrega.ate > agora ? p.entrega : null;
    return { id: b.id, nome: b.nome, genero: b.genero, cor: b.cor, foco: b.foco, perfil: b.perfil, andar: 9, testes: p.testes, aprovadas: p.aprovadas, reprovadas: p.reprovadas,
      atividade: ent ? 'entregando' : p.lendoAte > agora ? 'lendo' : 'testando',
      atividadeDet: ent ? `levando ideia aprovada: ${ent.titulo}` : h ? `teste ${h.rodada}/${h.max}: ${h.titulo}` : 'preparando a próxima ideia',
      entrega: ent ? { sala: ent.sala, t: ent.t } : null,
      ativas: p.ativas.map(h => ({ titulo: h.titulo, origem: h.origem, rodada: h.rodada, max: h.max, acerto: h.av.acerto, nota: h.av.nota, inicio: h.ref.acerto })),
      caderno: p.caderno.slice(-8).reverse() };
  });
  const chefe = [...pessoas].sort((a, b) => b.aprovadas - a.aprovadas)[0];
  for (const p of pessoas) p.cargo = p === chefe && p.aprovadas > 0 ? (p.genero === 'f' ? 'Pesquisadora-chefe' : 'Pesquisador-chefe') : (p.genero === 'f' ? 'Pesquisadora' : 'Pesquisador');
  return { testes: P.testes, aprovadas: P.aprovadas, reprovadas: P.reprovadas, pessoas,
    ideias: P.ideias.slice(0, 16).map(({ g, ...x }) => x), dicas: P.dicas.slice(-14).reverse().map(d => ({ fonte: d.fonte, texto: d.texto, familia: nomeFam(d.familia), moeda: d.moeda, status: d.status, resultado: d.resultado || '', por: d.por || '', link: d.link || '', t: d.t })),
    errosNaFila: P.erros.length, revisao: P.ultimaRevisao || null };
}
