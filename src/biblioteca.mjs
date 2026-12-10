// Biblioteca de estudo dos operadores.
// 1) Obras clássicas e modernas: cada uma vira uma regra, um indicador ou um cuidado concreto no código ("aplicado").
// 2) Estudos novos: a cada 12 h os operadores leem os artigos mais recentes de finanças quantitativas do arXiv
//    (acesso aberto) e marcam quais estratégias eles discutem. Estratégias com mais estudos recentes
//    ganham mais chances de serem testadas no próximo estudo.
import { pegar, limparXML, log, agoraISO } from './util.mjs';

export const AREAS = {
  classicos: 'Clássicos do mercado', tecnica: 'Análise técnica', quant: 'Quant e validação',
  risco: 'Risco e tamanho de posição', ia: 'Aprendizado de máquina', psicologia: 'Psicologia e comportamento',
  macro: 'Economia, ouro e notícias', cripto: 'Cripto',
};

const R = (id, area, autor, obra, ano, ideia, aplicado) => ({ id, area, autor, obra, ano, ideia, aplicado });
export const REFERENCIAS = [
  // Clássicos
  R('hamilton22', 'classicos', 'William P. Hamilton (teoria de Dow)', 'The Stock Market Barometer', 1922, 'O mercado anda em tendências primárias, secundárias e ruídos.', 'Estratégias de tendência e a característica "tendência de alta" do cérebro.'),
  R('lefevre', 'classicos', 'Edwin Lefèvre', 'Reminiscences of a Stock Operator', 1923, 'Deixe o lucro correr e corte o prejuízo cedo.', 'Stop sempre ligado e stop móvel (trail) que acompanha o lucro.'),
  R('livermore', 'classicos', 'Jesse Livermore', 'How to Trade in Stocks', 1940, 'Entrar quando o preço rompe um ponto-chave.', 'Estratégia de rompimento (Donchian).'),
  R('graham', 'classicos', 'Benjamin Graham', 'The Intelligent Investor', 1949, 'Margem de segurança antes de arriscar.', 'Operadores de defesa usam pouco caixa e exigem confiança mínima do cérebro.'),
  R('schwager', 'classicos', 'Jack D. Schwager', 'Market Wizards', 1989, 'Os melhores traders têm em comum o controle de risco.', 'A nota do estudo desconta a maior queda do patrimônio.'),
  R('oneil', 'classicos', "William J. O'Neil", 'How to Make Money in Stocks', 1988, 'Cortar perdas pequenas sem exceção.', 'Stop fixo em toda operação.'),
  R('malkiel', 'classicos', 'Burton Malkiel', 'A Random Walk Down Wall Street', 1973, 'Grande parte do movimento de preço é aleatória.', 'Toda regra é testada em trechos que ela não viu antes de ser aceita.'),
  R('lomackinlay', 'classicos', 'Andrew Lo e A. Craig MacKinlay', 'A Non-Random Walk Down Wall Street', 1999, 'Há padrões estatísticos, mas pequenos.', 'Os operadores procuram vantagens pequenas e repetidas, com custo incluído.'),
  // Análise técnica
  R('keltner', 'tecnica', 'Chester W. Keltner', 'How to Make Money in Commodities', 1960, 'Canal em volta da média para medir rompimentos.', 'Estratégia Keltner (média + múltiplo do ATR).'),
  R('donchian', 'tecnica', 'Richard Donchian', 'Sistemas de canais de preço (Futures Inc.)', 1960, 'Comprar a máxima de N períodos e sair na mínima de M.', 'Estratégia de rompimento Donchian.'),
  R('wilder', 'tecnica', 'J. Welles Wilder Jr.', 'New Concepts in Technical Trading Systems', 1978, 'RSI e ATR (amplitude média verdadeira).', 'Estratégia RSI, canal Keltner e a medida de volatilidade do cérebro.'),
  R('appel', 'tecnica', 'Gerald Appel', 'Technical Analysis: Power Tools for Active Investors (MACD)', 2005, 'Cruzamento de médias exponenciais rápida e lenta.', 'Estratégia de cruzamento de médias.'),
  R('bollinger', 'tecnica', 'John Bollinger', 'Bollinger on Bollinger Bands', 2001, 'Bandas de desvio-padrão mostram preço esticado.', 'Estratégia Bollinger (compra abaixo da banda inferior).'),
  R('murphy', 'tecnica', 'John J. Murphy', 'Technical Analysis of the Financial Markets', 1999, 'Médias móveis, suportes e tendências.', 'Estratégias de tendência e de reversão à média.'),
  R('nison', 'tecnica', 'Steve Nison', 'Japanese Candlestick Charting Techniques', 1991, 'A vela (abertura, máxima, mínima e fechamento) conta a história do período.', 'As velas guardam máxima e mínima, usadas no ATR e no rompimento.'),
  R('elder', 'tecnica', 'Alexander Elder', 'Trading for a Living', 1993, 'Olhar a tendência maior antes de entrar (três telas).', 'O cérebro compara a média de 30 min com a de 4 h antes de liberar a entrada.'),
  R('kirkpatrick', 'tecnica', 'Charles Kirkpatrick e Julie Dahlquist', 'Technical Analysis: The Complete Resource for Financial Market Technicians', 2006, 'Catálogo de indicadores e como testá-los.', 'Variedade de 8 famílias de estratégia.'),
  R('ehlers', 'tecnica', 'John F. Ehlers', 'Cybernetic Analysis for Stocks and Futures', 2004, 'Filtrar ruído com médias de resposta rápida.', 'Médias exponenciais no cruzamento e no Keltner.'),
  R('faith', 'tecnica', 'Curtis Faith', 'Way of the Turtle', 2007, 'Rompimentos com regras rígidas e stop por volatilidade.', 'Donchian com stop e alvo testados no estudo.'),
  // Quant e validação
  R('bll', 'quant', 'Brock, Lakonishok e LeBaron', 'Simple Technical Trading Rules and the Stochastic Properties of Stock Returns (Journal of Finance)', 1992, 'Médias móveis e rompimentos tiveram poder de previsão histórico.', 'Estratégias de média e de rompimento.'),
  R('lmw', 'quant', 'Lo, Mamaysky e Wang', 'Foundations of Technical Analysis (Journal of Finance)', 2000, 'Padrões gráficos podem ser medidos estatisticamente.', 'Cada padrão vira número para o cérebro aprender.'),
  R('jt', 'quant', 'Jegadeesh e Titman', 'Returns to Buying Winners and Selling Losers (Journal of Finance)', 1993, 'O que vinha subindo tende a continuar por um tempo.', 'Estratégia de momentum.'),
  R('mop', 'quant', 'Moskowitz, Ooi e Pedersen', 'Time Series Momentum (Journal of Financial Economics)', 2012, 'O retorno passado do próprio ativo prevê o próximo.', 'Estratégia de momentum (retorno de N minutos acima de um limiar).'),
  R('hop', 'quant', 'Hurst, Ooi e Pedersen', 'A Century of Evidence on Trend-Following Investing (Journal of Portfolio Management)', 2017, 'Seguir tendência funcionou por mais de 100 anos.', 'Peso das estratégias de tendência no Laboratório.'),
  R('kaufman', 'quant', 'Perry J. Kaufman', 'Trading Systems and Methods', 2013, 'Testar robustez: a regra precisa funcionar com parâmetros vizinhos.', 'Mutações pequenas em volta da regra atual.'),
  R('chande', 'quant', 'Tushar Chande', 'Beyond Technical Analysis', 2001, 'Como desenvolver e validar um sistema.', 'Ciclo: testar, comparar, aceitar só o que melhora.'),
  R('pardo', 'quant', 'Robert Pardo', 'The Evaluation and Optimization of Trading Strategies', 2008, 'Walk-forward: otimizar num trecho e validar no seguinte.', 'O estudo divide o histórico em 3 trechos e exige melhora nos trechos de validação.'),
  R('aronson', 'quant', 'David Aronson', 'Evidence-Based Technical Analysis', 2006, 'Testar muitas regras gera falsos vencedores.', 'Penalidade para regras com poucas operações.'),
  R('bailey', 'quant', 'Bailey, Borwein, López de Prado e Zhu', 'Pseudo-Mathematics and Financial Charlatanism (Notices of the AMS)', 2014, 'Backtest otimizado demais engana.', 'Nota final = média dos 3 trechos, não o melhor deles.'),
  R('chan13', 'quant', 'Ernest P. Chan', 'Algorithmic Trading: Winning Strategies and Their Rationale', 2013, 'Reversão à média e momentum com explicação lógica.', 'Estratégias de reversão, Bollinger e momentum.'),
  R('chan08', 'quant', 'Ernest P. Chan', 'Quantitative Trading', 2008, 'Incluir custos em todo backtest.', 'Taxa de 0,1% por operação em todos os testes.'),
  R('carver', 'quant', 'Robert Carver', 'Systematic Trading', 2015, 'Regras simples, combinadas e com risco controlado.', 'Regras curtas e explicáveis, uma por operador.'),
  R('clenow', 'quant', 'Andreas F. Clenow', 'Following the Trend', 2012, 'Tendência com muitos mercados e stops largos.', 'Laboratório pode trocar de mercado.'),
  R('covel', 'quant', 'Michael W. Covel', 'Trend Following', 2004, 'Não prever: reagir ao preço.', 'Os operadores só agem quando o preço confirma.'),
  R('grinold', 'quant', 'Richard Grinold e Ronald Kahn', 'Active Portfolio Management', 1999, 'Lei fundamental: habilidade × número de apostas independentes.', '15 operadores com estilos diferentes em vez de um só.'),
  R('harris', 'quant', 'Larry Harris', 'Trading and Exchanges: Market Microstructure for Practitioners', 2003, 'Spread e custos comem o lucro de quem opera muito.', 'Espera mínima de 60 s entre operações e taxa nos testes.'),
  R('fama', 'quant', 'Eugene Fama', 'Efficient Capital Markets: A Review of Theory and Empirical Work (Journal of Finance)', 1970, 'Preços já refletem a informação disponível.', 'Ceticismo: só fica a regra que se prova fora da amostra.'),
  // Risco
  R('markowitz', 'risco', 'Harry Markowitz', 'Portfolio Selection (Journal of Finance)', 1952, 'Retorno só faz sentido junto com o risco.', 'Nota do estudo = retorno − metade da maior queda.'),
  R('kelly', 'risco', 'John L. Kelly Jr.', 'A New Interpretation of Information Rate (Bell System Technical Journal)', 1956, 'Tamanho ótimo de aposta depende da vantagem.', 'Tamanho da posição evolui no estudo, limitado por estilo (Kelly fracionado).'),
  R('thorp', 'risco', 'Edward O. Thorp', 'The Kelly Criterion in Blackjack, Sports Betting and the Stock Market', 2006, 'Apostar menos que o Kelly cheio reduz a ruína.', 'Teto de 50% do caixa por entrada.'),
  R('tharp', 'risco', 'Van K. Tharp', 'Trade Your Way to Financial Freedom', 1998, 'Expectativa: quanto se ganha em média por real arriscado (múltiplos de R).', 'Ficha mostra expectativa e taxa de acerto de cada operador.'),
  R('mandelbrot', 'risco', 'Benoit Mandelbrot e Richard Hudson', 'The (Mis)Behavior of Markets', 2004, 'Quedas extremas são mais comuns do que a curva normal sugere.', 'Nenhuma operação fica sem stop.'),
  R('taleb', 'risco', 'Nassim N. Taleb', 'Fooled by Randomness', 2001, 'Sorte se disfarça de habilidade.', 'Exige consistência em vários trechos antes de trocar de regra.'),
  R('sornette', 'risco', 'Didier Sornette', 'Why Stock Markets Crash', 2003, 'Bolhas aceleram antes de estourar.', 'Característica "alta forte na última hora" no cérebro.'),
  // Aprendizado de máquina
  R('holland', 'ia', 'John H. Holland', 'Adaptation in Natural and Artificial Systems', 1975, 'Algoritmos genéticos: mutação, cruzamento e seleção.', 'Cada estudo cria variações (mutação) e mistura ideias dos líderes (cruzamento).'),
  R('thompson', 'ia', 'William R. Thompson', 'On the Likelihood that One Unknown Probability Exceeds Another (Biometrika)', 1933, 'Equilibrar explorar o novo e aproveitar o que já funciona.', 'Sorteio ponderado das estratégias a explorar, pela taxa de acerto de cada família.'),
  R('cox', 'ia', 'David R. Cox', 'The Regression Analysis of Binary Sequences (JRSS B)', 1958, 'Regressão logística: probabilidade de sim/não.', 'O cérebro de cada operador é uma regressão logística que estima a chance de acerto.'),
  R('hastie', 'ia', 'Hastie, Tibshirani e Friedman', 'The Elements of Statistical Learning', 2009, 'Regularização evita decorar o passado.', 'Penalidade L2 no treino do cérebro.'),
  R('sutton', 'ia', 'Richard Sutton e Andrew Barto', 'Reinforcement Learning: An Introduction', 2018, 'Aprender com a recompensa de cada ação.', 'Cada operação real fechada atualiza o cérebro na hora (aprendizado online).'),
  R('lopez', 'ia', 'Marcos López de Prado', 'Advances in Financial Machine Learning', 2018, 'Rotular trades por barreiras (alvo, stop, tempo) e meta-labeling.', 'O cérebro aprende quais sinais da regra principal valem a pena (meta-labeling).'),
  R('jansen', 'ia', 'Stefan Jansen', 'Machine Learning for Algorithmic Trading', 2020, 'Transformar o mercado em características para o modelo.', 'RSI, z-score, tendência, volatilidade, humor e horário como entradas do cérebro.'),
  R('lo17', 'ia', 'Andrew W. Lo', 'Adaptive Markets: Financial Evolution at the Speed of Thought', 2017, 'Mercados mudam e estratégias precisam evoluir.', 'Estudo de hora em hora e hall da fama reavaliado nos dados novos.'),
  // Psicologia
  R('douglas', 'psicologia', 'Mark Douglas', 'Trading in the Zone', 2000, 'Pensar em probabilidades: um trade é só um entre muitos.', 'Os operadores decidem por regra e chance estimada, nunca pelo último resultado.'),
  R('kahneman', 'psicologia', 'Daniel Kahneman e Amos Tversky', 'Prospect Theory (Econometrica)', 1979, 'Pessoas seguram perdas e realizam ganhos cedo demais.', 'Stop e alvo automáticos, sem exceção.'),
  R('shiller', 'psicologia', 'Robert J. Shiller', 'Irrational Exuberance', 2000, 'Euforia e pânico movem preços.', 'Humor das notícias entra na decisão.'),
  // Macro, ouro e notícias
  R('tetlock', 'macro', 'Paul C. Tetlock', 'Giving Content to Investor Sentiment (Journal of Finance)', 2007, 'Notícias pessimistas antecipam queda.', 'Veto: com humor abaixo do limite, o operador não compra e sai.'),
  R('engle', 'macro', 'Robert F. Engle', 'Autoregressive Conditional Heteroscedasticity (Econometrica)', 1982, 'Volatilidade vem em ondas.', 'Medida de volatilidade (ATR 14 / ATR 240) no cérebro.'),
  R('bollerslev', 'macro', 'Tim Bollerslev', 'Generalized Autoregressive Conditional Heteroskedasticity (Journal of Econometrics)', 1986, 'Modelo GARCH de volatilidade.', 'Volatilidade recente comparada à de longo prazo.'),
  R('hamilton89', 'macro', 'James D. Hamilton', 'A New Approach to the Economic Analysis of Nonstationary Time Series (Econometrica)', 1989, 'Mercados alternam entre regimes.', 'Estratégias trocam quando o regime muda (tendência × lateral).'),
  R('baurlucey', 'macro', 'Dirk Baur e Brian Lucey', 'Is Gold a Hedge or a Safe Haven? (Financial Review)', 2010, 'Ouro protege em crises.', 'No ouro, o humor da economia pesa 50% (nas criptos, 35%).'),
  R('erbharvey', 'macro', 'Claude Erb e Campbell Harvey', 'The Golden Dilemma (Financial Analysts Journal)', 2013, 'Ouro reage a juros reais e dólar.', 'Notícias de Fed, juros e inflação entram no humor do ouro.'),
  // Cripto
  R('nakamoto', 'cripto', 'Satoshi Nakamoto', 'Bitcoin: A Peer-to-Peer Electronic Cash System', 2008, 'Como o Bitcoin funciona.', 'Mesa Bitcoin.'),
  R('buterin', 'cripto', 'Vitalik Buterin', 'Ethereum White Paper', 2014, 'Contratos inteligentes sobre blockchain.', 'Mesa Ethereum.'),
  R('liu', 'cripto', 'Yukun Liu e Aleh Tsyvinski', 'Risks and Returns of Cryptocurrency (Review of Financial Studies)', 2021, 'Cripto tem momentum forte e reage à atenção do público.', 'Momentum e humor das notícias nas mesas de cripto.'),
];

// Famílias de estratégia → referências que embasam cada uma
export const BASE_FAMILIA = {
  tendencia: ['hamilton22', 'murphy', 'bll', 'covel'],
  reversao: ['murphy', 'chan13', 'lomackinlay'],
  cruzamento: ['appel', 'ehlers', 'bll'],
  rsi: ['wilder', 'chan13'],
  bollinger: ['bollinger', 'chan13'],
  donchian: ['donchian', 'livermore', 'faith'],
  momentum: ['jt', 'mop', 'hop', 'liu'],
  keltner: ['keltner', 'wilder'],
  vegas: ['appel', 'ehlers', 'murphy'],
  supertrend: ['wilder', 'keltner', 'faith'],
  liquidez: ['livermore', 'faith', 'lomackinlay'],
};

/* ------------- estudos novos (arXiv, acesso aberto) ------------- */
const CATEGORIAS = ['q-fin.TR', 'q-fin.ST', 'q-fin.PM', 'q-fin.CP'];
const MARCAS = {
  momentum: /\bmomentum\b|trend[- ]following|time[- ]series momentum/i,
  tendencia: /\btrend\b|moving average/i,
  reversao: /mean[- ]revers|reversal|pairs trading|statistical arbitrage/i,
  bollinger: /bollinger|volatility band/i,
  rsi: /\brsi\b|relative strength|oscillator/i,
  donchian: /breakout|channel|support and resistance/i,
  keltner: /volatility breakout|average true range|\batr\b/i,
  cruzamento: /\bmacd\b|crossover/i,
};
const TEMAS_ESTUDO = {
  cripto: /crypto|bitcoin|ethereum|blockchain|defi/i,
  ouro: /\bgold\b|precious metal|commodit/i,
  ia: /machine learning|deep learning|neural|reinforcement|transformer|llm|language model/i,
  noticias: /sentiment|news|textual|social media|twitter/i,
  risco: /risk|drawdown|kelly|position sizing|portfolio/i,
};

export async function buscarEstudosNovos(S) {
  try {
    const q = CATEGORIAS.map(c => 'cat:' + c).join('+OR+');
    const xml = await pegar(`https://export.arxiv.org/api/query?search_query=${q}&sortBy=submittedDate&sortOrder=descending&max_results=60`, 'text', 30000);
    const vistos = new Set((S.estudosNovos || []).map(e => e.id));
    let novos = 0;
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const x = m[1], tag = n => limparXML((x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1]);
      const id = tag('id'); if (!id || vistos.has(id)) continue;
      const titulo = tag('title'), resumo = tag('summary'), texto = titulo + ' ' + resumo;
      const autores = [...x.matchAll(/<name>([\s\S]*?)<\/name>/g)].map(a => limparXML(a[1])).slice(0, 3);
      const familias = Object.keys(MARCAS).filter(k => MARCAS[k].test(texto));
      const temas = Object.keys(TEMAS_ESTUDO).filter(k => TEMAS_ESTUDO[k].test(texto));
      (S.estudosNovos ||= []).push({ id, titulo: titulo.slice(0, 220), autores, t: new Date(tag('published')).toISOString(), link: id.startsWith('http') ? id.replace('http://', 'https://') : '', familias, temas, resumo: resumo.slice(0, 400) });
      novos++;
    }
    S.estudosNovos.sort((a, b) => new Date(b.t) - new Date(a.t));
    S.estudosNovos = S.estudosNovos.slice(0, 150);
    S.bibliotecaAtualizada = agoraISO();
    log(`Biblioteca: ${novos} estudos novos do arXiv (${S.estudosNovos.length} guardados).`);
    return novos;
  } catch (e) { log('Biblioteca (arXiv) falhou, sigo com o que já tenho:', e.message); return 0; }
}

// quanto peso extra cada família ganha pela evidência recente (1 = nenhum)
export function pesoEvidencia(S, familia) {
  const n = (S.estudosNovos || []).filter(e => e.familias.includes(familia)).length;
  return 1 + Math.min(1.5, n / 6);
}
