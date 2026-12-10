// Configuração geral, mercados, andares e robôs.
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Lê o config.env também quando roda no computador (na VPS o systemd já carrega).
const arqEnv = path.join(DIR, 'config.env');
if (existsSync(arqEnv)) {
  for (const linha of readFileSync(arqEnv, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

// Modos de operação, separados por completo (estado, livro e saldos em arquivos diferentes):
//  simulacao = preços simulados e capital virtual (SIMULAR=1)
//  paper     = preços reais da Coinbase/Binance, ordens simuladas com taxa e slippage (padrão)
//  real      = NÃO EXISTE: não há integração com corretora. O servidor se recusa a subir nesse modo.
const MODO = process.env.SIMULAR === '1' ? 'simulacao' : (process.env.MODO || 'paper').toLowerCase();
if (!['simulacao', 'paper'].includes(MODO)) {
  console.error(`MODO=${MODO} não está disponível. Operação real exige integração validada com corretora, que este projeto não tem. Use MODO=paper ou SIMULAR=1.`);
  process.exit(1);
}
const DADOS = process.env.DADOS_DIR || path.join(DIR, 'dados'); // no Docker: DADOS_DIR=/app/dados (volume)

export const CFG = {
  porta: +process.env.PORTA || 3000,
  modo: MODO,
  dados: DADOS,
  // paper continua em estado.json (compatível com os dados que já existem); a simulação fica em arquivo separado
  arquivo: path.join(DADOS, MODO === 'paper' ? 'estado.json' : 'estado-simulacao.json'),
  banco: path.join(DADOS, MODO === 'paper' ? 'livro.db' : 'livro-simulacao.db'),
  alertaWebhook: process.env.ALERTA_WEBHOOK || '', // opcional: URL que recebe os alertas por POST (ex.: integração de chat)
  adminToken: process.env.ADMIN_TOKEN || '',   // sem token no config.env, o servidor cria um e guarda em dados/admin-token.txt
  slippage: process.env.SLIPPAGE !== undefined ? +process.env.SLIPPAGE : 0.0005, // 0,05% de deslizamento em cada execução
  inicial: 1000,            // US$ fictícios por robô
  taxa: 0.001,              // 0,1% por operação
  decisaoSeg: 2,            // robôs avaliam o mercado a cada 2 s
  esperaEntreOps: 60,       // cada robô espera 60 s entre uma operação e outra
  noticiasMin: +process.env.NOTICIAS_MIN || 3,           // busca notícias a cada 3 min
  estudoMin: +process.env.ESTUDO_MIN || 60,  // estudo de hora em hora (era 15 min: testes demais = sobreajuste)
  tentativas: +process.env.TENTATIVAS || 24,  // variações testadas por operador em cada estudo (era 48)
  // objetivo da nota e do rigor: 'acerto' (original, bônus por taxa de acerto) ou 'lucro' (expectativa líquida e fator de lucro)
  objetivo: process.env.OBJETIVO === 'lucro' ? 'lucro' : 'acerto',
  tfLivre: process.env.TF_LIVRE === '1',      // o estudo pode mudar o tempo gráfico (gene tf) sozinho; desligado = só o administrador
  saiSinalLivre: process.env.SAI_SINAL_LIVRE === '1', // o estudo pode desligar a saída por sinal sozinho
  metaAcerto: 0.9,          // objetivo do escritório: acertar 90% das entradas (sem perder dinheiro no total)
  pesoAcerto: 0.004,        // quanto a taxa de acerto pesa na nota de cada regra
  peso6m: +(process.env.PESO_6M ?? 0.12), // quanto o teste em 6 meses (velas de 1 h) empurra a nota: premia regra que aguenta o semestre, não só os 7 dias
  pesquisaSeg: 12,          // o Centro de Pesquisa roda um teste a cada 12 s
  testesPorIdeia: 14,       // rodadas de melhoria em cada ideia antes do veredito
  apifyToken: process.env.APIFY_TOKEN || '',                        // opcional: lê posts públicos do Instagram via Apify
  instagramPerfis: (process.env.INSTAGRAM_PERFIS || '').split(',').map(s => s.trim().replace(/^@/, '')).filter(Boolean),
  instagramHoras: +process.env.INSTAGRAM_HORAS || 6,
  minOpsDiaTreino: +(process.env.MIN_OPS_DIA_TREINO || 1), // regra com menos que isso (operações/dia no histórico) é trocada por uma mais ativa para o treino
  minimoVelasEstudo: 300,   // precisa de 300 velas de 1 min para estudar
  velasGuardadas: 10080,    // 7 dias de velas de 1 min por mercado (memória longa, completada ao ligar)
  velasEstudo: +process.env.VELAS_ESTUDO || 10080, // 7 dias entram em cada estudo (walk-forward em 3 trechos)
  elitePorMercado: 16,      // tamanho do "hall da fama" de regras por mercado
  memoriaRobo: 600,         // operações (reais e simuladas) lembradas por robô
  memoriaMercado: 3000,     // operações lembradas por mercado (conhecimento coletivo)
  bibliotecaHoras: 6,       // de quantas em quantas horas busca estudos novos (arXiv)
  gemini: process.env.GEMINI_API_KEY || '',
  geminiModelo: process.env.GEMINI_MODELO || 'gemini-2.5-flash-lite',
  iaMin: +process.env.IA_MINUTOS || 30,
  simular: process.env.SIMULAR === '1', // preços simulados (para testar sem internet)
};

export const MOEDAS = ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB'];
// XAU = ouro. Usamos o PAXG da Coinbase, lastreado em 1 onça de ouro físico, que acompanha o XAUUSD.
export const PRODUTO = { BTC: 'BTC-USD', ETH: 'ETH-USD', XAU: 'PAXG-USD', SOL: 'SOL-USD', DOGE: 'DOGE-USD', BNB: 'BNB-USD' };
// reserva na Binance (dados públicos) para o que a Coinbase não tiver
export const BINANCE = { BTC: 'BTCUSDT', ETH: 'ETHUSDT', XAU: 'PAXGUSDT', SOL: 'SOLUSDT', DOGE: 'DOGEUSDT', BNB: 'BNBUSDT' };
export const NOME_MOEDA = { BTC: 'BTC', ETH: 'ETH', XAU: 'ouro', SOL: 'SOL', DOGE: 'DOGE', BNB: 'BNB' };

// Salas do escritório (um piso só). "andar" continua sendo o número da sala, para manter o histórico.
export const ANDARES = [
  { n: 1, id: 'btc', nome: 'Sala Bitcoin', moeda: 'BTC', simbolo: '₿', cor: '#f7931a' },
  { n: 2, id: 'eth', nome: 'Sala Ethereum', moeda: 'ETH', simbolo: 'Ξ', cor: '#8b8cf8' },
  { n: 5, id: 'sol', nome: 'Sala Solana', moeda: 'SOL', simbolo: '◎', cor: '#14f195' },
  { n: 6, id: 'doge', nome: 'Sala Dogecoin', moeda: 'DOGE', simbolo: 'Ð', cor: '#e1b303' },
  { n: 7, id: 'bnb', nome: 'Sala BNB', moeda: 'BNB', simbolo: '◆', cor: '#f3ba2f' },
  { n: 3, id: 'ouro', nome: 'Sala do Ouro', moeda: 'XAU', simbolo: 'Au', cor: '#f5c542' },
  { n: 4, id: 'lab', nome: 'Laboratório', moeda: null, simbolo: '⚗', cor: '#34d399' },
  { n: 8, id: 'redacao', nome: 'Redação de Notícias', moeda: null, simbolo: '✉', cor: '#60a5fa', noticias: true },
  { n: 9, id: 'pesquisa', nome: 'Centro de Pesquisa', moeda: null, simbolo: '⚛', cor: '#c084fc', pesquisa: true },
];
export const FUNDADOR = { id: 'dan', nome: 'Dan', cargo: 'Fundador', cor: '#f5c542' };

// Cada estilo limita quais estratégias o robô pode usar e o tamanho dos riscos.
// jan = limite das janelas (minutos). alvo/stop/trail em %. tamanho = % do caixa por entrada.
// confianca = limite mínimo de chance de acerto que o filtro de IA exige (0 = desligado).
export const ESTILOS = {
  tendencia: { familias: ['tendencia', 'cruzamento', 'donchian', 'momentum', 'keltner', 'vegas', 'supertrend'], jan: [5, 480], alvo: [0.2, 6], stop: [0.15, 4], trail: [0, 3], tamanho: [10, 50], noticias: [0, 2], veto: [-1, -0.1], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4] },
  reversao: { familias: ['reversao', 'rsi', 'bollinger', 'liquidez'], jan: [5, 480], alvo: [0.2, 6], stop: [0.3, 6], trail: [0, 2], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4] },
  lento: { familias: ['tendencia', 'reversao', 'cruzamento', 'donchian', 'momentum', 'bollinger', 'vegas', 'supertrend'], jan: [90, 1440], alvo: [0.8, 12], stop: [0.6, 8], trail: [0, 5], tamanho: [15, 40], noticias: [0, 1.5], veto: [-1, -0.2], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4] },
  defesa: { familias: ['tendencia', 'reversao', 'cruzamento', 'rsi', 'bollinger', 'keltner', 'liquidez'], jan: [20, 720], alvo: [0.2, 3], stop: [0.15, 1.2], trail: [0, 1.5], tamanho: [5, 20], noticias: [0.5, 2], veto: [-0.5, 0.2], pausa: [1, 1], confianca: [0.45, 0.8], atr: [0, 3], rr: [1.2, 3] },
  scalper: { familias: ['tendencia', 'reversao', 'rsi', 'bollinger', 'keltner', 'donchian'], jan: [3, 60], alvo: [0.1, 1.5], stop: [0.08, 1], trail: [0, 0.8], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4] },
  livre: { familias: ['tendencia', 'reversao', 'cruzamento', 'rsi', 'bollinger', 'donchian', 'momentum', 'keltner', 'vegas', 'supertrend', 'liquidez'], jan: [3, 1440], alvo: [0.1, 10], stop: [0.08, 8], trail: [0, 4], tamanho: [10, 50], noticias: [0, 2], veto: [-1, 0.2], pausa: [0, 1], confianca: [0, 0.8], atr: [0, 4], rr: [1.2, 4] },
};

// genoma inicial: moeda, estratégia, parâmetros da estratégia e gestão de risco
const G = (moeda, estrategia, p, alvo, stop, tamanho, noticias, veto, pausa = 0) =>
  ({ moeda, estrategia, p, alvo, stop, trail: 0, tamanho, noticias, veto, pausa, confianca: pausa ? 0.5 : 0 });

// genero só escolhe o visual (cabelo, barba) e o artigo nas frases ("do Léo", "da Bia").
export const ROBOS = [
  // Sala Bitcoin
  { id: 'turbo', nome: 'Léo', genero: 'm', cor: '#ff8a1f', andar: 1, estilo: 'tendencia', perfil: 'Segue a tendência', temas: ['BTC'], gen: G('BTC', 'tendencia', { janela: 30, gatilho: 0.3 }, 1.5, 0.8, 30, 0.8, -0.5) },
  { id: 'zen', nome: 'Manel', genero: 'm', cor: '#3ee6c4', andar: 1, estilo: 'lento', perfil: 'Paciente, pensa no longo prazo', temas: ['BTC', 'MACRO'], gen: G('BTC', 'reversao', { janela: 240, gatilho: 1 }, 3, 3, 20, 0.5, -0.6) },
  { id: 'escudo', nome: 'Lucas', genero: 'm', cor: '#ff5d73', andar: 1, estilo: 'defesa', perfil: 'Gestor de risco, foge de notícia ruim e de evento forte', temas: ['MACRO', 'BTC'], gen: G('BTC', 'tendencia', { janela: 120, gatilho: 0.5 }, 1, 0.6, 15, 1.5, -0.1, 1) },
  { id: 'pulso', nome: 'Bia', genero: 'f', cor: '#ff4fd8', andar: 1, estilo: 'scalper', perfil: 'Scalper: entra e sai rápido', temas: ['BTC'], gen: G('BTC', 'rsi', { periodo: 14, compra: 30, venda: 60 }, 0.35, 0.25, 25, 1, -0.4) },
  // Sala Ethereum
  { id: 'faisca', nome: 'Carla', genero: 'f', cor: '#ffd23f', andar: 2, estilo: 'reversao', perfil: 'Caça quedas do Ethereum', temas: ['ETH'], gen: G('ETH', 'bollinger', { janela: 60, k: 2 }, 1.2, 1.5, 25, 1, -0.4) },
  { id: 'rocha', nome: 'Bruno', genero: 'm', cor: '#c7d36f', andar: 2, estilo: 'lento', perfil: 'Lento e firme, olha o cenário macro', temas: ['MACRO', 'ETH'], gen: G('ETH', 'tendencia', { janela: 480, gatilho: 0.8 }, 4, 3, 25, 0.6, -0.6) },
  { id: 'vela', nome: 'Júlia', genero: 'f', cor: '#9b8cff', andar: 2, estilo: 'scalper', perfil: 'Scalper de Ethereum', temas: ['ETH'], gen: G('ETH', 'reversao', { janela: 12, gatilho: 0.15 }, 0.4, 0.35, 25, 1, -0.4) },
  { id: 'ancora', nome: 'Diego', genero: 'm', cor: '#4cc9f0', andar: 2, estilo: 'defesa', perfil: 'Protege o caixa, só entra com tudo a favor', temas: ['ETH', 'MACRO'], gen: G('ETH', 'cruzamento', { rapida: 30, lenta: 180, gatilho: 0.1 }, 1.2, 0.7, 15, 1.5, 0, 1) },
  // Sala do Ouro (XAUUSD)
  { id: 'midas', nome: 'Helena', genero: 'f', cor: '#ffcc33', andar: 3, estilo: 'tendencia', perfil: 'Segue a tendência do ouro', temas: ['XAU', 'MACRO'], gen: G('XAU', 'donchian', { entrada: 60, saida: 30 }, 0.5, 0.3, 30, 1, -0.5, 1) },
  { id: 'garimpo', nome: 'Otávio', genero: 'm', cor: '#e0a458', andar: 3, estilo: 'reversao', perfil: 'Compra o ouro quando ele escorrega', temas: ['XAU'], gen: G('XAU', 'reversao', { janela: 60, gatilho: 0.2 }, 0.4, 0.5, 25, 1, -0.5) },
  { id: 'cofre', nome: 'Fernanda', genero: 'f', cor: '#f1e9c9', andar: 3, estilo: 'defesa', perfil: 'Ouro como proteção: sai antes de dados do Fed e do payroll', temas: ['XAU', 'MACRO'], gen: G('XAU', 'tendencia', { janela: 240, gatilho: 0.15 }, 0.6, 0.3, 15, 1.5, -0.1, 1) },
  { id: 'lingote', nome: 'Igor', genero: 'm', cor: '#d4af37', andar: 3, estilo: 'scalper', perfil: 'Scalper de ouro', temas: ['XAU'], gen: G('XAU', 'keltner', { janela: 20, mult: 1 }, 0.15, 0.1, 25, 1, -0.4, 1) },
  // Laboratório: podem trocar de mercado e de estratégia
  { id: 'nova', nome: 'Sofia', genero: 'f', cor: '#6aa8ff', andar: 4, estilo: 'livre', perfil: 'Exploradora, lê tudo e testa ideias ousadas', temas: ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB', 'MACRO'], gen: G('ETH', 'momentum', { janela: 60, limiar: 0.3 }, 1, 0.6, 35, 1.2, -0.3) },
  { id: 'atlas', nome: 'Rafael', genero: 'm', cor: '#8ac926', andar: 4, estilo: 'livre', perfil: 'Testa o que funciona em cada mercado e muda de mesa', temas: ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB', 'MACRO'], gen: G('XAU', 'reversao', { janela: 90, gatilho: 0.25 }, 0.6, 0.5, 30, 0.8, -0.5) },
  { id: 'eco', nome: 'Tiago', genero: 'm', cor: '#00f5d4', andar: 4, estilo: 'livre', perfil: 'Copia o que os líderes e o hall da fama estão fazendo', temas: ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB', 'MACRO'], gen: G('BTC', 'tendencia', { janela: 45, gatilho: 0.25 }, 1, 0.6, 30, 1, -0.4) },
  { id: 'cometa', nome: 'Camila', genero: 'f', cor: '#ff8fab', andar: 4, estilo: 'livre', perfil: 'Caça quedas exageradas em qualquer mercado', temas: ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB', 'MACRO'], gen: G('SOL', 'bollinger', { janela: 50, k: 2 }, 1.2, 1, 30, 1, -0.4) },
  { id: 'farolete', nome: 'Pedro', genero: 'm', cor: '#ffb703', andar: 4, estilo: 'livre', perfil: 'Vai atrás do mercado mais forte do dia', temas: ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB', 'MACRO'], gen: G('BNB', 'donchian', { entrada: 60, saida: 30 }, 1, 0.6, 30, 1, -0.4) },
  { id: 'giro', nome: 'Lara', genero: 'f', cor: '#b388ff', andar: 4, estilo: 'livre', perfil: 'Scalper que pula de moeda em moeda', temas: ['BTC', 'ETH', 'XAU', 'SOL', 'DOGE', 'BNB', 'MACRO'], gen: G('DOGE', 'rsi', { periodo: 9, compra: 28, venda: 62 }, 0.5, 0.35, 25, 1, -0.4) },
  // Sala Solana
  { id: 'aurora', nome: 'Larissa', genero: 'f', cor: '#14f195', andar: 5, estilo: 'tendencia', perfil: 'Pega as arrancadas da Solana', temas: ['SOL'], gen: G('SOL', 'momentum', { janela: 30, limiar: 0.4 }, 1.6, 0.9, 30, 1, -0.4) },
  { id: 'brisa', nome: 'Caio', genero: 'm', cor: '#9945ff', andar: 5, estilo: 'reversao', perfil: 'Compra a Solana nas quedas exageradas', temas: ['SOL'], gen: G('SOL', 'bollinger', { janela: 40, k: 2 }, 1.2, 1.2, 25, 1, -0.4) },
  { id: 'raio', nome: 'Nina', genero: 'f', cor: '#00d1ff', andar: 5, estilo: 'scalper', perfil: 'Scalper de Solana', temas: ['SOL', 'MACRO'], gen: G('SOL', 'rsi', { periodo: 9, compra: 28, venda: 62 }, 0.5, 0.35, 25, 1, -0.4) },
  // Sala Dogecoin
  { id: 'bingo', nome: 'Marcos', genero: 'm', cor: '#e1b303', andar: 6, estilo: 'tendencia', perfil: 'Surfa as ondas do Dogecoin', temas: ['DOGE'], gen: G('DOGE', 'donchian', { entrada: 45, saida: 20 }, 2, 1.2, 25, 1, -0.4) },
  { id: 'pipoca', nome: 'Duda', genero: 'f', cor: '#ff9f68', andar: 6, estilo: 'reversao', perfil: 'Compra o Dogecoin quando todo mundo vende', temas: ['DOGE'], gen: G('DOGE', 'reversao', { janela: 45, gatilho: 0.5 }, 1.2, 1.4, 20, 1, -0.4) },
  { id: 'trovao', nome: 'Enzo', genero: 'm', cor: '#f72585', andar: 6, estilo: 'scalper', perfil: 'Scalper de Dogecoin', temas: ['DOGE', 'MACRO'], gen: G('DOGE', 'keltner', { janela: 20, mult: 1.2 }, 0.6, 0.4, 20, 1, -0.4) },
  // Sala BNB
  { id: 'dinamo', nome: 'Paula', genero: 'f', cor: '#f3ba2f', andar: 7, estilo: 'tendencia', perfil: 'Segue a tendência da BNB', temas: ['BNB'], gen: G('BNB', 'tendencia', { janela: 45, gatilho: 0.3 }, 1.2, 0.7, 30, 1, -0.4) },
  { id: 'prisma', nome: 'Gabriel', genero: 'm', cor: '#ffe066', andar: 7, estilo: 'lento', perfil: 'Paciente com a BNB, pensa em horas', temas: ['BNB', 'MACRO'], gen: G('BNB', 'cruzamento', { rapida: 60, lenta: 240, gatilho: 0.1 }, 2.5, 2, 25, 0.8, -0.5) },
  { id: 'quartzo', nome: 'Yasmin', genero: 'f', cor: '#c0a060', andar: 7, estilo: 'defesa', perfil: 'Protege o caixa da BNB e foge de notícia ruim', temas: ['BNB', 'MACRO'], gen: G('BNB', 'tendencia', { janela: 120, gatilho: 0.3 }, 0.9, 0.5, 15, 1.5, -0.1, 1) },
];
// Redação: não operam. Leem as notícias de cada mercado e levam o que importa para a sala certa.
export const REPORTERES = [
  { id: 'radar', nome: 'Vitória', genero: 'f', cor: '#60a5fa', temas: ['BTC', 'ETH'], perfil: 'Cobre Bitcoin e Ethereum' },
  { id: 'sonar', nome: 'Wesley', genero: 'm', cor: '#fbbf24', temas: ['XAU', 'MACRO'], perfil: 'Cobre ouro, juros, Fed e dólar' },
  { id: 'farol', nome: 'Kauã', genero: 'm', cor: '#a78bfa', temas: ['SOL', 'DOGE', 'BNB'], perfil: 'Cobre Solana, Dogecoin e BNB' },
  { id: 'antena', nome: 'Marina', genero: 'f', cor: '#f472b6', temas: ['MACRO', 'BTC', 'SOL'], perfil: 'Cobre regulação, ETFs e economia' },
];
// Centro de Pesquisa: não operam. Testam ideias novas o tempo todo, anotam cada teste e passam as aprovadas para os operadores.
export const PESQUISADORES = [
  { id: 'lupa', nome: 'Beatriz', genero: 'f', cor: '#f472b6', foco: 'erros', perfil: 'Estuda cada operação perdida e procura o conserto' },
  { id: 'mira', nome: 'Henrique', genero: 'm', cor: '#34d399', foco: 'precisao', perfil: 'Caça regras com 90% de acerto sem perder dinheiro' },
  { id: 'rede', nome: 'Luana', genero: 'f', cor: '#fb7185', foco: 'dicas', perfil: 'Averigua dicas da internet e do Instagram antes de alguém usar' },
  { id: 'tomo', nome: 'Mateus', genero: 'm', cor: '#93c5fd', foco: 'literatura', perfil: 'Transforma livros e artigos científicos em regras testáveis' },
  { id: 'eco2', nome: 'Renata', genero: 'f', cor: '#fbbf24', foco: 'noticias', perfil: 'Testa como cada regra reage às notícias' },
  { id: 'trofeu', nome: 'Arthur', genero: 'm', cor: '#f5c542', foco: 'hall', perfil: 'Pega as melhores regras do hall da fama e melhora' },
  { id: 'broto', nome: 'Clara', genero: 'f', cor: '#14f195', foco: 'novas', perfil: 'Foca nas moedas novas: Solana, Dogecoin e BNB' },
  { id: 'ponte', nome: 'Vinícius', genero: 'm', cor: '#a78bfa', foco: 'mistura', perfil: 'Mistura ideias de salas diferentes' },
];
export const artigo = id => (ROBOS.find(b => b.id === id) || REPORTERES.find(b => b.id === id) || PESQUISADORES.find(b => b.id === id))?.genero === 'f' ? 'da' : 'do';
for (const b of ROBOS) b.lim = { ...ESTILOS[b.estilo], moedas: b.andar === 4 ? MOEDAS : [b.gen.moeda] };
export const limitesDe = id => ROBOS.find(b => b.id === id)?.lim;

// ===== Qualidade das entradas (configurável pelo Gerenciador da Central; vale no estudo e no ao vivo) =====
// Diagnóstico de dez/2026: com 0,30% de custo por ida e volta, alvos de 0,1–0,3% perdiam mesmo acertando,
// e comprar em mercado de queda (só existe compra) derrubava o acerto para 28%. Estas regras atacam as duas causas.
export const QUALIDADE_PADRAO = {
  filtroTendencia: true,   // só compra se o preço estiver acima da média longa E a média estiver subindo
  tendenciaJanela: 240,    // tamanho da média longa, em minutos (240 = 4 h)
  confluenciaMin: 2,       // confirmações que precisam concordar para ENTRAR com o dinheiro da conta (0 desliga); o treino não exige
  alvoMinCustos: 3,        // alvo mínimo = 3× o custo de ida e volta (taxa + slippage nas duas pontas)
  stopMinCustos: 1.5,      // stop mínimo = 1,5× o custo de ida e volta (stop menor que isso é só ruído)
  maxOpsDiaRobo: 12,       // operações por dia por robô (operar demais paga taxa demais)
  autoObservacao: true,    // robô que perde de forma consistente vai para observação sozinho
  autoObsMinOps: 20,       // ...depois de pelo menos 20 operações
  autoObsT: -1.5,          // ...com estatística t da expectativa abaixo disso (perde de forma consistente)
  pesoAcerto: CFG.pesoAcerto, // quanto a taxa de acerto pesa na nota do estudo
  estudoMin: CFG.estudoMin,
  esperaEntreOps: CFG.esperaEntreOps,
};
export const LIMITES_QUALIDADE = { confluenciaMin: [0, 3], tendenciaJanela: [30, 1440], alvoMinCustos: [0, 10], stopMinCustos: [0, 10], maxOpsDiaRobo: [1, 500], autoObsMinOps: [5, 500], autoObsT: [-5, 0], pesoAcerto: [0, 0.05], estudoMin: [5, 1440], esperaEntreOps: [10, 3600] };
export const QUAL = { ...QUALIDADE_PADRAO };
export const custoIdaVoltaPct = () => 2 * (CFG.taxa + CFG.slippage) * 100;
// aplica valores (vindos do estado salvo ou do Gerenciador) e espelha os que já existiam no CFG
export function aplicarQualidade(v = {}) {
  for (const k of Object.keys(QUALIDADE_PADRAO)) if (v[k] !== undefined) QUAL[k] = v[k];
  CFG.pesoAcerto = QUAL.pesoAcerto; CFG.estudoMin = QUAL.estudoMin; CFG.esperaEntreOps = QUAL.esperaEntreOps;
  return QUAL;
}
