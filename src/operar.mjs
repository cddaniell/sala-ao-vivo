// Decisões ao vivo a cada 2 s: a regra de cada operador dá o sinal, o cérebro estima a chance de acerto
// e libera (ou veta) a entrada. Ao sair, o resultado vira lição e atualiza o cérebro na hora.
import { CFG, MOEDAS, NOME_MOEDA } from './config.mjs';
import { S, diario, licao, emitir } from './estado.mjs';
import { P } from './mercado.mjs';
import { humorPara } from './noticias.mjs';
import { eventoForte } from './calendario.mjs';
import { Indicadores, caracteristicas } from './indicadores.mjs';
import { sinal, leitura, FAMILIAS } from './estrategias.mjs';
import { prever, aprenderOnline, aprendizados, diagnostico } from './cerebro.mjs';
import { registrarErro } from './pesquisa.mjs';
import { r2, r6, usd, pct, num, hojeBR } from './util.mjs';

function registrarDia(r, res) {
  const d = S.dias[hojeBR()] ||= { pl: 0, trades: 0, ganhos: 0, andares: {} };
  d.pl = r2(d.pl + res); d.trades++; if (res > 0) d.ganhos = (d.ganhos || 0) + 1;
  d.andares[r.andar] = r2((d.andares[r.andar] || 0) + res);
  const ks = Object.keys(S.dias).sort(); for (const k of ks.slice(0, -90)) delete S.dias[k];
}
const lembrar = (lista, item, max) => { lista.push(item); if (lista.length > max) lista.splice(0, lista.length - max); };

function vender(r, p, motivo) {
  const bruto = r.qtd * p * (1 - CFG.taxa), investido = r.qtd * r.custo / (1 - CFG.taxa), res = bruto - investido, m = r.moedaPos, x = bruto / investido - 1;
  r.caixa = r2(r.caixa + bruto); registrarDia(r, res);
  if (res >= 0) { r.ganhos = r2(r.ganhos + res); r.acertos++; } else { r.perdas = r2(r.perdas - res); r.erros++; }
  r.operacoes++; r.ultimaOp = Date.now();
  const e = r.entrada || {};
  const op = { m, est: r.genoma.estrategia, entrada: r.custo, saida: p, res: r2(res), pct: Math.round(x * 1e5) / 1e5, motivo, abriu: e.t || r.ultimaOp, fechou: Date.now(), chance: e.chance ?? null };
  lembrar(r.historico, op, 60);
  r.ultimoResultado = { res: op.res, pct: op.pct, m, t: Date.now() };
  // memória + aprendizado online: o cérebro corrige os pesos com o resultado real
  if (e.x) {
    const y = res > 0 ? 1 : 0, amostra = { x: e.x, y, r: x, t: Date.now(), m, est: op.est, robo: r.id, real: 1 };
    aprenderOnline(r.cerebro, e.x, y);
    lembrar(S.memoria.robos[r.id], amostra, CFG.memoriaRobo);
    lembrar(S.memoria.mercados[m], amostra, CFG.memoriaMercado);
    const st = ((S.familias[m] ||= {})[op.est] ||= { g: 0, p: 0 }); if (y) st.g++; else st.p++;
  }
  r.status = `vendeu ${NOME_MOEDA[m]} (${pct(x)})`;
  r.fala = `Vendi ${NOME_MOEDA[m]} a ${usd(p)} por ${motivo}. ${res >= 0 ? 'Lucro' : 'Prejuízo'} de ${usd(Math.abs(res))} (${pct(x)}).`;
  diario(r.id, r.fala);
  emitir('acao', { robo: r.id, tipo: 'venda', moeda: m, preco: p, res: op.res, pct: op.pct, motivo, texto: `${res >= 0 ? '+' : '−'}${usd(Math.abs(res))}` });
  const ch = e.chance != null ? ` O cérebro dava ${num(e.chance * 100, 0)}% de chance.` : '';
  if (motivo === 'stop') licao(r, `Stop de ${num(r.genoma.stop, 2)}% em ${NOME_MOEDA[m]} (${pct(x)}).${ch} ${(e.humor ?? 0) > 0.2 ? 'Notícia boa não bastou desta vez.' : 'Essa situação vai pesar menos no próximo sinal.'}`);
  else if (motivo === 'alvo') licao(r, `Alvo de ${num(r.genoma.alvo, 2)}% em ${NOME_MOEDA[m]} atingido (${pct(x)}).${ch} A regra funcionou.`);
  else if (motivo === 'stop móvel') licao(r, `Stop móvel protegeu o lucro em ${NOME_MOEDA[m]} (${pct(x)}): deixei correr e saí quando virou.`);
  else if (motivo === 'evento do calendário') licao(r, `Saí de ${NOME_MOEDA[m]} antes de evento forte do calendário (${pct(x)}). ${res >= 0 ? 'Guardei o lucro.' : 'Aceitei perda pequena para não arriscar.'}`);
  else if (motivo === 'notícia ruim') licao(r, `Saí de ${NOME_MOEDA[m]} porque o humor das notícias caiu para ${num(humorPara(m), 2)} (${pct(x)}).`);
  else if (res < 0) licao(r, `Saí de ${NOME_MOEDA[m]} pelo sinal da regra com ${pct(x)}.${ch}`);
  if (res < 0) { // aprende com o erro: o que pesou contra e manda para o Centro de Pesquisa estudar o conserto
    const diag = diagnostico(r.cerebro, e.x);
    licao(r, `Errei em ${NOME_MOEDA[m]} (${pct(x)}).${diag ? ` O que mais pesou contra: ${diag}.` : ''} Pedi para a pesquisa estudar o conserto.`);
    registrarErro(r, op, diag);
  }
  const ap = aprendizados(r.cerebro); if (ap.length && Math.random() < 0.3) licao(r, 'Cérebro: ' + ap[0]);
  r.qtd = 0; r.custo = 0; r.moedaPos = null; r.topo = 0; r.entrada = null;
}

const avisoVeto = {};
// atividade = o que o balão mostra: operando, analisando (está avaliando o mercado agora) ou aguardando (impedido de entrar)
const ativ = (r, a, det) => { r.atividade = a; r.atividadeDet = det; };
export function decidir() {
  const agora = Date.now(), ev = eventoForte();
  // indicadores das últimas velas, calculados uma vez por rodada para todos
  const I = {};
  for (const m of MOEDAS) if (S.velas[m].length > 3) I[m] = new Indicadores(S.velas[m].slice(-1600));
  for (const r of S.robos) {
    const g = r.genoma;
    if (r.qtd > 0) {
      const m = r.moedaPos, p = P[m]; if (!p || !I[m]) continue;
      if (p > r.topo) r.topo = p;
      ativ(r, 'operando', '');
      if (agora - r.ultimaOp < CFG.esperaEntreOps * 1000) { r.status = `segurando ${NOME_MOEDA[m]} (${pct(p / r.custo - 1)})`; continue; }
      const x = p / r.custo - 1, s = sinal(g, I[m], I[m].n - 1);
      if (x >= g.alvo / 100) vender(r, p, 'alvo');
      else if (x <= -g.stop / 100) vender(r, p, 'stop');
      else if (g.trail > 0.01 && r.topo > r.custo && p <= r.topo * (1 - g.trail / 100)) vender(r, p, 'stop móvel');
      else if (humorPara(m) < g.veto) vender(r, p, 'notícia ruim');
      else if (g.pausa >= 0.5 && ev) vender(r, p, 'evento do calendário');
      else if (s === -1 || m !== g.moeda) vender(r, p, 'sinal de saída');
      else r.status = `segurando ${NOME_MOEDA[m]} (${pct(x)})`;
      continue;
    }
    const m = g.moeda, p = P[m];
    if (!p || !I[m]) { ativ(r, 'aguardando', 'sem preço do mercado'); continue; }
    if (r.qtd <= 0 && agora - r.ultimaOp < CFG.esperaEntreOps * 1000) { ativ(r, 'aguardando', `pausa de ${Math.ceil((CFG.esperaEntreOps * 1000 - (agora - r.ultimaOp)) / 1000)} s entre operações`); continue; }
    const i = I[m].n - 1, s = sinal(g, I[m], i);
    // vendo notícias: a redação trouxe manchete forte, o humor vetou entradas ou há evento forte no calendário
    if (r.noticiaAte > agora) ativ(r, 'noticias', r.noticiaDet || 'vendo as notícias');
    else if (g.pausa >= 0.5 && ev) ativ(r, 'noticias', `acompanhando: ${ev.titulo || 'evento forte no calendário'}`);
    else if (humorPara(m) < g.veto) ativ(r, 'noticias', `notícias ruins de ${NOME_MOEDA[m]} (humor ${num(humorPara(m), 2)})`);
    else ativ(r, 'analisando', leitura(g, I[m], i) || `lendo ${NOME_MOEDA[m]}`);
    if (s === 1 && r.caixa > 5) {
      const x = caracteristicas(I[m], i), treinado = r.cerebro.n >= 20, chance = treinado ? prever(r.cerebro.w, x) : null;
      r.cerebro.ultimaChance = chance;
      if (treinado && g.confianca > 0.01 && chance < g.confianca) {
        r.status = `cérebro vetou (${num(chance * 100, 0)}% de chance)`; ativ(r, 'analisando', `cérebro vetou: ${num(chance * 100, 0)}% de chance`);
        if (agora - (avisoVeto[r.id] || 0) > 15 * 60000) { avisoVeto[r.id] = agora; diario(r.id, `A regra mandou comprar ${NOME_MOEDA[m]}, mas meu cérebro deu só ${num(chance * 100, 0)}% de chance (preciso de ${num(g.confianca * 100, 0)}%). Fiquei de fora.`); }
        continue;
      }
      const val = r2(r.caixa * g.tamanho / 100), h = humorPara(m);
      r.caixa = r2(r.caixa - val); r.qtd = r6(val * (1 - CFG.taxa) / p); r.custo = p; r.topo = p; r.moedaPos = m; r.operacoes++; r.ultimaOp = agora;
      r.entrada = { t: agora, x, chance, humor: h, valor: val }; r.noticiaAte = 0;
      r.status = `comprou ${usd(val)} de ${NOME_MOEDA[m]}`; ativ(r, 'operando', '');
      r.fala = `Comprei ${usd(val)} de ${NOME_MOEDA[m]} a ${usd(p)} (${FAMILIAS[g.estrategia].nome.split(' (')[0].toLowerCase()}). Humor das notícias: ${num(h, 2)}${chance != null ? `. Chance estimada pelo cérebro: ${num(chance * 100, 0)}%` : ''}.`;
      diario(r.id, r.fala);
      emitir('acao', { robo: r.id, tipo: 'compra', moeda: m, preco: p, valor: val, chance, texto: `Comprei ${NOME_MOEDA[m]}` });
    } else if (!r.status.startsWith('lendo') || Math.random() < 0.02)
      r.status = g.pausa >= 0.5 && ev ? 'pausa: evento forte' : humorPara(m) < g.veto ? 'notícias ruins, fora' : 'observando ' + NOME_MOEDA[m];
  }
}
