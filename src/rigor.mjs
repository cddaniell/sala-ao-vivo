// Critérios de rigor: o que uma regra (ou ideia) precisa mostrar FORA DA AMOSTRA para ser aprovada.
// Motivo (dados reais de 2026-12-09): 200 trocas de versão em 19 h, cada uma apoiada em ~6 operações (3 fora da amostra);
// backtest acertava 70% e ao vivo 38%. Amostra pequena + muitas tentativas = sobreajuste (Bailey et al. 2014, "Probability of Backtest Overfitting").
import { CFG } from './config.mjs';

export const RIGOR = {
  minTrades: +(process.env.RIGOR_MIN_TRADES || 30),     // operações no histórico inteiro
  minFora: +(process.env.RIGOR_MIN_FORA || 12),          // operações nos 2 trechos nunca vistos
  minAcertoFora: 0.5,                                    // acerta mais do que erra fora da amostra
  minPfFora: 1.2,                                        // ganha pelo menos 1,2× o que perde fora da amostra
  minPfForaLucro: 1.3,                                   // no objetivo 'lucro': fator de lucro fora da amostra ≥ 1,3
  ganhoMin: 0.002,                                       // melhora mínima de nota para trocar de regra (0,2 p.p.)
  esperaTrocaH: +(process.env.RIGOR_ESPERA_H || 6),      // intervalo mínimo entre trocas de versão do mesmo robô
};

// probabilidade de acertar ≥ k de n só por sorte (moeda honesta): teste binomial unilateral exato
export function pBinomial(k, n, p = 0.5) {
  if (n <= 0) return 1;
  let s = 0, c = 1; // c = C(n,i) p^i (1-p)^(n-i), calculado em log para estabilidade
  const lp = Math.log(p), lq = Math.log(1 - p);
  let lc = 0;
  for (let i = 0; i <= n; i++) {
    if (i > 0) lc += Math.log(n - i + 1) - Math.log(i);
    if (i >= k) s += Math.exp(lc + i * lp + (n - i) * lq);
  }
  void c; return Math.min(1, s);
}

const pfFora = a => {
  const b = a.pfB, c = a.pfC;
  if (b == null && c == null) return 0;
  const f = x => x == null ? 1 : x === Infinity ? 10 : x;
  return Math.min(f(b), f(c));
};
export { pfFora };
export const acertoFora = a => a.tradesFora ? (a.ganhosFora || 0) / a.tradesFora : 0;

// Lista os motivos de reprovação (vazia = passou). Cada motivo diz o número observado e o exigido.
export function reprovacoes(a, objetivo = CFG.objetivo) {
  const m = [];
  if (!a) return ['sem avaliação'];
  const lucro = objetivo === 'lucro';
  if (a.trades < RIGOR.minTrades) m.push(`só ${a.trades} operações no histórico (mínimo ${RIGOR.minTrades})`);
  if ((a.tradesFora || 0) < RIGOR.minFora) m.push(`só ${a.tradesFora || 0} operações fora da amostra (mínimo ${RIGOR.minFora})`);
  if (a.retB <= 0) m.push(`perdeu no 1º trecho de validação`);
  if (a.retC <= 0) m.push(`perdeu no 2º trecho de validação`);
  const af = acertoFora(a), pf = pfFora(a), minPf = lucro ? RIGOR.minPfForaLucro : RIGOR.minPfFora;
  if (!lucro && (a.tradesFora || 0) && af <= RIGOR.minAcertoFora) m.push(`acerto fora da amostra ${Math.round(af * 100)}% (precisa passar de ${RIGOR.minAcertoFora * 100}%)`);
  if (lucro && (a.tradesFora || 0) && !((a.expFora ?? 0) > 0)) m.push(`expectativa líquida fora da amostra ${((a.expFora ?? 0) * 100).toFixed(3)}% por operação (precisa ser positiva)`);
  if ((a.tradesFora || 0) && pf < minPf) m.push(`fator de lucro fora da amostra ${pf.toFixed(2)} (mínimo ${minPf})`);
  return m;
}
export const aprovada = (a, objetivo = CFG.objetivo) => reprovacoes(a, objetivo).length === 0;

// Troca de regra no estudo: a nova precisa passar no rigor, não piorar nenhum trecho fora da amostra
// e melhorar a nota de forma relevante (ou substituir uma regra atual que nem passa no rigor).
export function melhorQue(n, o) {
  if (!aprovada(n)) return false;
  if (n.b + 1e-4 < o.b || n.c + 1e-4 < o.c) return aprovada(o) ? false : n.nota > o.nota;
  return !aprovada(o) || n.nota > o.nota + RIGOR.ganhoMin;
}

export function podeTrocar(r, agora = Date.now()) {
  return !r.versaoEm || agora - r.versaoEm >= RIGOR.esperaTrocaH * 3600e3;
}

export const descricaoRigor = (objetivo = CFG.objetivo) => `objetivo ${objetivo === 'lucro' ? 'LUCRO' : 'ACERTO'}: mínimo de ${RIGOR.minTrades} operações (${RIGOR.minFora} fora da amostra), lucro nos 2 trechos de validação, ${objetivo === 'lucro' ? `expectativa líquida fora da amostra positiva, fator de lucro fora da amostra ≥ ${RIGOR.minPfForaLucro}` : `acerto fora da amostra acima de ${RIGOR.minAcertoFora * 100}%, fator de lucro fora da amostra ≥ ${RIGOR.minPfFora}`}, melhora de nota ≥ ${RIGOR.ganhoMin * 100} p.p. e no máximo 1 troca a cada ${RIGOR.esperaTrocaH} h por robô`;
