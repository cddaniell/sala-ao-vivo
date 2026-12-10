// Painel operacional: resultados por período de cada robô (lidos do livro, nada inventado) e a etapa de cada um
// no caminho Laboratório → Reserva (treino) → Titular, com os estados administrativos à parte.
import { operacoesLeves } from './livro.mjs';
import { hojeBR } from './util.mjs';

// maior queda do resultado acumulado (US$), na ordem das operações
export function piorQueda(resultados) {
  let acum = 0, pico = 0, pior = 0;
  for (const x of resultados) { acum += +x || 0; if (acum > pico) pico = acum; if (pico - acum > pior) pior = pico - acum; }
  return Math.round(pior * 100) / 100;
}

const r2 = n => Math.round(n * 100) / 100;
let cache = { t: 0, por: {} };
export function resultadosPorRobo(agora = Date.now(), forcar = false) {
  if (!forcar && agora - cache.t < 60000) return cache.por;
  const por = {}, hoje = hojeBR(agora), d7 = agora - 7 * 864e5, d30 = agora - 30 * 864e5;
  let ops = [];
  try { ops = operacoesLeves({ de: agora - 31 * 864e5 }); } catch { ops = []; }
  for (const o of ops) {
    if (o.importada) continue;
    const x = por[o.robo] ||= { dia: 0, semana: 0, mes: 0, n30: 0, ganhos30: 0, _seq: [] }, v = +o.resultado || 0, t = +o.saida_t;
    if (hojeBR(t) === hoje) x.dia += v;
    if (t >= d7) x.semana += v;
    if (t >= d30) { x.mes += v; x.n30++; if (v > 0) x.ganhos30++; x._seq.push(v); }
  }
  for (const [id, x] of Object.entries(por)) {
    por[id] = { dia: r2(x.dia), semana: r2(x.semana), mes: r2(x.mes), n30: x.n30, acerto30: x.n30 ? x.ganhos30 / x.n30 : null, piorQueda30: piorQueda(x._seq) };
  }
  cache = { t: agora, por };
  return por;
}

export const ETAPAS = {
  laboratorio: { nome: 'Laboratório', desc: 'Regra ainda sem backtest aprovado no rigor: estuda e testa variações.' },
  reserva: { nome: 'Reserva', desc: 'Backtest aprovado. Prova ao vivo em treino virtual (sem dinheiro) até cumprir o registro mínimo.' },
  provisorio: { nome: 'Provisório', desc: 'Ninguém passou no rigor ainda: está entre os melhores do último semestre (operações reais + treino) e opera com o dinheiro simulado da conta até alguém passar.' },
  titular: { nome: 'Titular', desc: 'Passou no backtest e no registro ao vivo. Opera com o dinheiro simulado da conta.' },
  observacao: { nome: 'Observação', desc: 'Colocado em observação: só registra o que faria e treina sem dinheiro.' },
  pausado: { nome: 'Pausado', desc: 'Pausado pela administração ou pelo freio de risco. Treina sem dinheiro.' },
  desativado: { nome: 'Desativado', desc: 'Desligado pela administração.' },
};

// av = avaliação da escalação (motivos); controle = estado administrativo; vagas <= 0 = escalação desligada (todos titulares)
export function etapaDe({ titular, provisorio, av, controle, vagas }) {
  const est = controle?.estado;
  if (est === 'desativado') return 'desativado';
  if (est === 'pausado') return 'pausado';
  if (est === 'observacao') return 'observacao';
  if (provisorio) return 'provisorio';
  if (vagas <= 0 || titular) return 'titular';
  const m = av?.motivos || [];
  if (!av || m.some(x => x.startsWith('backtest') || x.startsWith('ainda sem estudo'))) return 'laboratorio';
  return 'reserva';
}
