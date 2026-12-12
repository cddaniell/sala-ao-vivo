import { separar, acompanhar } from './auditoria.mjs';
// Estudo de hora em hora: cada operador testa variações da própria regra no histórico,
// mistura ideias dos líderes e do "hall da fama", valida fora da amostra (walk-forward, Pardo 2008)
// e treina o cérebro com as operações simuladas + as reais que já fez.
import { CFG, QUAL, MOEDAS, limitesDe, artigo } from './config.mjs';
import { S, diario, salvar } from './estado.mjs';
import { Indicadores, caracteristicas } from './indicadores.mjs';
import { sinal, gestaoEntrada, mutar, cruzar, aleatorio, normalizar, chaveGenoma, FAMILIAS } from './estrategias.mjs';
import { treinar, prever, acuracia, aprendizados } from './cerebro.mjs';
import { pesoEvidencia } from './biblioteca.mjs';
import { pct, num, gauss, sorteio, log } from './util.mjs';
import { limitesAutorizados } from './risco.mjs';
import { registrarEvento } from './livro.mjs';
import { fraseRobo, indicadoresHora } from './inteligencia.mjs';
import { paraTf } from './velas.mjs';
import { melhorQue, aprovada } from './rigor.mjs';

const pausa = () => new Promise(r => setImmediate(r));
const feat = (I, i) => (I.fx ||= [])[i] ||= caracteristicas(I, i);

// Simula a regra entre as velas ini e fim. Com "modelo", o cérebro filtra as entradas.
// tx = custo por lado (taxa + slippage); o laboratório da central passa outros valores para testar cenários de custo.
// objetivo: 'acerto' (nota com bônus pela taxa de acerto, comportamento original) ou 'lucro' (só resultado líquido e queda).
// Recorta pelo tempo de abertura e fim do período, sem compartilhar barras.
export function simular(g, I, ini, fim, modelo = null, coletar = false, tx = CFG.taxa + CFG.slippage, objetivo = CFG.objetivo) {
  if ((g.tf || 1)>1 && !(I.tf>1)) {
    const J=paraTf(I,g.tf), de=I.v[ini]?.t ?? Infinity, ate=I.v[fim]?.t ?? (I.v.at(-1)?.t+60000);
    ini=J.v.findIndex(x=>x.t>=de);
    if(ini<0) ini=J.n;
    fim=J.v.findIndex(x=>x.t+g.tf*60000>ate);
    if(fim<0) fim=J.n;
    I=J;
  }
  const slip=tx===CFG.taxa+CFG.slippage?CFG.slippage:0, taxa=tx-slip;
  const saida=(1-slip)*(1-taxa);
  let abriu;
  const v = I.v, usaCerebro = modelo && g.confianca > 0.01;
  let caixa = CFG.inicial, qtd = 0, custo = 0, topo = 0, sE = g.stop, aE = g.alvo, pico = CFG.inicial, queda = 0, trades = 0, ganhos = 0, xEnt = null, somaG = 0, somaP = 0, somaR = 0;
  const amostras = [];
  for (let i = Math.max(1, ini); i < fim; i++) {
    const p = v[i].c, s = sinal(g, I, i);
    if (qtd > 0) {
      if (p > topo) topo = p;
      const x = p / custo - 1;
      const sai = x >= aE / 100 || x <= -sE / 100 || (s === -1 && g.saiSinal !== 0) || (g.trail > 0.01 && topo > custo && p <= topo * (1 - g.trail / 100));
      if (sai) {
        caixa += qtd * p * saida; const r = (p * saida * (1-taxa)) / custo - 1;
        trades++; somaR += r; if (r > 0) { ganhos++; somaG += r; } else somaP -= r;
        if (coletar && xEnt) amostras.push({ x: xEnt, y: r > 0 ? 1 : 0, r, abriu, t: v[i].t + (I.tf||1)*60000 });
        qtd = 0;
      }
    } else if (s === 1) {
      const x = coletar || usaCerebro ? feat(I, i) : null;
      if (!usaCerebro || prever(modelo, x) >= g.confianca) {
        const ge = gestaoEntrada(g, I, i); sE = ge.stop; aE = ge.alvo;
        const val = caixa * g.tamanho / 100; caixa -= val; custo=p*(1+slip); qtd=val*(1-taxa)/custo; abriu=v[i].t; topo = p; xEnt = x;
      }
    }
    const pat = caixa + qtd * p * saida; if (pat > pico) pico = pat; const q = 1 - pat / pico; if (q > queda) queda = q;
  }
  const fimP = v[fim - 1]?.c || 0, ret = (caixa + qtd * fimP * saida) / CFG.inicial - 1;
  // nota: resultado menos a queda máxima, com um bônus pela taxa de acerto (a meta do escritório é 90%)
  const acerto = trades ? ganhos / trades : 0;
  const pena = trades === 0 ? 0.002 : trades < 3 ? 0.0005 * (3 - trades) : 0;
  const notaAcerto = ret - queda * 0.5 - pena + (trades ? CFG.pesoAcerto * (acerto - 0.5) * Math.min(1, trades / 8) : 0);
  const notaLucro = ret - queda * 0.5 - pena; // objetivo "lucro": sem bônus de acerto
  const nota = objetivo === 'lucro' ? notaLucro : notaAcerto;
  const bh = v[fim - 1] && v[Math.max(1, ini)] ? v[fim - 1].c / v[Math.max(1, ini)].c - 1 : 0; // referência: comprar e segurar
  return { ret, queda, trades, ganhos, nota, notaAcerto, notaLucro, somaR, exp: trades ? somaR / trades : 0, tf: I.tf || 1, amostras, bh, pf: somaP > 0 ? somaG / somaP : (somaG > 0 ? Infinity : null) };
}

// Walk-forward em 3 trechos: A (50%) treina o cérebro; B (25%) e C (25%) validam o que nunca foi visto.
export function avaliar(g, I, memoria = [], tx = CFG.taxa + CFG.slippage, objetivo = CFG.objetivo) {
  const n = I.n, cA = Math.floor(n * 0.5), cB = Math.floor(n * 0.75);
  memoria=memoria.filter(x=>Number.isFinite(x.t) && x.t<I.v[cA]?.t);
  const A = simular(g, I, 0, cA, null, g.confianca > 0.01, tx, objetivo);
  let modelo = null;
  if (g.confianca > 0.01 && A.amostras.length + memoria.length >= 12) modelo = treinar([...A.amostras, ...memoria], null, { epocas: 4 });
  const B = simular(g, I, cA, cB, modelo, false, tx, objetivo), C = simular(g, I, cB, n, modelo, false, tx, objetivo);
  const trades = A.trades + B.trades + C.trades;
  const base = (A.nota + B.nota + C.nota) / 3;
  // teste longo: a MESMA regra aplicada a 6 meses de velas de 1 h (robustez; premia quem aguenta o semestre, não só os 7 dias).
  // Em velas de 1 h os parâmetros (em "velas") viram horas, então é um teste aproximado e mais duro, de propósito.
  let seis = {}; const Ih = indicadoresHora(g.moeda);
  if (Ih && Ih.n >= 200) { const L = simular({ ...g, tf: 1 }, Ih, 0, Ih.n, null, false, tx, objetivo);
    seis = { ret6m: L.ret, pf6m: L.pf, trades6m: L.trades, acerto6m: L.trades ? L.ganhos / L.trades : 0, queda6m: L.queda, nota6m: L.nota }; }
  // a nota ganha um empurrão pequeno pelo resultado em 6 meses (só quando há operações suficientes no semestre)
  const bonus6m = seis.trades6m >= 20 ? CFG.peso6m * Math.max(-0.5, Math.min(0.5, seis.ret6m)) : 0;
  return { a: A.nota, b: B.nota, c: C.nota, nota: base + bonus6m, notaBase: base, bonus6m,
    trades, acerto: trades ? (A.ganhos + B.ganhos + C.ganhos) / trades : 0,
    retB: B.ret, retC: C.ret, bhB: B.bh, bhC: C.bh, quedaMax: Math.max(A.queda, B.queda, C.queda), tradesFora: B.trades + C.trades,
    retA: A.ret, pfA: A.pf, pfB: B.pf, pfC: C.pf, ganhosFora: B.ganhos + C.ganhos, ...seis,
    expFora: B.trades + C.trades ? (B.somaR + C.somaR) / (B.trades + C.trades) : 0, objetivo, tf: g.tf || 1, saiSinal: g.saiSinal !== 0 };
}

// Sorteio de Thompson (1933): famílias que vêm acertando mais são exploradas com mais frequência,
// e estudos novos da biblioteca dão um empurrão extra.
function escolherFamilia(lim, moeda) {
  let melhor = null, mv = -Infinity;
  for (const f of lim.familias) {
    const st = S.familias?.[moeda]?.[f] || { g: 0, p: 0 }, a = 1 + st.g, b = 1 + st.p;
    const media = a / (a + b), dp = Math.sqrt(a * b / ((a + b) ** 2 * (a + b + 1)));
    const amostra = (media + gauss() * dp) * pesoEvidencia(S, f);
    if (amostra > mv) { mv = amostra; melhor = f; }
  }
  return melhor;
}
function contarFamilia(moeda, fam, ganhos, perdas, peso = 1) {
  const st = ((S.familias[moeda] ||= {})[fam] ||= { g: 0, p: 0 });
  st.g += ganhos * peso; st.p += perdas * peso;
}

export async function estudar() {
  // estuda os mercados que já têm histórico suficiente (moedas recém-chegadas entram quando juntarem 5 h)
  const prontas = MOEDAS.filter(m => S.velas[m].length >= CFG.minimoVelasEstudo);
  if (!prontas.length) return;
  const t0 = Date.now();
  S.estudos++; S.ultimoEstudo = Date.now();
  const I = Object.fromEntries(prontas.map(m => [m, new Indicadores(S.velas[m].filter(x=>x.t+60000<=t0).slice(-CFG.velasEstudo))]));
  const horas = num(Math.min(...prontas.map(m => I[m].n)) / 60, 0);
  const robosProntos = S.robos.filter(r => I[r.genoma.moeda]);
  const limDe = id => { const l = limitesAutorizados(id, limitesDe(id)); return { ...l, moedas: l.moedas.filter(m => I[m]) }; }; // respeita ativos e estratégias autorizados pela administração
  // esquece aos poucos o placar antigo das famílias: o mercado muda (Lo 2017)
  for (const m of Object.keys(S.familias)) for (const f of Object.keys(S.familias[m])) { S.familias[m][f].g *= 0.85; S.familias[m][f].p *= 0.85; }
  // reavalia o hall da fama nos dados novos
  for (const m of prontas) { for (const e of S.elite[m]) { const r = avaliar(e.g, I[m]); e.nota = r.nota; e.acerto = r.acerto; } await pausa(); }

  const memDe = (r, m) => (S.memoria.robos[r.id] || []).filter(a => a.m === m && a.est === r.genoma.estrategia).map(a => ({ ...a, p: 3 }));
  const at = {}; for (const r of robosProntos) at[r.id] = avaliar(r.genoma, I[r.genoma.moeda], memDe(r, r.genoma.moeda));
  const melhorDe = lista => [...lista].sort((a, b) => at[b.id].nota - at[a.id].nota)[0];
  const liderGeral = melhorDe(robosProntos), mudaram = [];

  for (const r of robosProntos) {
    await pausa(); // deixa o site e os preços respirarem entre um operador e outro
    const lim = limDe(r.id), lider = r.andar === 4 ? liderGeral : melhorDe(robosProntos.filter(x => x.andar === r.andar));
    let melhor = r.genoma, av = at[r.id], origem = null;
    const forca = r.id === 'nova' ? 0.35 : 0.2;
    // ideias aprovadas pelo Centro de Pesquisa que servem para este operador (as feitas para ele primeiro)
    const ideias = (S.pesquisa?.ideias || []).filter(x => lim.moedas.includes(x.g.moeda) && lim.familias.includes(x.g.estrategia))
      .sort((a, b) => (b.para === r.id) - (a.para === r.id));
    const elite = lim.moedas.flatMap(m => S.elite[m] || []).filter(e => lim.familias.includes(e.g.estrategia));
    // treino mais ativo: regra que quase nunca entra (< 1 operação/dia no histórico) não junta evidência ao vivo.
    // Guarda a melhor variação que entra pelo menos 1×/dia, opera 2× mais e não perde fora da amostra.
    const dias = Math.max(1, I[r.genoma.moeda].n / 1440), poucoAtivo = av.trades / dias < CFG.minOpsDiaTreino;
    let freq = null, avFreq = null;
    for (let i = 0; i < CFG.tentativas; i++) {
      let c, fonte = '', ideia = null;
      if ((i % 8 === 2 || i % 8 === 6) && ideias.length) { ideia = i < 8 ? ideias[0] : sorteio(ideias); c = Math.random() < 0.6 ? normalizar({ ...ideia.g, p: { ...ideia.g.p } }, lim) : cruzar(melhor, ideia.g, lim); fonte = `da pesquisa (${ideia.autorNome})`; }
      else if (i % 8 === 0 && lider.id !== r.id) { c = cruzar(melhor, lider.genoma, lim); fonte = artigo(lider.id) + ' ' + lider.nome; }
      else if (i % 8 === 4 && elite.length) { const e = sorteio(elite); c = cruzar(melhor, e.g, lim); fonte = 'do hall da fama'; }
      else if (i % 12 === 6) c = aleatorio(lim, sorteio(lim.moedas), escolherFamilia(lim, melhor.moeda), melhor);
      else c = mutar(melhor, lim, forca, () => escolherFamilia(lim, melhor.moeda));
      // tempo gráfico e saída por sinal só mudam pelo administrador (Laboratório), a não ser com TF_LIVRE / SAI_SINAL_LIVRE
      if (!CFG.tfLivre) c.tf = r.genoma.tf || 1;
      if (!CFG.saiSinalLivre) c.saiSinal = r.genoma.saiSinal === 0 ? 0 : 1;
      const n = avaliar(c, I[c.moeda], memDe({ id: r.id, genoma: c }, c.moeda));
      contarFamilia(c.moeda, c.estrategia, n.acerto * n.trades, (1 - n.acerto) * n.trades, 0.02);
      if (melhorQue(n, av)) { melhor = c; av = n; origem = fonte || 'mutação'; }
      else if (poucoAtivo && n.trades / Math.max(1, I[c.moeda].n / 1440) >= CFG.minOpsDiaTreino && n.trades >= 2 * at[r.id].trades
        && n.tradesFora > 0 && n.expFora > 0 && n.retB >= 0 && n.retC >= 0 && (!avFreq || n.nota > avFreq.nota)) { freq = c; avFreq = n; }
    }
    r.variacoesDesdeTroca = (r.variacoesDesdeTroca || 0) + CFG.tentativas;
    const candidata=melhor!==r.genoma ? melhor : freq;
    acompanhar(r,JSON.stringify(candidata)===JSON.stringify(r.genoma)?null:candidata,S.velas,Date.now(),(g,v)=>simular(g,new Indicadores(v),0,v.length),
      JSON.stringify([CFG.taxa,CFG.slippage,QUAL,process.env.SALA_REV]),r.variacoesDesdeTroca);
    if (r.experimento && !r.experimento.origem) r.experimento.origem=origem || 'frequência';
    // Busca adaptativa no histórico não autoriza promover nem reativar.
    melhor=r.genoma; av=at[r.id];
    const porFrequencia=false, mudouAgora=false;
    // treina o cérebro com a regra escolhida: operações simuladas + reais deste operador (pesam 3x) + reais dos colegas do mesmo mercado
    const Im = I[melhor.moeda], sim = simular(melhor, Im, 0, Im.n, null, true).amostras;
    const reais = (S.memoria.robos[r.id] || []).filter(a => a.m === melhor.moeda).map(a => ({ ...a, p: 3 }));
    const colegas = (S.memoria.mercados[melhor.moeda] || []).filter(a => a.robo !== r.id).slice(-300);
    const todas = [...sim,...colegas,...reais].filter(a=>Number.isFinite(a.t)&&a.t<=t0).sort((a,b)=>a.t-b.t);
    const {treino,teste}=separar(todas);
    const acerto=acuracia(treinar(treino,null),teste);
    r.cerebro = { ...r.cerebro, w: treinar(todas, null), nTeste:teste.length, n: todas.length, acerto: Math.round(acerto * 1000) / 1000,
      base: todas.length ? Math.round(todas.filter(a => a.y).length / todas.length * 1000) / 1000 : 0.5, treinadoEm: Date.now() };

    r.ultimoEstudo = 'Estudo '+S.estudos+': versão mantida. Ensaio prospectivo: '+(r.experimento?.status || 'sem candidata')+'.';
    const ap = aprendizados(r.cerebro);
    if (teste.length && ap.length) r.ultimoEstudo += ` Cérebro treinado com ${r.cerebro.n} operações (acerta ${num(r.cerebro.acerto * 100, 0)}% fora do treino). ${ap[0]}`;
    { const fs = fraseRobo(melhor.moeda); if (fs) r.ultimoEstudo += ' ' + fs; }
    if (av.trades6m >= 20) r.ultimoEstudo += ` Teste de 6 meses (velas de 1 h): ${pct(av.ret6m)} em ${av.trades6m} operações, ${Math.round(av.acerto6m * 100)}% de acerto.`;
    r.notaEstudo = av; at[r.id] = av;
    // memória dos estudos: cada estudo de cada robô fica no livro (imutável; consulta dos últimos 6 meses em /api/estudos)
    registrarEvento('estudo-robo', { ator: 'estudo', robo: r.id, resumo: r.ultimoEstudo.slice(0, 400), dados: { estudo: S.estudos, versao: r.versao, mudou: mudouAgora, porFrequencia, moeda: melhor.moeda, estrategia: melhor.estrategia,
      nota: av.nota, trades: av.trades, tradesFora: av.tradesFora, acerto: av.acerto, expFora: av.expFora, aprovada: aprovada(av), ret6m: av.ret6m ?? null, trades6m: av.trades6m ?? null, acerto6m: av.acerto6m ?? null, cerebro: { n: r.cerebro.n, acerto: r.cerebro.acerto } } });
    if (aprovada(av)) S.elite[melhor.moeda].push({ g: melhor, nota: av.nota, acerto: av.acerto, robo: r.id, t: Date.now() });
  }

  // hall da fama: guarda as melhores regras de cada mercado (sem repetidas)
  for (const m of prontas) {
    const vistos = new Set();
    S.elite[m] = S.elite[m].sort((a, b) => b.nota - a.nota).filter(e => { const k = chaveGenoma(e.g); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, CFG.elitePorMercado);
  }
  const lider = melhorDe(robosProntos);
  S.ultimoRelatorio = { t: Date.now(), variacoes: robosProntos.length * CFG.tentativas, horas: +horas, lider: lider.id, mudaram, segundos: Math.round((Date.now() - t0) / 100) / 10 };
  diario('', `Estudo ${S.estudos} concluído (${horas} h de dados, ${robosProntos.length * CFG.tentativas} variações testadas em ${S.ultimoRelatorio.segundos} s). Melhor no histórico: ${lider.nome} com ${FAMILIAS[lider.genoma.estrategia].nome.split(' (')[0]}. ${mudaram.length ? 'Evoluíram: ' + mudaram.join(', ') + '.' : 'Ninguém mudou de regra.'}`);
  log(`Estudo ${S.estudos} em ${S.ultimoRelatorio.segundos} s. Evoluíram: ${mudaram.join(', ') || 'ninguém'}`);
  salvar();
}
