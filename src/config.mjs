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

export const CFG = {
  porta: +process.env.PORTA || 3000,
  arquivo: path.join(process.env.DADOS_DIR || path.join(DIR, 'dados'), 'estado.json'), // no Docker: DADOS_DIR=/app/dados (volume)
  inicial: 1000,            // US$ fictícios por robô
  taxa: 0.001,              // 0,1% por operação
  decisaoSeg: 2,            // robôs avaliam o mercado a cada 2 s
  esperaEntreOps: 60,       // cada robô espera 60 s entre uma operação e outra
  noticiasMin: 3,           // busca notícias a cada 3 min
  estudoMin: 15,            // estudo a cada 15 min
  tentativas: 64,           // variações testadas por operador em cada estudo
  minimoVelasEstudo: 300,   // precisa de 300 velas de 1 min para estudar
  velasGuardadas: 6000,     // ~4 dias de velas de 1 min por mercado
  velasEstudo: 4000,        // quantas velas entram em cada estudo
  elitePorMercado: 16,      // tamanho do "hall da fama" de regras por mercado
  memoriaRobo: 600,         // operações (reais e simuladas) lembradas por robô
  memoriaMercado: 3000,     // operações lembradas por mercado (conhecimento coletivo)
  bibliotecaHoras: 12,      // de quantas em quantas horas busca estudos novos (arXiv)
  gemini: process.env.GEMINI_API_KEY || '',
  geminiModelo: process.env.GEMINI_MODELO || 'gemini-2.5-flash-lite',
  iaMin: +process.env.IA_MINUTOS || 30,
  simular: process.env.SIMULAR === '1', // preços simulados (para testar sem internet)
};

export const MOEDAS = ['BTC', 'ETH', 'XAU'];
// XAU = ouro. Usamos o PAXG da Coinbase, lastreado em 1 onça de ouro físico, que acompanha o XAUUSD.
export const PRODUTO = { BTC: 'BTC-USD', ETH: 'ETH-USD', XAU: 'PAXG-USD' };
export const NOME_MOEDA = { BTC: 'BTC', ETH: 'ETH', XAU: 'ouro' };

export const ANDARES = [
  { n: 1, id: 'btc', nome: 'Mesa Bitcoin', moeda: 'BTC' },
  { n: 2, id: 'eth', nome: 'Mesa Ethereum', moeda: 'ETH' },
  { n: 3, id: 'ouro', nome: 'Mesa do Ouro', moeda: 'XAU' },
  { n: 4, id: 'lab', nome: 'Laboratório', moeda: null },
];

// Cada estilo limita quais estratégias o robô pode usar e o tamanho dos riscos.
// jan = limite das janelas (minutos). alvo/stop/trail em %. tamanho = % do caixa por entrada.
// confianca = limite mínimo de chance de acerto que o filtro de IA exige (0 = desligado).
export const ESTILOS = {
  tendencia: { familias: ['tendencia', 'cruzamento', 'donchian', 'momentum', 'keltner'], jan: [5, 480], alvo: [0.2, 6], stop: [0.15, 4], trail: [0, 3], tamanho: [10, 50], noticias: [0, 2], veto: [-1, -0.1], pausa: [0, 1], confianca: [0, 0.65] },
  reversao: { familias: ['reversao', 'rsi', 'bollinger'], jan: [5, 480], alvo: [0.2, 6], stop: [0.3, 6], trail: [0, 2], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1], confianca: [0, 0.65] },
  lento: { familias: ['tendencia', 'reversao', 'cruzamento', 'donchian', 'momentum', 'bollinger'], jan: [90, 1440], alvo: [0.8, 12], stop: [0.6, 8], trail: [0, 5], tamanho: [15, 40], noticias: [0, 1.5], veto: [-1, -0.2], pausa: [0, 1], confianca: [0, 0.65] },
  defesa: { familias: ['tendencia', 'reversao', 'cruzamento', 'rsi', 'bollinger', 'keltner'], jan: [20, 720], alvo: [0.2, 3], stop: [0.15, 1.2], trail: [0, 1.5], tamanho: [5, 20], noticias: [0.5, 2], veto: [-0.5, 0.2], pausa: [1, 1], confianca: [0.45, 0.7] },
  scalper: { familias: ['tendencia', 'reversao', 'rsi', 'bollinger', 'keltner', 'donchian'], jan: [3, 60], alvo: [0.1, 1.5], stop: [0.08, 1], trail: [0, 0.8], tamanho: [10, 40], noticias: [0, 2], veto: [-1, 0], pausa: [0, 1], confianca: [0, 0.65] },
  livre: { familias: ['tendencia', 'reversao', 'cruzamento', 'rsi', 'bollinger', 'donchian', 'momentum', 'keltner'], jan: [3, 1440], alvo: [0.1, 10], stop: [0.08, 8], trail: [0, 4], tamanho: [10, 50], noticias: [0, 2], veto: [-1, 0.2], pausa: [0, 1], confianca: [0, 0.7] },
};

// genoma inicial: moeda, estratégia, parâmetros da estratégia e gestão de risco
const G = (moeda, estrategia, p, alvo, stop, tamanho, noticias, veto, pausa = 0) =>
  ({ moeda, estrategia, p, alvo, stop, trail: 0, tamanho, noticias, veto, pausa, confianca: pausa ? 0.5 : 0 });

export const ROBOS = [
  // Andar 1 — Bitcoin
  { id: 'turbo', nome: 'Turbo', cor: '#ff8a1f', andar: 1, estilo: 'tendencia', perfil: 'Segue a tendência', temas: ['BTC'], gen: G('BTC', 'tendencia', { janela: 30, gatilho: 0.3 }, 1.5, 0.8, 30, 0.8, -0.5) },
  { id: 'zen', nome: 'Zen', cor: '#3ee6c4', andar: 1, estilo: 'lento', perfil: 'Paciente, pensa no longo prazo', temas: ['BTC', 'MACRO'], gen: G('BTC', 'reversao', { janela: 240, gatilho: 1 }, 3, 3, 20, 0.5, -0.6) },
  { id: 'escudo', nome: 'Escudo', cor: '#ff5d73', andar: 1, estilo: 'defesa', perfil: 'Gestor de risco, foge de notícia ruim e de evento forte', temas: ['MACRO', 'BTC'], gen: G('BTC', 'tendencia', { janela: 120, gatilho: 0.5 }, 1, 0.6, 15, 1.5, -0.1, 1) },
  { id: 'pulso', nome: 'Pulso', cor: '#ff4fd8', andar: 1, estilo: 'scalper', perfil: 'Scalper: entra e sai rápido', temas: ['BTC'], gen: G('BTC', 'rsi', { periodo: 14, compra: 30, venda: 60 }, 0.35, 0.25, 25, 1, -0.4) },
  // Andar 2 — Ethereum
  { id: 'faisca', nome: 'Faísca', cor: '#ffd23f', andar: 2, estilo: 'reversao', perfil: 'Caça quedas do Ethereum', temas: ['ETH'], gen: G('ETH', 'bollinger', { janela: 60, k: 2 }, 1.2, 1.5, 25, 1, -0.4) },
  { id: 'rocha', nome: 'Rocha', cor: '#c7d36f', andar: 2, estilo: 'lento', perfil: 'Lento e firme, olha o cenário macro', temas: ['MACRO', 'ETH'], gen: G('ETH', 'tendencia', { janela: 480, gatilho: 0.8 }, 4, 3, 25, 0.6, -0.6) },
  { id: 'vela', nome: 'Vela', cor: '#9b8cff', andar: 2, estilo: 'scalper', perfil: 'Scalper de Ethereum', temas: ['ETH'], gen: G('ETH', 'reversao', { janela: 12, gatilho: 0.15 }, 0.4, 0.35, 25, 1, -0.4) },
  { id: 'ancora', nome: 'Âncora', cor: '#4cc9f0', andar: 2, estilo: 'defesa', perfil: 'Protege o caixa, só entra com tudo a favor', temas: ['ETH', 'MACRO'], gen: G('ETH', 'cruzamento', { rapida: 30, lenta: 180, gatilho: 0.1 }, 1.2, 0.7, 15, 1.5, 0, 1) },
  // Andar 3 — Ouro (XAUUSD)
  { id: 'midas', nome: 'Midas', cor: '#ffcc33', andar: 3, estilo: 'tendencia', perfil: 'Segue a tendência do ouro', temas: ['XAU', 'MACRO'], gen: G('XAU', 'donchian', { entrada: 60, saida: 30 }, 0.5, 0.3, 30, 1, -0.5, 1) },
  { id: 'garimpo', nome: 'Garimpo', cor: '#e0a458', andar: 3, estilo: 'reversao', perfil: 'Compra o ouro quando ele escorrega', temas: ['XAU'], gen: G('XAU', 'reversao', { janela: 60, gatilho: 0.2 }, 0.4, 0.5, 25, 1, -0.5) },
  { id: 'cofre', nome: 'Cofre', cor: '#f1e9c9', andar: 3, estilo: 'defesa', perfil: 'Ouro como proteção: sai antes de dados do Fed e do payroll', temas: ['XAU', 'MACRO'], gen: G('XAU', 'tendencia', { janela: 240, gatilho: 0.15 }, 0.6, 0.3, 15, 1.5, -0.1, 1) },
  { id: 'lingote', nome: 'Lingote', cor: '#d4af37', andar: 3, estilo: 'scalper', perfil: 'Scalper de ouro', temas: ['XAU'], gen: G('XAU', 'keltner', { janela: 20, mult: 1 }, 0.15, 0.1, 25, 1, -0.4, 1) },
  // Andar 4 — Laboratório: podem trocar de mercado e de estratégia
  { id: 'nova', nome: 'Nova', cor: '#6aa8ff', andar: 4, estilo: 'livre', perfil: 'Exploradora, lê tudo e testa ideias ousadas', temas: ['BTC', 'ETH', 'XAU', 'MACRO'], gen: G('ETH', 'momentum', { janela: 60, limiar: 0.3 }, 1, 0.6, 35, 1.2, -0.3) },
  { id: 'atlas', nome: 'Atlas', cor: '#8ac926', andar: 4, estilo: 'livre', perfil: 'Testa o que funciona em cada mercado e muda de mesa', temas: ['BTC', 'ETH', 'XAU', 'MACRO'], gen: G('XAU', 'reversao', { janela: 90, gatilho: 0.25 }, 0.6, 0.5, 30, 0.8, -0.5) },
  { id: 'eco', nome: 'Eco', cor: '#00f5d4', andar: 4, estilo: 'livre', perfil: 'Copia o que os líderes e o hall da fama estão fazendo', temas: ['BTC', 'ETH', 'XAU', 'MACRO'], gen: G('BTC', 'tendencia', { janela: 45, gatilho: 0.25 }, 1, 0.6, 30, 1, -0.4) },
];
for (const b of ROBOS) b.lim = { ...ESTILOS[b.estilo], moedas: b.andar === 4 ? MOEDAS : [b.gen.moeda] };
export const limitesDe = id => ROBOS.find(b => b.id === id)?.lim;
