// Decisões ao vivo a cada 2 s: a regra de cada operador dá o sinal, o cérebro dá uma pontuação (não é probabilidade
// calibrada; a calibração real aparece no painel Inteligência), o motor de risco autoriza, reduz ou bloqueia a ordem.
// Toda operação fechada vira um PRONTUÁRIO no livro imutável: entrada, hipótese, indicadores, regime, stop e alvo,
// evolução (melhor e pior momento), saída, custos, análise do erro ou do acerto e o que o preço fez depois.
import { CFG, MOEDAS, NOME_MOEDA, BINANCE, QUAL } from './config.mjs';
import { S, diario, licao, emitir, salvarLogo } from './estado.mjs';
import { observar, valido } from './auditoria.mjs';
import { P, tickMoeda } from './mercado.mjs';
import { humorPara } from './noticias.mjs';
import { eventoForte } from './calendario.mjs';
import { vigiarPausa, pausadoPorNoticia, textoPausa } from './pausa.mjs';
import { Indicadores, caracteristicas, CARACTERISTICAS } from './indicadores.mjs';
import { sinal, leitura, FAMILIAS, gestaoEntrada, tendenciaMaiorOk } from './estrategias.mjs';
import { prever, aprenderOnline, aprendizados, diagnostico } from './cerebro.mjs';
import { registrarErro } from './pesquisa.mjs';
import { regimeEm, hipotese } from './regime.mjs';
import { analisar, regimesRuins } from './analise.mjs';
import { autorizar, estadoDe, intervaloDe, registrarFechamento, registrarAbertura, atualizarPicos } from './risco.mjs';
import { registrarOperacao, registrarEvento, operacoesLeves } from './livro.mjs';
import { r2, r6, usd, pct, num, hojeBR } from './util.mjs';
import { agregar } from './velas.mjs';
import { escalar, ehTitular, treinoDe, abrirTreino, gerirTreino } from './escalacao.mjs';
import { contexto } from './inteligencia.mjs';

function registrarDia(r, res) {
  const d = S.dias[hojeBR()] ||= { pl: 0, trades: 0, ganhos: 0, andares: {} };
  d.pl = r2(d.pl + res); d.trades++; if (res > 0) d.ganhos = (d.ganhos || 0) + 1;
  d.andares[r.andar] = r2((d.andares[r.andar] || 0) + res);
  const ks = Object.keys(S.dias).sort(); for (const k of ks.slice(0, -90)) delete S.dias[k];
}
const lembrar = (lista, item, max) => { lista.push(item); if (lista.length > max) lista.splice(0, lista.length - max); };
// Confluência: confirmações independentes para ENTRAR com o dinheiro da conta. Mais concordância = mais chance de acerto.
// 1) tendência maior a favor; 2) contexto de 6 meses (não comprar no topo da faixa nem em horário historicamente ruim);
// 3) cérebro acima de 50%; 4) última hora de alta. Conta só as aplicáveis (o cérebro sem treino não conta).
export function confluencia(r, m, J, i, chance) {
  const lista = [];
  const add = (nome, aplic, ok) => { if (aplic) lista.push({ nome, ok: !!ok }); };
  add('tendência maior a favor', true, tendenciaMaiorOk(J, i));
  const cx = contexto(m, J.v[i].t, J.v[i].c);           // [sazonal, posição na faixa de 6m, líder]
  add('contexto de 6 meses', !!cx, cx && cx[1] < 0.9 && cx[0] >= -0.3);
  add('cérebro acima de 50%', chance != null, chance != null && chance >= 0.5);
  const n60 = Math.max(2, Math.round(60 / (J.tf || 1))), r60 = J.get('ret', n60)[i];
  add('última hora em alta', Number.isFinite(r60), r60 > 0);
  const aplic = lista.length, ok = lista.filter(x => x.ok).map(x => x.nome), favor = ok.length;
  const faltou = lista.filter(x => !x.ok).map(x => 'falta ' + x.nome).join('; ') || 'tudo a favor';
  return { favor, aplic, ok, faltou, lista };
}
const nomeFam = f => FAMILIAS[f]?.nome.split(' (')[0] || f;
let I = {}; // indicadores da rodada atual
// Indicadores em velas de tf minutos (só períodos já fechados). Refeitos apenas quando fecha uma vela nova.
const cacheTf = {};
function indTf(m, tf, agora) {
  if (!tf || tf <= 1) return I[m];
  const ms = tf * 60000, fechada = Math.floor(agora / ms) * ms - ms, k = m + ':' + tf, c = cacheTf[k];
  if (c && c.fechada === fechada) return c.J;
  const v = agregar(S.velas[m].slice(-(tf * 320)), tf, agora);
  if (v.length < 3) return null;
  const J = new Indicadores(v); J.tf = tf; cacheTf[k] = { fechada, J };
  return J;
}

// Contribuição de cada característica para a pontuação do cérebro nesta entrada.
const contribuicoes = (c, x) => !x || c.n < 20 ? [] : c.w.map((w, i) => ({ id: CARACTERISTICAS[i].id, nome: CARACTERISTICAS[i].nome, v: Math.round(w * (x[i] || 0) * 1e4) / 1e4 }))
  .filter(o => o.id !== 'vies' && Math.abs(o.v) > 0.02).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5);

export function vender(r, p, motivo) {
  const m = r.moedaPos, e = r.entrada || {}, agora = Date.now();
  const fill = p * (1 - CFG.slippage);                                  // execução simulada: vende um pouco abaixo
  const bruto = r.qtd * fill * (1 - CFG.taxa), investido = e.valor ?? r.qtd * r.custo / (1 - CFG.taxa), res = bruto - investido, x = bruto / investido - 1;
  r.caixa = r2(r.caixa + bruto); registrarDia(r, res); registrarFechamento(r, res);
  if (res >= 0) { r.ganhos = r2(r.ganhos + res); r.acertos++; } else { r.perdas = r2(r.perdas - res); r.erros++; }
  r.operacoes++; r.ultimaOp = agora;
  const id = e.id || `${CFG.modo}-${r.id}-${e.t || agora}`;
  const op = { id, m, est: e.genoma?.estrategia ?? e.familia ?? r.genoma.estrategia, entrada: r.custo, saida: fill, res: r2(res), pct: Math.round(x * 1e5) / 1e5, motivo, abriu: e.t || agora, fechou: agora, chance: e.chance ?? null };
  lembrar(r.historico, op, 60);
  r.ultimoResultado = { res: op.res, pct: op.pct, m, t: agora };

  // prontuário completo no livro imutável
  const ind = I[m], i = ind ? ind.n - 1 : -1, regS = i >= 0 ? regimeEm(ind, i, m) : null;
  const evo = e.evo || { mfe: 0, mae: 0 }, pMerc = e.precoMercado || r.custo;
  const movimento = p / pMerc - 1, taxaEnt = (e.valor || investido) * CFG.taxa, taxaSai = r.qtd * fill * CFG.taxa, slip = r.qtd * (pMerc * CFG.slippage + p * CFG.slippage);
  const g = e.genoma || r.genoma, fam = e.familia || g.estrategia;
  const base = { familia: fam, estrategiaNome: nomeFam(fam), motivo, genoma: g, resultadoPct: x, movimentoPct: movimento, custoPct: movimento - x, mfe: evo.mfe, mae: evo.mae,
    duracaoS: Math.round((agora - (e.t || agora)) / 1000), regimeEntrada: e.regime, regimeSaida: regS, indEntrada: e.regime?.indicadores, indSaida: regS?.indicadores, hipotese: e.hipotese, contribuicoes: e.contribuicoes };
  const an = analisar(base);
  registrarOperacao({
    id, modo: CFG.modo, robo: r.id, robo_nome: r.nome, sala: r.andar, ativo: m, par: BINANCE[m]?.replace('USDT', '/USDT') || m + '/USD', direcao: 'COMPRA',
    estrategia: fam, versao: e.versao ?? r.versao, entrada_t: e.t || agora, entrada_preco: r.custo, saida_t: agora, saida_preco: fill, qtd: r.qtd, capital: r2(e.valor ?? investido),
    resultado: r2(res), resultado_pct: Math.round(x * 1e6) / 1e6, taxas: r2(taxaEnt + taxaSai + slip), duracao_s: base.duracaoS, motivo, categoria: an.tipo === 'negativa' ? an.categoria : null, regime: e.regime?.chave || null,
    dados: {
      entrada: { genoma:e.genoma??null, origem:e.genoma?'abertura':'legado', t: e.t, precoMercado: pMerc, precoExecutado: r.custo, slippagePct: CFG.slippage, qtd: r.qtd, capital: e.valor, valorPedido: e.valorPedido, estrategia: { familia: fam, nome: FAMILIAS[fam]?.nome, params: g.p }, versao: e.versao ?? r.versao,
        gestao: { alvoPct: e.gestao?.alvo ?? g.alvo, stopPct: e.gestao?.stop ?? g.stop, modoStop: e.gestao?.modo || 'fixo', atrMult: g.atr || 0, alvoSobreStop: g.rr || null, volatilidade15: e.gestao?.vol ?? null, trailPct: g.trail, tamanhoPct: g.tamanho, confiancaMin: g.confianca }, stopPreco: e.stopPreco, alvoPreco: e.alvoPreco,
        justificativa: e.justificativa || [], hipotese: e.hipotese, regime: e.regime, cerebro: { pontuacao: e.chance ?? null, treinado: e.chance != null, contribuicoes: e.contribuicoes || [], aviso: 'pontuação do cérebro, não é probabilidade calibrada' },
        risco: e.risco || null, humor: e.humor },
      saida: { t: agora, precoMercado: p, precoExecutado: fill, motivo, regime: regS },
      evolucao: evo,
      custos: { taxaEntrada: r2(taxaEnt), taxaSaida: r2(taxaSai), slippage: r2(slip), taxaPct: CFG.taxa },
      resultado: { usd: r2(res), pct: x, movimentoPrecoPct: movimento },
      analise: an,
    },
  });
  registrarEvento('ordem-executada', { ator: r.id, robo: r.id, op: id, resumo: `VENDA ${NOME_MOEDA[m]} a ${fill.toFixed(6)} (${motivo}) · ${res >= 0 ? '+' : ''}${r2(res)}`, dados: { lado: 'venda', precoMercado: p, precoExecutado: fill, qtd: r.qtd, motivo, resultado: r2(res) } });
  // acompanhamento pós-saída: o que o preço fez 15 e 60 min depois (entra como evento novo, sem alterar o registro)
  (S.posSaida ||= []).push({ op: id, robo: r.id, m, saida: p, entrada: pMerc, alvo: e.gestao?.alvo ?? g.alvo, stop: e.gestao?.stop ?? g.stop, motivoStop: motivo === 'stop', t: agora, feitos: [] });

  // memória + aprendizado online: o cérebro corrige os pesos com o resultado real
  if (e.x) {
    const y = res > 0 ? 1 : 0, amostra = { x: e.x, y, r: x, abriu:e.t, t: agora, m, est: op.est, robo: r.id, real: 1 };
    aprenderOnline(r.cerebro, e.x, y);
    lembrar(S.memoria.robos[r.id], amostra, CFG.memoriaRobo);
    lembrar(S.memoria.mercados[m], amostra, CFG.memoriaMercado);
    const st = ((S.familias[m] ||= {})[op.est] ||= { g: 0, p: 0 }); if (y) st.g++; else st.p++;
  }
  r.status = `vendeu ${NOME_MOEDA[m]} (${pct(x)})`;
  r.fala = `Vendi ${NOME_MOEDA[m]} a ${usd(fill)} por ${motivo}. ${res >= 0 ? 'Lucro' : 'Prejuízo'} de ${usd(Math.abs(res))} (${pct(x)}).`;
  diario(r.id, r.fala);
  emitir('acao', { robo: r.id, tipo: 'venda', moeda: m, preco: fill, res: op.res, pct: op.pct, motivo, op: id, texto: `${res >= 0 ? '+' : '−'}${usd(Math.abs(res))}` });
  if (an.tipo === 'negativa') {
    const diag = diagnostico(r.cerebro, e.x);
    licao(r, `Perdi em ${NOME_MOEDA[m]} (${pct(x)}): ${an.categoria}. ${an.identificouErrado}${diag ? ` O cérebro aponta: ${diag}.` : ''} ${an.sugestao}`);
    registrarErro(r, op, `${an.categoria}${diag ? '; ' + diag : ''}`);
  } else licao(r, `Ganhei em ${NOME_MOEDA[m]} (${pct(x)}) por ${motivo}. ${an.consistente}`);
  const ap = aprendizados(r.cerebro); if (ap.length && Math.random() < 0.3) licao(r, 'Cérebro: ' + ap[0]);
  r.qtd = 0; r.custo = 0; r.moedaPos = null; r.topo = 0; r.entrada = null;
  salvarLogo();
}

// Encerramento de posições pela administração (separado do botão de emergência, que só suspende novas ordens).
export function encerrarTodas(ator) {
  const abertos = S.robos.filter(r => r.qtd > 0 && P[r.moedaPos]);
  registrarEvento('encerramento-posicoes', { ator, resumo: `Encerramento de ${abertos.length} posições abertas a mercado (simulado)`, dados: { robos: abertos.map(r => r.id) } });
  for (const r of abertos) vender(r, P[r.moedaPos], 'encerramento de emergência');
  return abertos.length;
}

// O que o preço fez depois da saída (15 e 60 min): saiu cedo demais? o stop era curto?
function acompanharSaidas() {
  const agora = Date.now(), fila = S.posSaida || [];
  for (const s of fila) for (const min of [15, 60]) {
    if (s.feitos.includes(min) || agora - s.t < min * 60000 || !P[s.m]) continue;
    s.feitos.push(min);
    const depois = P[s.m] / s.saida - 1, vsEntrada = P[s.m] / s.entrada - 1;
    let leitura = depois > s.alvo / 100 * 0.5 ? 'o preço subiu bastante depois da saída: saiu cedo' : depois < -s.stop / 100 * 0.5 ? 'o preço caiu depois: a saída protegeu o capital' : 'o preço ficou perto do preço de saída';
    if (vsEntrada > 0 && s.motivoStop) leitura += '; voltou acima da entrada (stop pode ter sido curto)';
    registrarEvento('pos-saida', { ator: 'acompanhamento', robo: s.robo, op: s.op, resumo: `${min} min depois: ${pct(depois)} desde a saída (${pct(vsEntrada)} desde a entrada) — ${leitura}`, dados: { minutos: min, preco: P[s.m], desdeSaida: depois, desdeEntrada: vsEntrada } });
  }
  S.posSaida = fila.filter(s => s.feitos.length < 2 && agora - s.t < 3 * 3600e3);
}

// Filtro de regime aprendido (recalculado a cada 10 min a partir do livro).
let ruins = { t: 0, porRobo: {} };
function regimesEvitados(id) {
  if (Date.now() - ruins.t > 600000) {
    const porRobo = {}; let ops = [];
    try { ops = operacoesLeves({ de: Date.now() - 30 * 864e5 }); } catch {}
    const g = {}; for (const o of ops) (g[o.robo] ||= []).push(o);
    for (const [rid, l] of Object.entries(g)) porRobo[rid] = regimesRuins(l);
    ruins = { t: Date.now(), porRobo };
  }
  return ruins.porRobo[id] || [];
}

const avisos = {};
const avisar = (chave, ms, f) => { const a = Date.now(); if (a - (avisos[chave] || 0) > ms) { avisos[chave] = a; f(); } };
// atividade = o que o balão mostra
const ativ = (r, a, det) => { if (r.atividade !== a || r.atividadeDet !== det) r.atividadeT = Date.now(); r.atividade = a; r.atividadeDet = det; };

export function decidir() {
  const agora = Date.now(), ev = eventoForte(), pausa = vigiarPausa(agora);
  I = {};
  for (const m of MOEDAS) if (S.velas[m].length > 3) I[m] = new Indicadores(S.velas[m].slice(-1600));
  atualizarPicos(); acompanharSaidas(); escalar();
  for (const r of S.robos) {
    const g = r.entrada?.genoma || r.genoma;
    const marcar = (motivo,detalhes) => observar(r,motivo,agora,detalhes);
    // treino virtual (sem dinheiro): a posição virtual é gerida a cada rodada, como uma real
    const tv = treinoDe(r.id).pos, Jtv = tv && I[tv.m] ? indTf(tv.m, (tv.genoma||g).tf, agora) : null;
    if (tv && valido(tickMoeda[tv.m],agora) && P[tv.m] && Jtv) gerirTreino(r, P[tv.m], sinal(tv.genoma||g, Jtv, Jtv.n - 1), agora);
    if (r.qtd > 0) { // gestão da posição: nunca bloqueada pelo risco (sair sempre é permitido)
      const m = r.moedaPos, p = P[m]; if (!p || !I[m] || !valido(tickMoeda[m],agora)) { marcar('posição sem tick válido'); continue; }
      marcar('gestão');
      if (p > r.topo) r.topo = p;
      if (r.entrada) { const ev2 = r.entrada.evo ||= { mfe: 0, mae: 0 }, dx = p / (r.entrada.precoMercado || r.custo) - 1; if (dx > ev2.mfe) { ev2.mfe = Math.round(dx * 1e6) / 1e6; ev2.tMfe = agora; } if (-dx > ev2.mae) { ev2.mae = Math.round(-dx * 1e6) / 1e6; ev2.tMae = agora; } }
      ativ(r, 'operando', '');
      const protecao=r.entrada?.gestao?.stop ?? g.stop;
      if(p/r.custo-1 <= -protecao/100) { vender(r,p,'stop'); continue; }
      if (agora - r.ultimaOp < CFG.esperaEntreOps * 1000) { r.status = `segurando ${NOME_MOEDA[m]} (${pct(p / r.custo - 1)})`; continue; }
      const Jp = indTf(m, g.tf, agora) || I[m];       // sinal de saída no tempo gráfico da regra; alvo e stop pelo preço ao vivo
      const x = p / r.custo - 1, s = sinal(g, Jp, Jp.n - 1);
      const gs = r.entrada?.gestao || { stop: g.stop, alvo: g.alvo };   // stop/alvo definidos na entrada (fixos ou pelo ATR)
      if (x >= gs.alvo / 100) vender(r, p, 'alvo');
      else if (g.trail > 0.01 && r.topo > r.custo && p <= r.topo * (1 - g.trail / 100)) vender(r, p, 'stop móvel');
      else if (humorPara(m) < g.veto) vender(r, p, 'notícia ruim');
      else if (g.pausa >= 0.5 && ev) vender(r, p, 'evento do calendário');
      else if (m !== g.moeda) vender(r, p, 'troca de mercado pelo estudo');
      else if (s === -1 && g.saiSinal !== 0) vender(r, p, 'sinal de saída');
      else r.status = `segurando ${NOME_MOEDA[m]} (${pct(x)})`;
      continue;
    }
    const estado = estadoDe(r.id);
    if (estado === 'desativado') { marcar('desativado'); ativ(r, 'aguardando', 'desativado pela administração'); r.status = estado; continue; }
    // reserva (fora dos 10 titulares), pausado ou em observação: não usa dinheiro, treina com operações virtuais (o registro conta para voltar)
    const treino = estado === 'pausado' || estado === 'observacao' || !ehTitular(r.id);
    if (treinoDe(r.id).pos) { marcar('treino aberto'); ativ(r, 'analisando', `treino: posição virtual em ${NOME_MOEDA[treinoDe(r.id).pos.m]}`); r.status = 'treino (sem dinheiro)'; continue; }
    const m = g.moeda, p = P[m];
    if (!p || !I[m] || !valido(tickMoeda[m],agora)) { marcar('preço ou histórico'); ativ(r, 'aguardando', 'sem preço do mercado'); continue; }
    // pausa por notícia (sala inteira): nenhuma entrada nova, nem no treino nem na observação; posição aberta segue as próprias regras
    if (pausadoPorNoticia(m, agora, pausa)) { marcar('notícias'); ativ(r, 'noticias', textoPausa(pausa)); r.status = 'pausa por notícia'; continue; }
    const espera = intervaloDe(r.id) * 1000;
    if (agora - r.ultimaOp < espera) { marcar('intervalo'); ativ(r, 'aguardando', `pausa de ${Math.ceil((espera - (agora - r.ultimaOp)) / 1000)} s entre operações`); continue; }
    // tempo gráfico maior: só decide quando fecha uma vela nova do tf da regra
    const tf = g.tf || 1, J = indTf(m, tf, agora);
    if (!J) { marcar('histórico'); ativ(r, 'aguardando', `juntando velas de ${tf} min`); continue; }
    const i = J.n - 1;
    if (tf > 1) {
      if (r.ultimaVelaTf === J.v[i].t) { marcar('aguarda vela'); ativ(r, 'aguardando', `esperando fechar a próxima vela de ${tf} min`); continue; }
      r.ultimaVelaTf = J.v[i].t;
    }
    const filtro = {}, s = sinal(g, J, i, filtro);
    if (r.noticiaAte > agora) ativ(r, 'noticias', r.noticiaDet || 'vendo as notícias');
    else if (g.pausa >= 0.5 && ev) ativ(r, 'noticias', `acompanhando: ${ev.titulo || 'evento forte no calendário'}`);
    else if (humorPara(m) < g.veto) ativ(r, 'noticias', `notícias ruins de ${NOME_MOEDA[m]} (humor ${num(humorPara(m), 2)})`);
    else ativ(r, 'analisando', (estado === 'observacao' ? 'observando: ' : '') + (leitura(g, J, i) || `lendo ${NOME_MOEDA[m]}`));
    if (s !== 1 || r.caixa <= 5) {
      marcar(s!==1 ? filtro.motivo || 'sem sinal' : 'caixa');
      if (!r.status.startsWith('lendo') || Math.random() < 0.02) r.status = g.pausa >= 0.5 && ev ? 'pausa: evento forte' : humorPara(m) < g.veto ? 'notícias ruins, fora' : 'observando ' + NOME_MOEDA[m];
      continue;
    }
    const x = caracteristicas(J, i), treinado = r.cerebro.n >= 20, chance = treinado ? prever(r.cerebro.w, x) : null;
    r.cerebro.ultimaChance = chance;
    if (treinado && g.confianca > 0.01 && chance < g.confianca) {
      marcar('modelo');
      r.status = `cérebro vetou (${num(chance * 100, 0)} pts)`; ativ(r, 'analisando', `cérebro vetou: pontuação ${num(chance * 100, 0)}`);
      avisar('veto' + r.id, 15 * 60000, () => diario(r.id, `A regra mandou comprar ${NOME_MOEDA[m]}, mas a pontuação do meu cérebro foi ${num(chance * 100, 0)} (preciso de ${num(g.confianca * 100, 0)}). Fiquei de fora.`));
      continue;
    }
    const reg = regimeEm(I[m], I[m].n - 1, m);
    // aprendizado controlado: evita o regime em que este robô perde de forma estatisticamente clara (com exploração de 20%)
    const ruim = regimesEvitados(r.id).find(x => x.regime === reg.chave);
    if (ruim && Math.random() < 0.8) {
      marcar('regime');
      ativ(r, 'analisando', `evitando ${reg.rotulo}: perdi em ${ruim.n} operações nesse regime`);
      avisar('reg' + r.id + reg.chave, 3600e3, () => registrarEvento('decisao-nao-operar', { ator: r.id, robo: r.id, resumo: `${r.nome} não entrou em ${NOME_MOEDA[m]}: no regime "${reg.rotulo}" a expectativa dele é ${pct(ruim.media)} por operação em ${ruim.n} operações (t = ${num(ruim.t, 2)})`, dados: { moeda:m, regime: reg, evidencia: ruim } }));
      continue;
    }
    const valorPedido = r2(r.caixa * g.tamanho / 100), h = humorPara(m);
    const justificativa = [`${nomeFam(g.estrategia)}: ${leitura(g, J, i) || 'sinal de compra da regra'}`, `Regime: ${reg.rotulo}`, `Humor das notícias: ${num(h, 2)}`];
    if (chance != null) justificativa.push(`Pontuação do cérebro: ${num(chance * 100, 0)} (mínimo exigido ${num(g.confianca * 100, 0)})`);
    if (treino) {
      marcar('treino'); abrirTreino(r, m, p, agora, J);
      ativ(r, 'analisando', `treino: comprou ${NOME_MOEDA[m]} só no papel (${estado === 'pausado' ? 'pausado' : estado === 'observacao' ? 'em observação' : 'reserva'})`); r.status = 'treino (sem dinheiro)';
      continue;
    }
    // Confluência: só gasta o dinheiro da conta quando vários sinais concordam (acerta mais, opera menos). O treino não passa por aqui.
    const conf = confluencia(r, m, J, i, chance);
    if (QUAL.confluenciaMin > 0 && conf.favor < QUAL.confluenciaMin) {
      marcar('confluência',[conf.faltou]);
      r.status = `confluência fraca (${conf.favor}/${conf.aplic})`; ativ(r, 'analisando', `espero mais confirmações: ${conf.faltou}`);
      avisar('conf' + r.id, 10 * 60000, () => registrarEvento('decisao-nao-operar', { ator: r.id, robo: r.id, resumo: `${r.nome} não comprou ${NOME_MOEDA[m]}: só ${conf.favor} de ${conf.aplic} confirmações (mínimo ${QUAL.confluenciaMin}). ${conf.faltou}`, dados: { moeda:m, preco: p, confirmacoes: conf.lista, min: QUAL.confluenciaMin } }));
      continue;
    }
    justificativa.push(`Confluência: ${conf.favor}/${conf.aplic} confirmações (${conf.ok.join(', ') || '—'})`);
    const ge = gestaoEntrada(g, J, i);
    if (ge.modo === 'atr') justificativa.push(`Stop pelo ATR: ${num(ge.stop, 2)}% (${num(g.atr, 1)} × ATR de 15 min de ${num(ge.vol, 2)}%), alvo ${num(ge.alvo, 2)}%`);
    const ok = autorizar(r, { moeda: m, valor: valorPedido, preco: p, stopPct: ge.stop, alvoPct: ge.alvo, familia: g.estrategia, regime: reg });
    if (!ok.ok) {
      marcar('risco',ok.motivos);
      ativ(r, 'aguardando', `risco bloqueou: ${ok.motivos[0]}`);
      avisar('blq' + r.id + ok.motivos[0], 10 * 60000, () => registrarEvento('ordem-bloqueada', { ator: 'motor de risco', robo: r.id, resumo: `Compra de ${NOME_MOEDA[m]} por ${r.nome} bloqueada: ${ok.motivos.join('; ')}`, dados: { moeda: m, valorPedido, motivos: ok.motivos, regime: reg.rotulo } }));
      continue;
    }
    marcar('entrada paper');
    const val = ok.valor, fill = p * (1 + CFG.slippage);        // execução simulada: compra um pouco acima
    r.caixa = r2(r.caixa - val); r.qtd = r6(val * (1 - CFG.taxa) / fill); r.custo = fill; r.topo = p; r.moedaPos = m; r.operacoes++; r.ultimaOp = agora;
    registrarAbertura(r);
    const id = `${CFG.modo}-${r.id}-${agora}`;
    r.entrada = { id, t: agora, x, chance, humor: h, valor: val, valorPedido, precoMercado: p, versao: r.versao, familia: g.estrategia, genoma: { ...g, p: { ...g.p } },
      gestao: ge, stopPreco: fill * (1 - ge.stop / 100), alvoPreco: fill * (1 + ge.alvo / 100), justificativa, hipotese: hipotese(g.estrategia, g), regime: reg,
      contribuicoes: contribuicoes(r.cerebro, x), risco: { ajustes: ok.ajustes, limites: { ...S.risco } }, evo: { mfe: 0, mae: 0 } };
    r.noticiaAte = 0;
    r.status = `comprou ${usd(val)} de ${NOME_MOEDA[m]}`; ativ(r, 'operando', '');
    r.fala = `Comprei ${usd(val)} de ${NOME_MOEDA[m]} a ${usd(fill)} (${nomeFam(g.estrategia).toLowerCase()}). ${reg.rotulo}. Humor das notícias: ${num(h, 2)}${chance != null ? `. Pontuação do cérebro: ${num(chance * 100, 0)}` : ''}${ok.ajustes.length ? '. Risco: ' + ok.ajustes[0] : ''}.`;
    diario(r.id, r.fala);
    registrarEvento('ordem-executada', { ator: r.id, robo: r.id, op: id, resumo: `COMPRA ${NOME_MOEDA[m]} US$ ${val} a ${fill.toFixed(6)}${ok.ajustes.length ? ' (tamanho ajustado pelo risco)' : ''}`, dados: { lado: 'compra', precoMercado: p, precoExecutado: fill, valor: val, valorPedido, ajustes: ok.ajustes, versao: r.versao, estrategia: g.estrategia } });
    emitir('acao', { robo: r.id, tipo: 'compra', moeda: m, preco: fill, valor: val, chance, texto: `Comprei ${NOME_MOEDA[m]}` });
    salvarLogo();
  }
}
